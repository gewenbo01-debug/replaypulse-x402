/**
 * Discovery descriptors for ReplayPulse x402:
 * /.well-known/x402.json, /.well-known/mcp.json, /openapi.json, /llms.txt
 */

import {
  BASE_USDC_ADDRESS,
  CANONICAL_URL,
  GITHUB_REPO_URL,
  HUB_URL,
  PAYMENT_PORTAL,
  PAY_TO_ADDRESS,
  PRICING,
  REPLAY_GUIDES,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import { getSampleCheck, getSampleDiff, getSampleFixtures } from "./replayEngine.js";

function buildAccept(amountAtomic, description, resourceUrl) {
  return [
    {
      scheme: "exact",
      network: "eip155:8453",
      amount: String(amountAtomic),
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      maxTimeoutSeconds: 120,
      extra: {
        name: "USD Coin",
        version: "2",
        resource: resourceUrl,
        description,
      },
    },
  ];
}

export function buildX402Catalog(baseUrl = CANONICAL_URL) {
  const endpoints = [
    {
      method: "POST",
      url: `${baseUrl}/api/replay/check`,
      pricing: "$0.002 USDC (Base)",
      description:
        "Audit a redacted workflow retry trace for duplicate side-effects, missing required effects, input drift, and insufficient observed runs ($0.002 Base USDC)",
      accepts: buildAccept(
        PRICING.checkAtomic,
        "Workflow retry trace audit for duplicates, missing effects, input drift & run coverage ($0.002 Base USDC)",
        `${baseUrl}/api/replay/check`
      ),
    },
    {
      method: "POST",
      url: `${baseUrl}/api/replay/diff`,
      pricing: "$0.003 USDC (Base)",
      description:
        "Compare baseline vs canary replay traces for side-effect deltas, step ordering drift, and retry amplification ($0.003 Base USDC)",
      accepts: buildAccept(
        PRICING.diffAtomic,
        "Baseline vs canary workflow replay diff verification ($0.003 Base USDC)",
        `${baseUrl}/api/replay/diff`
      ),
    },
    {
      method: "GET",
      url: `${baseUrl}/api/replay/fixtures`,
      pricing: "$0.002 USDC (Base)",
      description:
        "Generate 5 deterministic redacted retry chaos fixtures with expected verdicts for CI regression testing ($0.002 Base USDC)",
      accepts: buildAccept(
        PRICING.fixturesAtomic,
        "Deterministic workflow retry chaos fixtures ($0.002 Base USDC)",
        `${baseUrl}/api/replay/fixtures`
      ),
    },
  ];

  return {
    version: "x402/2",
    x402Version: 2,
    service: `${SERVICE_NAME} — Deterministic Workflow Retry & Replay Trace Auditor`,
    payTo: PAY_TO_ADDRESS,
    network: "eip155:8453",
    sampleUrl: `${baseUrl}/api/sample/check`,
    resources: [
      `${baseUrl}/api/replay/check`,
      `${baseUrl}/api/replay/diff`,
      `${baseUrl}/api/replay/fixtures`,
    ],
    accepts: endpoints[0].accepts,
    endpoints,
    discovery: {
      mcp: `${baseUrl}/mcp`,
      mcpManifest: `${baseUrl}/.well-known/mcp.json`,
      openapi: `${baseUrl}/openapi.json`,
      llms: `${baseUrl}/llms.txt`,
    },
    hub: HUB_URL,
  };
}

export function buildMcpManifest(baseUrl = CANONICAL_URL) {
  return {
    name: SERVICE_ID,
    displayName: SERVICE_NAME,
    version: SERVICE_VERSION,
    description:
      "Audit redacted workflow retry traces for duplicate side-effects, missing effects, input drift, and insufficient observed runs.",
    url: baseUrl,
    remotes: [{ type: "streamable-http", url: `${baseUrl}/mcp` }],
    x402: {
      network: "eip155:8453",
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      endpoints: [
        { path: "/api/replay/check", method: "POST", priceUsd: "0.002", amountAtomic: PRICING.checkAtomic },
        { path: "/api/replay/diff", method: "POST", priceUsd: "0.003", amountAtomic: PRICING.diffAtomic },
        { path: "/api/replay/fixtures", method: "GET", priceUsd: "0.002", amountAtomic: PRICING.fixturesAtomic },
      ],
    },
    repository: GITHUB_REPO_URL,
  };
}

export function buildOpenApiSpec(baseUrl = CANONICAL_URL) {
  const sampleCheck = getSampleCheck("duplicate_charge");
  const sampleDiff = getSampleDiff();
  const sampleFixtures = getSampleFixtures();

  return {
    openapi: "3.1.0",
    info: {
      title: SERVICE_NAME,
      version: SERVICE_VERSION,
      description:
        "Deterministic workflow retry & replay trace auditor: detect duplicate side-effects, missing effects, input drift, and insufficient observed runs via x402 ($0.002) & MCP.",
      contact: { name: "Psyverse", url: PAYMENT_PORTAL },
      "x-guidance": `1. Test FREE /api/health, /api/sample/check, /api/sample/diff, /api/sample/fixtures, or /mcp first. 2. Paid x402 routes require EIP-3009 Base USDC to ${PAY_TO_ADDRESS} via PAYMENT-SIGNATURE ($0.002–$0.003). 3. Self-host the $19 ReplayPulse Idempotency Kit ZIP via POST /api/verify-tx.`,
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/health": {
        get: {
          operationId: "getHealth",
          summary: "Service health and endpoint pricing",
          security: [],
          responses: { "200": { description: "Healthy service status JSON" } },
        },
      },
      "/api/sample/check": {
        get: {
          operationId: "getSampleCheck",
          summary: "Calibrated offline workflow retry audit sample",
          security: [],
          responses: {
            "200": { description: "Sample replay trace audit JSON", content: { "application/json": { example: sampleCheck } } },
          },
        },
      },
      "/api/sample/diff": {
        get: {
          operationId: "getSampleDiff",
          summary: "Calibrated offline baseline vs canary replay diff sample",
          security: [],
          responses: {
            "200": { description: "Sample replay diff JSON", content: { "application/json": { example: sampleDiff } } },
          },
        },
      },
      "/api/sample/fixtures": {
        get: {
          operationId: "getSampleFixtures",
          summary: "Calibrated 5-scenario retry chaos fixtures sample",
          security: [],
          responses: {
            "200": { description: "Sample chaos fixtures JSON", content: { "application/json": { example: sampleFixtures } } },
          },
        },
      },
      "/api/replay/check": {
        post: {
          operationId: "auditWorkflowReplayPost",
          summary: "Audit a redacted workflow retry trace ($0.002 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: String(PRICING.checkUsd), currency: "USD" },
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["events"],
                  properties: {
                    workflowId: { type: "string", example: "wf-checkout-retry" },
                    minObservedRuns: { type: "integer", example: 2 },
                    requiredEffects: { type: "array", items: { type: "string" } },
                    expectedSteps: { type: "array", items: { type: "string" } },
                    events: { type: "array", items: { type: "object" } },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Replay audit verdict JSON" }, "402": { description: "Payment Required (x402 Base USDC)" } },
        },
      },
      "/api/replay/diff": {
        post: {
          operationId: "diffWorkflowReplaysPost",
          summary: "Compare baseline vs replay workflow traces ($0.003 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: String(PRICING.diffUsd), currency: "USD" },
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["baseline", "replay"],
                  properties: {
                    baseline: { type: "object" },
                    replay: { type: "object" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Replay diff verdict JSON" }, "402": { description: "Payment Required (x402 Base USDC)" } },
        },
      },
      "/api/replay/fixtures": {
        get: {
          operationId: "getRetryFixturesGet",
          summary: "Generate redacted retry chaos fixtures with expected assertions ($0.002 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: String(PRICING.fixturesUsd), currency: "USD" },
          },
          parameters: [
            { name: "scenario", in: "query", required: false, schema: { type: "string", default: "all" } },
            { name: "workflowId", in: "query", required: false, schema: { type: "string", default: "wf-checkout-retry" } },
          ],
          responses: { "200": { description: "Chaos fixtures JSON" }, "402": { description: "Payment Required (x402 Base USDC)" } },
        },
      },
      "/mcp": {
        post: {
          operationId: "mcpRpc",
          summary: "Streamable HTTP MCP endpoint (6 read-only workflow replay audit tools)",
          security: [],
          responses: { "200": { description: "JSON-RPC 2.0 MCP response" } },
        },
      },
    },
  };
}

export function buildLlmsTxt(baseUrl = CANONICAL_URL) {
  return `# ${SERVICE_NAME}

> Deterministic workflow retry & replay trace auditor: catch duplicate side-effects, missing required effects, input hash drift, and insufficient observed runs via x402 ($0.002) & MCP.

## Free Sample & Discovery Endpoints
- Home & Interactive Trace Auditor: ${baseUrl}/
- OpenAPI 3.1 Spec: ${baseUrl}/openapi.json
- x402 Catalog: ${baseUrl}/.well-known/x402.json
- MCP Streamable HTTP: ${baseUrl}/mcp
- Sample Retry Audit: ${baseUrl}/api/sample/check
- Sample Replay Diff: ${baseUrl}/api/sample/diff
- Sample Chaos Fixtures: ${baseUrl}/api/sample/fixtures

## Paid x402 Endpoints (Base Mainnet USDC · eip155:8453)
- POST ${baseUrl}/api/replay/check ($0.002 USDC) — Audit redacted workflow retry traces for duplicates, missing/unexpected effects, input drift & minObservedRuns
- POST ${baseUrl}/api/replay/diff ($0.003 USDC) — Compare baseline vs canary replay traces for side-effect deltas & ordering drift
- GET ${baseUrl}/api/replay/fixtures ($0.002 USDC) — Generate 5 redacted retry chaos fixtures with expected JSON verdicts

## Self-Hosted Kit & Bundle
- ReplayPulse Idempotency Kit ($19 ZIP, 8 files): ${baseUrl}/#kit
- All-Kit Sovereign AI Bundle ($59): ${HUB_URL}
- CLI: npx -y github:gewenbo01-debug/replaypulse-x402 --stdio
- Guides: ${REPLAY_GUIDES.map((g) => `${baseUrl}/guides/${g.slug}`).join(" | ")}
`;
}
