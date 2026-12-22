export const PORT = Number(process.env.PORT || 3000);
export const SERVICE_ID = "io.github.gewenbo01-debug/replaypulse-x402";
export const SERVICE_NAME = "ReplayPulse x402";
export const SERVICE_VERSION = "1.0.0";
export const CANONICAL_URL = "https://replay.psyverse.fun";
export const HUB_URL = "https://sovereign-ai.psyverse.fun";
export const GITHUB_REPO_URL = "https://github.com/gewenbo01-debug/replaypulse-x402";
export const GLAMA_CONNECTOR_URL =
  "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/replaypulse-x402";
export const GLAMA_BADGE_URL = `${GLAMA_CONNECTOR_URL}/badge`;

export const PAY_TO_ADDRESS = "0x240C74A953Fc04Fe8cD713c68b53e94d9b449F8C";
export const ENS_NAME = "gewenbo.eth";
export const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || "https://facilitator.payai.network";

export const PAYMENT_PORTAL = "https://psyverse.fun/payment";
export const PAYPAL_URL = "https://paypal.me/gewenbo888/19";

export const LICENSE_SIGNING_SECRET =
  process.env.LICENSE_SIGNING_SECRET || "replaypulse-x402-v1-hmac-signing-key-gewenbo";

export const PRICING = {
  checkUsd: 0.002,
  checkAtomic: "2000", // $0.002 Base USDC
  diffUsd: 0.003,
  diffAtomic: "3000", // $0.003 Base USDC
  fixturesUsd: 0.002,
  fixturesAtomic: "2000", // $0.002 Base USDC
  kitUsd: 19,
};

