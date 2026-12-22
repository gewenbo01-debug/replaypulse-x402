#!/usr/bin/env node
import fs from "node:fs";
import readline from "node:readline";
import {
  auditWorkflowReplay,
  diffWorkflowReplays,
  generateRetryFixtures,
  getSampleCheck,
  getSampleDiff,
  getSampleFixtures,
} from "../src/replayEngine.js";
import { handleMcpRequest } from "../src/mcp.js";

const args = process.argv.slice(2);

function getArg(flag, fallback = null) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith("--")) return args[idx + 1];
  return fallback;
}

if (args.includes("--stdio")) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const rpc = JSON.parse(trimmed);
      const reply = await handleMcpRequest(rpc);
      if (reply !== null) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } })}\n`
      );
    }
  });
} else if (args.includes("--check")) {
  const file = getArg("--check");
  const out = args.includes("--sample") || !file
    ? getSampleCheck(getArg("--scenario", "duplicate_charge"))
    : auditWorkflowReplay(JSON.parse(fs.readFileSync(file, "utf8")));
  console.log(JSON.stringify(out, null, 2));
} else if (args.includes("--diff")) {
  const file = getArg("--diff");
  const out = args.includes("--sample") || !file
    ? getSampleDiff()
    : diffWorkflowReplays(JSON.parse(fs.readFileSync(file, "utf8")));
  console.log(JSON.stringify(out, null, 2));
} else if (args.includes("--fixtures")) {
  const scenario = getArg("--fixtures", "all");
  const out = args.includes("--sample") ? getSampleFixtures() : generateRetryFixtures({ scenario });
  console.log(JSON.stringify(out, null, 2));
} else {
  console.log(`ReplayPulse x402 CLI (https://replay.psyverse.fun)
Usage:
  replaypulse-x402 --stdio
  replaypulse-x402 --check <trace.json> | --check --sample
  replaypulse-x402 --diff <pair.json> | --diff --sample
  replaypulse-x402 --fixtures [all|duplicate_charge|...] [--sample]`);
}
