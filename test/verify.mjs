import assert from "node:assert/strict";
import http from "node:http";
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  auditWorkflowReplay,
  diffWorkflowReplays,
  generateRetryFixtures,
  getSampleCheck,
  validateTraceInput,
} from "../src/replayEngine.js";
import { handleMcpRequest, MCP_TOOLS } from "../src/mcp.js";
import { routeRequest } from "../src/router.js";
import {
  buildSampleZipBuffer,
  buildZipBuffer,
  evaluateTransferReceipt,
  signKitToken,
  verifyKitToken,
} from "../src/txVerifier.js";
import { REPLAY_GUIDES } from "../src/config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

// 1. Deterministic replay engine checks across all 5 chaos fixtures + insufficient runs
const fixturesRes = generateRetryFixtures({ scenario: "all", workflowId: "test-wf" });
assert.equal(fixturesRes.count, 5);
for (const fx of fixturesRes.fixtures) {
  const audited = auditWorkflowReplay(fx.trace);
  assert.equal(audited.verdict, fx.expectedVerdict, `Fixture ${fx.scenario} verdict mismatch`);
  assert.equal(audited.duplicateEffects.length, fx.expectedDuplicates, `Fixture ${fx.scenario} duplicate count`);
  assert.equal(audited.missingEffects.length, fx.expectedMissing, `Fixture ${fx.scenario} missing count`);
}

const insufficient = getSampleCheck("insufficient_runs");
assert.equal(insufficient.verdict, "INSUFFICIENT_DATA");
assert.equal(insufficient.insufficientRuns, true);

// Input drift + key collision check
const drift = auditWorkflowReplay({
  workflowId: "wf-drift",
  minObservedRuns: 2,
  events: [
    { stepId: "pay", kind: "charge", status: "failed", attempt: 1, idempotencyKey: "k1", input: { amount: 100 } },
    { stepId: "pay", kind: "charge", status: "committed", attempt: 2, idempotencyKey: "k1", input: { amount: 105 } },
  ],
});
assert.equal(drift.verdict, "FAIL");
assert.equal(drift.inputDrift.length, 1);
assert.equal(drift.keyCollisions.length, 1);

// Baseline vs Replay Diff check
const diffRes = diffWorkflowReplays({
  baseline: {
    workflowId: "base",
    events: [
      { stepId: "a", status: "committed" },
      { stepId: "b", status: "committed" },
    ],
  },
  replay: {
    workflowId: "rep",
    events: [
      { stepId: "a", status: "committed" },
      { stepId: "b", status: "committed" },
      { stepId: "b", status: "committed" },
    ],
  },
});
assert.equal(diffRes.diffVerdict, "UNSAFE_DUPLICATION");
assert.equal(diffRes.effectDeltas[0].delta, 1);

// Validation guard
assert.equal(validateTraceInput({ events: [] }).ok, false);

// 2. ZIP & 5-chain USDC/USDT verifier
const fullZip = buildZipBuffer();
assert.equal(fullZip.subarray(0, 2).toString("utf8"), "PK");
const sampleZip = buildSampleZipBuffer();
assert.equal(sampleZip.subarray(0, 2).toString("utf8"), "PK");

const tok = signKitToken({ txHash: "0x" + "a".repeat(64), chain: "arbitrum", symbol: "USDT", amountUsd: 19 });
assert.equal(verifyKitToken(tok).valid, true);

const arbOk = evaluateTransferReceipt({
  chainKey: "arbitrum",
  receipt: {
    status: "0x1",
    logs: [
      {
        address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
        topics: [
          "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
          "0x0000000000000000000000001111111111111111111111111111111111111111",
          "0x000000000000000000000000240c74a953fc04fe8cd713c68b53e94d9b449f8c",
        ],
        data: "0x" + (19_000_000n).toString(16),
      },
    ],
  },
});
assert.equal(arbOk.ok, true);
assert.equal(arbOk.symbol, "USDT");

// 3. MCP tools & annotations check
assert.equal(MCP_TOOLS.length, 6);
for (const tool of MCP_TOOLS) {
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.equal(tool.inputSchema.additionalProperties, false);
}
const mcpInit = await handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" });
assert.equal(mcpInit.result.serverInfo.name, "io.github.gewenbo01-debug/replaypulse-x402");
const mcpCheck = await handleMcpRequest({
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: "audit_workflow_replay", arguments: { sample: true } },
});
assert.equal(JSON.parse(mcpCheck.result.content[0].text).verdict, "FAIL");

// 4. Live HTTP router tests (402-first, pre-settlement 400, guides, sitemap, HEAD)
const server = http.createServer((req, res) => routeRequest(req, res));
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  const homeRes = await fetch(`${baseUrl}/`);
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.ok(homeHtml.includes("https://dashboard.psyverse.fun/tracker.js"));

  const headRes = await fetch(`${baseUrl}/`, { method: "HEAD" });
  assert.equal(headRes.status, 200);

  const check402 = await fetch(`${baseUrl}/api/replay/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(check402.status, 402);
  assert.ok(check402.headers.get("payment-required"));

  const preSettle400 = await fetch(`${baseUrl}/api/replay/check`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "PAYMENT-SIGNATURE": Buffer.from(JSON.stringify({ dummy: true })).toString("base64"),
    },
    body: JSON.stringify({ events: [] }),
  });
  assert.equal(preSettle400.status, 400);

  const diff402 = await fetch(`${baseUrl}/api/replay/diff`, { method: "POST" });
  assert.equal(diff402.status, 402);

  const fix402 = await fetch(`${baseUrl}/api/replay/fixtures`);
  assert.equal(fix402.status, 402);

  const prevRes = await fetch(`${baseUrl}/api/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "check", scenario: "clean_recovery" }),
  });
  assert.equal(prevRes.status, 200);
  assert.equal((await prevRes.json()).verdict, "PASS");

  for (const g of REPLAY_GUIDES) {
    const gr = await fetch(`${baseUrl}/guides/${g.slug}`);
    assert.equal(gr.status, 200);
  }
} finally {
  server.close();
}

// 5. CLI & stdio test
const cliOut = execFileSync("node", [path.join(ROOT_DIR, "bin", "cli.mjs"), "--check", "--sample"], {
  encoding: "utf8",
});
assert.equal(JSON.parse(cliOut).verdict, "FAIL");

const stdioProc = spawnSync("node", [path.join(ROOT_DIR, "bin", "cli.mjs"), "--stdio"], {
  input: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list" }) + "\n",
  encoding: "utf8",
});
assert.equal(JSON.parse(stdioProc.stdout.trim()).result.tools.length, 6);

console.log("ALL ReplayPulse x402 tests passed (5 suites)!");
