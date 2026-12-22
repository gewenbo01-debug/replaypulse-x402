/**
 * Streamable HTTP & stdio MCP Server for ReplayPulse x402.
 */

import {
  CANONICAL_URL,
  PRICING,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import {
  auditWorkflowReplay,
  diffWorkflowReplays,
  generateRetryFixtures,
  getSampleCheck,
  getSampleDiff,
  getSampleFixtures,
  validateDiffInput,
  validateFixturesInput,
  validateTraceInput,
} from "./replayEngine.js";
import { buildPaymentRequiredBody, extractPaymentHeader, verifyAndSettleX402 } from "./x402.js";

const TOOL_LIST = [
  {
    name: "audit_workflow_replay",
    description:
      "Audit a redacted workflow retry trace for duplicate committed side-effects, missing required effects, unexpected/out-of-order steps, input hash drift, and insufficient observed runs.",
    annotations: {
      title: "Workflow Retry Trace Auditor",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        workflowId: { type: "string", description: "Logical workflow identifier" },
        minObservedRuns: { type: "number", minimum: 1, maximum: 20, description: "Minimum observed runs required for PASS (default 2)" },
        requiredEffects: { type: "array", items: { type: "string" }, description: "Step IDs that must reach committed state" },
        expectedSteps: { type: "array", items: { type: "string" }, description: "Canonical ordered list of allowed step IDs" },
        events: { type: "array", items: { type: "object" }, description: "Redacted execution events (stepId, kind, status, attempt, idempotencyKey, inputHash)" },
        sample: { type: "boolean", description: "Return calibrated duplicate-charge audit sample" },
      },
    },
  },
  {
    name: "diff_workflow_replays",
    description:
      "Compare a baseline workflow execution trace against a canary/replay trace to detect extra commits, dropped steps, sequence inversions, and retry amplification.",
    annotations: {
      title: "Baseline vs Replay Trace Diff",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        baseline: { type: "object", description: "Baseline trace object with events array" },
        replay: { type: "object", description: "Replay or canary trace object with events array" },
        sample: { type: "boolean", description: "Return calibrated replay diff sample" },
      },
    },
  },
  {
    name: "generate_retry_fixtures",
    description:
      "Generate deterministic redacted workflow retry chaos fixtures (duplicate_charge, missing_compensation, stale_idempotency_key, out_of_order_webhook, clean_idempotent_recovery) with expected verdicts.",
    annotations: {
      title: "Deterministic Retry Chaos Fixtures",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        scenario: {
          type: "string",
          enum: ["all", "duplicate_charge", "missing_compensation", "stale_idempotency_key", "out_of_order_webhook", "clean_idempotent_recovery"],
          description: "Fixture scenario to generate (default all)",
        },
        workflowId: { type: "string", pattern: "^[a-zA-Z0-9_-]{2,64}$", description: "Prefix for generated fixture workflowIds" },
      },
    },
  },
  {
    name: "get_replaypulse_health",
    description: "Check ReplayPulse x402 service health, Base USDC treasury address, and deterministic engine status.",
    annotations: {
      title: "ReplayPulse Service Health",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "preview_replaypulse_sample",
    description: "Return calibrated offline sample responses for replay trace check, baseline-vs-replay diff, or chaos fixtures.",
    annotations: {
      title: "ReplayPulse Sample Preview",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        mode: { type: "string", enum: ["check", "diff", "fixtures"], description: "Sample mode to preview" },
      },
    },
  },
  {
    name: "get_replaypulse_pricing",
    description: "Return ReplayPulse x402 Base USDC per-call pricing ($0.002–$0.003) and $19 8-file self-hosted Idempotency Kit details.",
    annotations: {
      title: "ReplayPulse Pricing & Kit Details",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
];

export const MCP_TOOLS = TOOL_LIST;

function jsonContent(obj) {
  return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] };
}

