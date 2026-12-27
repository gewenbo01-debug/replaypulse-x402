# ReplayPulse x402
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-gewenbo01-debug-replaypulse-x402-2b7734c3/badge.svg)](https://www.tensorblock.co/mcp/servers/github-gewenbo01-debug-replaypulse-x402-2b7734c3)


Deterministic workflow retry & replay trace auditor for autonomous agents and distributed pipelines. Catch duplicate side-effects, missing required effects, input hash drift, and insufficient observed runs from **$0.002 USDC on Base** (50x cheaper than $0.10 alternatives) or self-host the **$19 8-file MIT Kit**.

- **Live Web & Docs:** [https://replay.psyverse.fun](https://replay.psyverse.fun)
- **Streamable HTTP MCP:** `https://replay.psyverse.fun/mcp`
- **Glama Connector:** [https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/replaypulse-x402](https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/replaypulse-x402)
- **All-Kit Bundle ($59):** [https://sovereign-ai.psyverse.fun](https://sovereign-ai.psyverse.fun)
- **Treasury:** `0x240C74A953Fc04Fe8cD713c68b53e94d9b449F8C` (`gewenbo.eth`)

## Endpoints

| Route | Method | Price (Base USDC) | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/replay/check` | `POST` | `$0.002` | Audit redacted retry trace for duplicates, missing effects, input drift, & minObservedRuns |
| `/api/replay/diff` | `POST` | `$0.003` | Compare baseline vs canary replay traces for side-effect deltas & ordering drift |
| `/api/replay/fixtures` | `GET` | `$0.002` | Generate 5 redacted retry chaos fixtures with expected verdicts |
| `/mcp` | `POST` | Free + x402 | 6 read-only Streamable HTTP MCP tools |

## Quick CLI

```bash
npx -y github:gewenbo01-debug/replaypulse-x402 --check --sample
npx -y github:gewenbo01-debug/replaypulse-x402 --diff --sample
npx -y github:gewenbo01-debug/replaypulse-x402 --fixtures --sample
npx -y github:gewenbo01-debug/replaypulse-x402 --stdio
```