export const EVM_PAYMENT_CHAINS = {
  base: {
    id: "base",
    chainId: 8453,
    name: "Base Mainnet",
    rpc: process.env.BASE_RPC_URL || "https://mainnet.base.org",
    tokens: { USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
    decimals: 6,
    explorer: "https://basescan.org/tx/",
  },
  arbitrum: {
    id: "arbitrum",
    chainId: 42161,
    name: "Arbitrum One",
    rpc: process.env.ARBITRUM_RPC_URL || "https://arb1.arbitrum.io/rpc",
    tokens: {
      USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
      USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
    },
    decimals: 6,
    explorer: "https://arbiscan.io/tx/",
  },
  polygon: {
    id: "polygon",
    chainId: 137,
    name: "Polygon PoS",
    rpc: process.env.POLYGON_RPC_URL || "https://polygon-bor-rpc.publicnode.com",
    tokens: {
      USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
      USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    },
    decimals: 6,
    explorer: "https://polygonscan.com/tx/",
  },
  ethereum: {
    id: "ethereum",
    chainId: 1,
    name: "Ethereum Mainnet",
    rpc: process.env.ETH_RPC_URL || "https://ethereum-rpc.publicnode.com",
    tokens: {
      USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    },
    decimals: 6,
    explorer: "https://etherscan.io/tx/",
  },
  optimism: {
    id: "optimism",
    chainId: 10,
    name: "Optimism",
    rpc: process.env.OPTIMISM_RPC_URL || "https://mainnet.optimism.io",
    tokens: {
      USDC: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
      USDT: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58",
    },
    decimals: 6,
    explorer: "https://optimistic.etherscan.io/tx/",
  },
};

export const SAMPLE_SCENARIOS = [
  { mode: "check", scenario: "duplicate_charge", label: "Trace Check: Duplicate Stripe Charge on Timeout Retry" },
  { mode: "check", scenario: "clean_recovery", label: "Trace Check: Idempotent Recovery After Attempt 1 Timeout" },
  { mode: "check", scenario: "insufficient_runs", label: "Trace Check: Insufficient Observed Runs Guard (< 2 runs)" },
  { mode: "diff", scenario: "drift", label: "Replay Diff: Baseline vs Canary Non-Deterministic Drift" },
  { mode: "fixtures", scenario: "suite", label: "Chaos Fixtures: 5 Redacted Retry Edge Cases" },
];

export const REPLAY_GUIDES = [
  {
    slug: "workflow-retry-trace-audit-duplicate-side-effects",
    title: "Workflow Retry Trace Audit: Catching Duplicate Charges and Missing Effects Before Production",
    description:
      "How to audit redacted agent and workflow retry traces for double side-effects, missing compensation, and silent input drift at $0.002 per check via x402.",
    summary:
      "When an HTTP call times out at 30 seconds, naive queue workers replay the entire workflow and double-charge customers or mint duplicate webhooks. Deterministic trace invariant checks isolate exact retry violations in milliseconds.",
    competitor: "Beacon Workshop Replay Pack ($0.10/call)",
    competitorRule:
      "Choose Beacon Workshop or full Temporal Cloud enterprise replay if your organization already mandates managed vendor attestation contracts on their worker mesh.",
    pitfalls: [
      "Timeout retries without a stable idempotencyKey cause 14% of multi-step payment agents to trigger double settlements.",
      "Paying $0.10 per trace audit on single-route packs costs $100 for 1,000 CI checks versus $2.00 with ReplayPulse ($0.002/call).",
      "Approving a workflow as safe from 1 observed happy-path run hides non-deterministic ordering bugs under failure injection.",
    ],
    rows: [
      ["Price per Trace Audit", "$0.002 Base USDC (50x cheaper)", "$0.100 Base USDC"],
      ["Checks Covered", "Duplicates, missing, unexpected, drift, min-runs", "Single-trace verdict only"],
      ["MCP & Local CLI", "Streamable HTTP /mcp + stdio + npx CLI", "REST endpoint only"],
      ["Self-Hosted Kit", "$19 8-file zero-dep ZIP (MIT)", "Closed source"],
    ],
    faqs: [
      {
        q: "What kinds of side effects does ReplayPulse classify as unsafe on duplicate commit?",
        a: "Effects typed as charge, transfer, usdc_payout, webhook, email, mint, db_insert, or write that commit more than once for the same logical step or omit a stable idempotencyKey.",
      },
      {
        q: "Can ReplayPulse audit redacted traces without raw customer PII?",
        a: "Yes. Pass SHA-256 inputHashes or redacted summaries; ReplayPulse never requires raw credit cards, emails, or bearer tokens.",
      },
      {
        q: "How are invalid trace payloads handled under x402?",
        a: "Structural validation runs before facilitator settlement, returning HTTP 400 on malformed traces so failed inputs are not charged.",
      },
      {
        q: "Why does ReplayPulse check observedRuns against minObservedRuns?",
        a: "A single clean execution proves nothing about retry behavior; requiring >= 2 observed runs prevents false PASS verdicts on untested recovery paths.",
      },
      {
        q: "Can I run the trace auditor inside GitHub Actions with zero network calls?",
        a: "Yes. Use npx -y github:gewenbo01-debug/replaypulse-x402 --check trace.json or unlock the $19 self-hosted kit.",
      },
    ],
  },
  {
    slug: "ai-agent-idempotency-keys-langgraph-temporal",
    title: "Idempotency Keys for LangGraph & Temporal Agents: Stopping Double Tool Execution",
    description:
      "Enforce deterministic idempotencyKey invariants across LLM tool-call retries, LangGraph checkpoints, and webhook handlers without heavy vendor lock-in.",
    summary:
      "Autonomous agents routinely retry tool calls after transient 429 or 502 errors. Comparing step-level idempotency keys and canonical input hashes stops silent double mutations before funds leave your treasury.",
    competitor: "Temporal Cloud Replay History",
    competitorRule:
      "Pick Temporal Cloud if you run stateful long-lived worker clusters across Go/TypeScript SDKs and want hosted workflow state persistence.",
    pitfalls: [
      "Generating a fresh UUID inside the retry loop defeats idempotency and creates 2–5x duplicate ledger rows.",
      "Mutating timestamps or rounding floats inside retry inputs shifts payload hashes by 1 byte and bypasses deduplication.",
      "Skipping post-failure compensation leaves orphan reservations locked for 24+ hours.",
    ],
    rows: [
      ["Setup Footprint", "Zero-dependency JSON trace check (<5ms)", "Full worker cluster + SDK rewrite"],
      ["Idempotency Key Audit", "Flags missing, rotating, or reused keys", "Implicit SDK determinism errors only"],
      ["Input Hash Drift", "Detects canonical JSON mutation across retries", "Binary payload mismatch panic"],
      ["Cost", "$0.002/call or $19 self-hosted", "$200+/mo managed cluster"],
    ],
    faqs: [
      {
        q: "How should an AI agent derive an idempotencyKey for a paid API or transfer?",
        a: "Bind the key deterministically to workflowRunId + logicalStepId + canonical input digest, never Date.now() or Math.random().",
      },
      {
        q: "Does ReplayPulse detect when two different steps accidentally reuse the same idempotencyKey?",
        a: "Yes. Key collision across distinct logical steps or mismatched input hashes is flagged as KEY_COLLISION.",
      },
      {
        q: "Does it work with LangGraph, CrewAI, or OpenAI tool-call logs?",
        a: "Yes. Map each tool invocation to stepId, kind, status, attempt, and input (or inputHash) in the events array.",
      },
      {
        q: "What if an effect runs once with failed status and once with committed status?",
        a: "ReplayPulse only flags duplicate committed/succeeded executions; a failed attempt 1 followed by a single committed attempt 2 passes cleanly.",
      },
      {
        q: "Is there an MCP tool for live agent self-checking?",
        a: "Yes. Connect to https://replay.psyverse.fun/mcp and call audit_workflow_replay before finalizing side-effect batches.",
      },
    ],
  },
  {
    slug: "baseline-vs-canary-replay-diff-verification",
    title: "Baseline vs Canary Replay Diff: Detecting Non-Deterministic Drift in Agent Pipelines",
    description:
      "Compare baseline workflow traces against canary replays to catch missing steps, extra side-effects, retry amplification, and ordering inversions.",
    summary:
      "Prompt tweaks and dependency upgrades often alter tool-call ordering by 1–2 steps without throwing HTTP 500s. Running deterministic trace diffs across baseline and replay runs exposes behavioral drift before rollout.",
    competitor: "LangSmith or Arize Phoenix Evals",
    competitorRule:
      "Stick with LangSmith or Arize Phoenix if your team wants hosted LLM prompt playgrounds, human annotation queues, and token-level trace UIs.",
    pitfalls: [
      "Canary deploys that emit 1 extra notification webhook pass unit tests yet fail 100% of production idempotency SLAs.",
      "Latency spikes from 2 retries to 6 retries inflate x402 or LLM spend by 300% even when the final state looks valid.",
      "Comparing raw timestamps causes false negatives instead of comparing canonical step sequences and effect counts.",
    ],
    rows: [
      ["Diff Granularity", "Effect counts, step order, input hashes, retry ratio", "LLM judge text score"],
      ["Determinism", "100% reproducible SHA-256 diffReceipt", "Stochastic LLM-as-judge"],
      ["Price per Diff", "$0.003 Base USDC", "$39–$250/seat/mo SaaS"],
      ["CI Integration", "CLI exit codes + JSON verdict", "Dashboard web login"],
    ],
    faqs: [
      {
        q: "What does /api/replay/diff compare between baseline and replay traces?",
        a: "It compares committed side-effect counts, unexpected extra steps, dropped steps, input hash mutations, execution order inversions, and retry amplification.",
      },
      {
        q: "What verdicts can /api/replay/diff return?",
        a: "DETERMINISTIC_MATCH when side-effects and ordering match, NON_DETERMINISTIC_DRIFT on order or input drift, and UNSAFE_DUPLICATION when extra side-effects appear.",
      },
      {
        q: "How many trace pairs can be compared in one call?",
        a: "Each call compares a baseline/replay pair (up to 200 events per trace) in under 5ms with a SHA-256 diffReceipt.",
      },
      {
        q: "Do I have to upload production secrets to compare inputs?",
        a: "No. Redact inputs to SHA-256 hashes or key-only schemas before sending; the diff engine compares fingerprints identically.",
      },
      {
        q: "How can I test my replay detector without building mocks by hand?",
        a: "Call /api/replay/fixtures ($0.002) or /api/sample/fixtures to pull calibrated edge-case traces with expected assertions.",
      },
    ],
  },
  {
    slug: "synthetic-retry-chaos-fixtures-for-ci",
    title: "Deterministic Retry Chaos Fixtures: 5 Redacted Traces for Agent CI Pipelines",
    description:
      "Generate reproducible duplicate-charge, missing-compensation, stale-key, and out-of-order webhook traces with expected JSON verdicts for automated CI.",
    summary:
      "Most workflow teams discover retry bugs only after a real customer gets billed twice. Seeding unit tests with calibrated chaos fixtures guarantees your deduplication guardrails catch every regression.",
    competitor: "Custom Hand-Rolled Jest/Pytest Mocks",
    competitorRule:
      "Choose custom bespoke fixtures if your state machine relies on proprietary binary protobuf frames specific to an internal RPC protocol.",
    pitfalls: [
      "Happy-path mocks never test attempt 2 timeouts combined with partial attempt 1 commits.",
      "Writing 5 edge-case retry fixtures manually eats 4–6 hours per microservice and still misses clock-skew ordering inversions.",
      "Testing with unredacted production dumps risks leaking PII into CI artifact logs.",
    ],
    rows: [
      ["Scenarios Included", "5 calibrated edge cases + expected assertions", "Ad-hoc manual mocks"],
      ["PII Safety", "100% synthetic SHA-256 redacted payloads", "Risk of prod dump leaks"],
      ["Cost", "$0.002 Base USDC (or /api/sample/fixtures)", "4–6 engineering hours"],
      ["Determinism", "Seeded stable outputs for CI snapshots", "Flaky timestamp assertions"],
    ],
    faqs: [
      {
        q: "Which five failure scenarios are generated by /api/replay/fixtures?",
        a: "duplicate_charge, missing_compensation, stale_idempotency_key, out_of_order_webhook, and clean_idempotent_recovery.",
      },
      {
        q: "Can I request a specific subset or custom workflowId prefix?",
        a: "Yes. Pass scenario=duplicate_charge (or all) and workflowId to tailor the generated fixture pack.",
      },
      {
        q: "Do fixtures include expected verdicts for automated assertions?",
        a: "Yes. Each fixture embeds expectedVerdict, expectedDuplicates, expectedMissing, and expectedDrift fields.",
      },
      {
        q: "Can an AI coding agent fetch fixtures directly over MCP?",
        a: "Yes. Call generate_retry_fixtures via https://replay.psyverse.fun/mcp or npx replaypulse-x402 --fixtures.",
      },
      {
        q: "Are the generated fixtures safe to commit into public GitHub repositories?",
        a: "Yes. All identifiers, amounts, and payload hashes are synthetic and contain zero real credentials or PII.",
      },
    ],
  },
  {
    slug: "insufficient-observed-runs-guard-for-workflows",
    title: "Why 1 Observed Run Is Never Enough: Guarding Against False-Positive Workflow Safety",
    description:
      "Prevent premature PASS verdicts when retry traces lack enough observed runs or fault-injection attempts to prove idempotent recovery.",
    summary:
      "Approving an agent workflow because a single non-retry run succeeded is the #1 cause of silent production incidents. Enforcing minObservedRuns gates separates proven recovery from untested luck.",
    competitor: "Datadog Synthetic Monitoring",
    competitorRule:
      "Choose Datadog Synthetics if you want scheduled browser uptime checks across 30+ global PoPs with PagerDuty incident routing.",
    pitfalls: [
      "Marking a workflow 'verified' with observedRuns=1 ignores 100% of retry and compensation code paths.",
      "Returning generic 200 OK health status when trace telemetry is incomplete fools downstream autonomous buyers.",
      "Ignoring failed-then-retried transitions leaves dead-letter queues unmonitored until SLA breaches occur.",
    ],
    rows: [
      ["Minimum Run Gate", "Explicit minObservedRuns (default 2) check", "Passes on 1 happy-path run"],
      ["Incomplete Verdict", "Distinct INSUFFICIENT_DATA verdict", "False-positive PASS"],
      ["Per-Check Cost", "$0.002 Base USDC", "$15–$75/mo synthetic host"],
      ["Receipt Proof", "SHA-256 traceDigest + exact gap reason", "Opaque boolean pass/fail"],
    ],
    faqs: [
      {
        q: "When does ReplayPulse return INSUFFICIENT_DATA instead of PASS?",
        a: "Whenever observedRuns is below minObservedRuns (default 2) or events are missing attempt/status fields required to prove retry safety.",
      },
      {
        q: "Can I adjust minObservedRuns for single-shot non-retry jobs?",
        a: "Yes. Pass minObservedRuns=1 explicitly if you only want duplicate/missing checks on a single trace.",
      },
      {
        q: "What counts as an observed run in a trace payload?",
        a: "Distinct runId values or distinct retry attempts (or explicit observedRuns integer supplied in trace metadata).",
      },
      {
        q: "Does INSUFFICIENT_DATA still report any duplicates found in run 1?",
        a: "Yes. If duplicate or unexpected effects are already present, ReplayPulse escalates straight to FAIL.",
      },
      {
        q: "How fast does a trace check execute?",
        a: "Pure in-memory deterministic evaluation completes in under 3ms with zero external database roundtrips.",
      },
    ],
  },
];