export async function handleMcpRequest(rpc, { baseUrl = CANONICAL_URL, headers = {} } = {}) {
  if (!rpc || typeof rpc !== "object") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC request" } };
  }
  const { id, method, params } = rpc;
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: SERVICE_ID, version: SERVICE_VERSION },
      },
    };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOL_LIST } };
  }
  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};

    if (toolName === "get_replaypulse_health") {
      return {
        jsonrpc: "2.0",
        id,
        result: jsonContent({
          ok: true,
          service: SERVICE_ID,
          name: SERVICE_NAME,
          version: SERVICE_VERSION,
          network: "eip155:8453",
          tools: TOOL_LIST.length,
        }),
      };
    }

    if (toolName === "get_replaypulse_pricing") {
      return {
        jsonrpc: "2.0",
        id,
        result: jsonContent({
          x402: {
            check: "$0.002 Base USDC",
            diff: "$0.003 Base USDC",
            fixtures: "$0.002 Base USDC",
          },
          selfHostedKit: { priceUsd: PRICING.kitUsd, files: 8, chains: ["base", "arbitrum", "polygon", "ethereum", "optimism"] },
        }),
      };
    }

    if (toolName === "preview_replaypulse_sample") {
      const m = args.mode || "check";
      const data =
        m === "diff"
          ? getSampleDiff()
          : m === "fixtures"
          ? getSampleFixtures()
          : getSampleCheck("duplicate_charge");
      return { jsonrpc: "2.0", id, result: jsonContent(data) };
    }

    if (toolName === "audit_workflow_replay") {
      if (args.sample || !args.events) {
        return { jsonrpc: "2.0", id, result: jsonContent(getSampleCheck("duplicate_charge")) };
      }
      const check = validateTraceInput(args);
      if (!check.ok) return { jsonrpc: "2.0", id, error: { code: -32602, message: check.error } };
      const paymentPayload = extractPaymentHeader(headers);
      if (paymentPayload) {
        const settled = await verifyAndSettleX402({
          paymentPayload,
          amountAtomic: PRICING.checkAtomic,
          resourceUrl: `${baseUrl}/api/replay/check`,
          description: "Workflow retry trace audit ($0.002 Base USDC)",
        });
        if (!settled.ok) {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              ...jsonContent(
                buildPaymentRequiredBody({
                  amountAtomic: PRICING.checkAtomic,
                  resourceUrl: `${baseUrl}/api/replay/check`,
                  description: "Workflow retry trace audit ($0.002 Base USDC)",
                })
              ),
            },
          };
        }
      }
      return { jsonrpc: "2.0", id, result: jsonContent(auditWorkflowReplay(args)) };
    }

    if (toolName === "diff_workflow_replays") {
      if (args.sample || !args.baseline || !args.replay) {
        return { jsonrpc: "2.0", id, result: jsonContent(getSampleDiff()) };
      }
      const check = validateDiffInput(args);
      if (!check.ok) return { jsonrpc: "2.0", id, error: { code: -32602, message: check.error } };
      const paymentPayload = extractPaymentHeader(headers);
      if (paymentPayload) {
        const settled = await verifyAndSettleX402({
          paymentPayload,
          amountAtomic: PRICING.diffAtomic,
          resourceUrl: `${baseUrl}/api/replay/diff`,
          description: "Baseline vs canary replay diff ($0.003 Base USDC)",
        });
        if (!settled.ok) {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              ...jsonContent(
                buildPaymentRequiredBody({
                  amountAtomic: PRICING.diffAtomic,
                  resourceUrl: `${baseUrl}/api/replay/diff`,
                  description: "Baseline vs canary replay diff ($0.003 Base USDC)",
                })
              ),
            },
          };
        }
      }
      return { jsonrpc: "2.0", id, result: jsonContent(diffWorkflowReplays(args)) };
    }

    if (toolName === "generate_retry_fixtures") {
      const check = validateFixturesInput(args);
      if (!check.ok) return { jsonrpc: "2.0", id, error: { code: -32602, message: check.error } };
      const paymentPayload = extractPaymentHeader(headers);
      if (paymentPayload) {
        const settled = await verifyAndSettleX402({
          paymentPayload,
          amountAtomic: PRICING.fixturesAtomic,
          resourceUrl: `${baseUrl}/api/replay/fixtures`,
          description: "Deterministic retry chaos fixtures ($0.002 Base USDC)",
        });
        if (!settled.ok) {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              ...jsonContent(
                buildPaymentRequiredBody({
                  amountAtomic: PRICING.fixturesAtomic,
                  resourceUrl: `${baseUrl}/api/replay/fixtures`,
                  description: "Deterministic retry chaos fixtures ($0.002 Base USDC)",
                })
              ),
            },
          };
        }
      }
      return { jsonrpc: "2.0", id, result: jsonContent(generateRetryFixtures(args)) };
    }

    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
  }

  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}
