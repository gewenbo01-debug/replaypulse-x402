/**
 * Self-hosted ReplayPulse Idempotency & Retry Safety Kit files ($19 ZIP + 2-file free sample).
 */

import { CANONICAL_URL, PAY_TO_ADDRESS } from "./config.js";

export function buildSampleKitFiles() {
  return [
    {
      name: "README.txt",
      content: `ReplayPulse x402 Sample Kit
Live endpoint: ${CANONICAL_URL}
Treasury: ${PAY_TO_ADDRESS} (gewenbo.eth)

Includes a zero-dependency workflow retry duplicate side-effect detector.
Unlock the full 8-file production kit ($19) at ${CANONICAL_URL}/#kit or get all 77+ kits for $59 at https://sovereign-ai.psyverse.fun.
`,
    },
    {
      name: "replaypulse-quick-check.mjs",
      content: `// Zero-dependency workflow retry duplicate side-effect quick check
export function hasDuplicateCommittedEffect(events) {
  const seen = new Map();
  for (const ev of events) {
    if (ev.status !== "committed") continue;
    const key = ev.stepId + "::" + (ev.idempotencyKey || "");
    if (seen.has(ev.stepId) && seen.get(ev.stepId) !== key) return true;
    seen.set(ev.stepId, key);
  }
  return false;
}
`,
    },
  ];
}

export function buildReplayKitFiles() {
  return [
    {
      name: "README.md",
      content: `# ReplayPulse Workflow Idempotency & Trace Audit Kit (v1.0)

Zero-dependency Node.js 18+ production kit for:
1. Auditing redacted workflow retry traces (duplicate commits, missing effects, input drift, min-runs gate)
2. Comparing baseline vs canary replay execution diffs with SHA-256 receipts
3. Deterministic retry chaos fixtures for GitHub Actions CI
4. Deterministic idempotency-key generator & x402 Base USDC paywall middleware

Docs: ${CANONICAL_URL}
Treasury: ${PAY_TO_ADDRESS} (gewenbo.eth)
`,
    },
    {
      name: "replaypulse-auditor.mjs",
      content: `import crypto from "node:crypto";

export function auditRetryTrace(trace) {
  const events = Array.isArray(trace?.events) ? trace.events : [];
  const byStep = new Map();
  for (const ev of events) {
    if (!byStep.has(ev.stepId)) byStep.set(ev.stepId, []);
    byStep.get(ev.stepId).push(ev);
  }
  const duplicates = [];
  const inputDrift = [];
  for (const [stepId, list] of byStep.entries()) {
    const committed = list.filter((e) => e.status === "committed" && e.sideEffect !== false);
    if (committed.length > 1) duplicates.push({ stepId, count: committed.length });
    const hashes = new Set(list.map((e) => e.inputHash).filter(Boolean));
    if (hashes.size > 1) inputDrift.push({ stepId, hashes: [...hashes] });
  }
  const observedRuns = new Set(events.map((e) => \`\${e.runId || "r1"}:\${e.attempt || 1}\`)).size;
  const verdict = duplicates.length > 0 ? "FAIL" : observedRuns < (trace.minObservedRuns || 2) ? "INSUFFICIENT_DATA" : inputDrift.length > 0 ? "WARN" : "PASS";
  const digest = crypto.createHash("sha256").update(JSON.stringify({ verdict, duplicates, inputDrift })).digest("hex");
  return { verdict, observedRuns, duplicates, inputDrift, traceDigest: "sha256:" + digest };
}
`,
    },
    {
      name: "deterministic-idempotency-key.mjs",
      content: `import crypto from "node:crypto";

export function deriveIdempotencyKey({ workflowRunId, stepId, payload }) {
  const canonical = JSON.stringify(payload, Object.keys(payload || {}).sort());
  const digest = crypto.createHash("sha256").update(\`\${workflowRunId}:\${stepId}:\${canonical}\`).digest("hex").slice(0, 24);
  return \`idem_\${stepId}_\${digest}\`;
}
`,
    },
    {
      name: "replaypulse-diff.mjs",
      content: `export function diffReplayTraces(baselineEvents = [], replayEvents = []) {
  const count = (evs) => evs.reduce((acc, e) => {
    if (e.status === "committed") acc[e.stepId] = (acc[e.stepId] || 0) + 1;
    return acc;
  }, {});
  const a = count(baselineEvents);
  const b = count(replayEvents);
  const steps = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return steps.filter((s) => (a[s] || 0) !== (b[s] || 0)).map((s) => ({ stepId: s, baseline: a[s] || 0, replay: b[s] || 0 }));
}
`,
    },
    {
      name: "x402-guard-middleware.mjs",
      content: `export function requireBaseUsdcPayment({ amountAtomic = "2000", payTo = "${PAY_TO_ADDRESS}" } = {}) {
  return (req, res, next) => {
    if (!req.headers["payment-signature"] && !req.headers["x-payment"]) {
      return res.status(402).json({
        x402Version: 2,
        accepts: [{
          scheme: "exact",
          network: "eip155:8453",
          amount: String(amountAtomic),
          asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
          payTo,
        }],
      });
    }
    next();
  };
}
`,
    },
    {
      name: "ci-chaos-fixtures.json",
      content: JSON.stringify(
        {
          duplicate_charge: {
            expectedVerdict: "FAIL",
            events: [
              { stepId: "charge_card", kind: "charge", status: "committed", attempt: 1, idempotencyKey: "k1" },
              { stepId: "charge_card", kind: "charge", status: "committed", attempt: 2, idempotencyKey: "k2" },
            ],
          },
          clean_recovery: {
            expectedVerdict: "PASS",
            events: [
              { stepId: "charge_card", kind: "charge", status: "failed", attempt: 1, idempotencyKey: "k1" },
              { stepId: "charge_card", kind: "charge", status: "committed", attempt: 2, idempotencyKey: "k1" },
            ],
          },
        },
        null,
        2
      ),
    },
    {
      name: "mcp-client-example.json",
      content: JSON.stringify(
        {
          mcpServers: {
            replaypulse: {
              url: `${CANONICAL_URL}/mcp`,
            },
          },
        },
        null,
        2
      ),
    },
    {
      name: "github-action-replay-gate.yml",
      content: `name: Workflow Replay Safety Gate
on: [pull_request]
jobs:
  replay-audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "20"
      - run: npx -y github:gewenbo01-debug/replaypulse-x402 --fixtures --sample
`,
    },
  ];
}
