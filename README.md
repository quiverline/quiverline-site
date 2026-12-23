<div align="center">

<img src="banner.png" alt="Quiverline — aim before you sign" width="100%" />

[![Website](https://img.shields.io/badge/website-quiverline.xyz-111827?style=flat-square)](https://quiverline.xyz)
[![X](https://img.shields.io/badge/X-@usequiverline-000000?style=flat-square&logo=x)](https://x.com/usequiverline)
[![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-a78bfa?style=flat-square)](https://quiverline.xyz/mcp)
![Tools](https://img.shields.io/badge/tools-12_read--only-5eeabe?style=flat-square)
![Networks](https://img.shields.io/badge/networks-1-00c805?style=flat-square)
![Node](https://img.shields.io/badge/node-%E2%89%A518-5b21b6?style=flat-square&logo=node.js&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-ddd6fe?style=flat-square)](LICENSE)

**[Website](https://quiverline.xyz)** · **[Get started](docs/getting-started.md)** · **[Tools](docs/tools.md)** · **[Docs](docs/getting-started.md)** · **[X / Twitter](https://x.com/usequiverline)**

</div>

---

**Quiverline** is the MCP control layer for **Base (8453) + Clanker**. Your AI agent prepares and explains a trade; Quiverline checks the token, the approval, and your limits before anything is signed. It holds **no keys**: every signature stays in your own wallet.

```
https://quiverline.xyz/mcp
```

No account. No API key. Nothing to install.

## Highlights

- **Guard every token** — paste a contract, get a transparent 0–100 score with a plain reason for every factor.
- **Catch copycats** — same name, different token. Quiverline verifies by contract, never by symbol.
- **Block blind signing** — unlimited approvals and dangerous intents return PASS / WARN / BLOCK in plain words.
- **Watch Clanker live** — most-traded pools, fresh launches, radar, and leaderboard from public indexers, chain-verified against the Base RPC.
- **Exact fee math** — Clanker v5: creator tax 1–10%, Clanker share is min(1%, max(10% of tax, 0.5%)). $10,000 volume at 2% tax → creator $150, Clanker $50.
- **Zero custody** — no wallet on the server, no tool can sign or send, nothing secret is ever asked for.

## Quick start

**Claude Code**

```bash
claude mcp add --transport http quiverline https://quiverline.xyz/mcp
```

**Cursor** — `.cursor/mcp.json`

```json
{ "mcpServers": { "quiverline": { "url": "https://quiverline.xyz/mcp" } } }
```

**VS Code** — `.vscode/mcp.json`

```json
{ "servers": { "quiverline": { "type": "http", "url": "https://quiverline.xyz/mcp" } } }
```

More clients: [docs/connect-clients.md](docs/connect-clients.md).

Then ask:

> *Guard this Clanker contract before I buy.* *Is this approval unlimited?* *What is most traded on Clanker right now?* *How much does a creator earn on $10,000 volume with a 2% tax?*

## See it work

On [quiverline.xyz](https://quiverline.xyz), the live demo runs an unlimited-approval request through the checker: it gets simulated, explained, and **BLOCKED**. The limited version returns **PASS**. Same agent, same trade — the difference is aiming first.

## Tools

Twelve read-only tools on one endpoint:

| Tool | What it does |
| --- | --- |
| `chain_status` | Base block, gas, and RPC health |
| `guard_check` | Transparent 0–100 risk score with per-factor reasons |
| `token_intel` | Price, liquidity, volume, holders, tax, and pool data |
| `most_traded` | Live ranking of Clanker pools by 24h volume |
| `launches_feed` | Fresh Clanker launches, newest first |
| `creator_fees` | Creator tax, total volume, accrued fees, payout state |
| `fee_calculator` | Exact Clanker fee math for any volume and creator tax |
| `wallet_profile` | Read-only balances and activity on chain 8453 |
| `quote_simulate` | Estimated quote with price impact — labelled estimate |
| `copycat_check` | Canonical contract, or a same-symbol copycat? |
| `risk_check` | PASS / WARN / BLOCK for an approval or transaction intent |
| `token_search` | Find Clanker tokens by name or symbol |

Full reference: [docs/tools.md](docs/tools.md). Server code also lives in [quiverline/quiverline-mcp](https://github.com/quiverline/quiverline-mcp).

## Networks

| Network | Chain ID | Gas | Focus |
| --- | --- | --- | --- |
| Base | 8453 | ETH | Clanker launches, Guard, live board, creator fees |

One chain, done properly.

## $QUIVERLINE

|  |  |
| --- | --- |
| Contract address | No official Base contract yet — $QUIVERLINE is moving to Base + Clanker; verify by contract, never by symbol |
| Network | Base (chain ID 8453), Clanker |
| Official updates | [quiverline.xyz](https://quiverline.xyz) · [@usequiverline](https://x.com/usequiverline) |

Any token claiming to be $QUIVERLINE before an official announcement is unverified. Verify by contract, never by symbol.

## Claude skill

[`skills/quiverline/SKILL.md`](skills/quiverline/SKILL.md) teaches an AI client to use Quiverline well: guard before recommending, explain approvals in plain words, separate accrued fees from claimable, and never ask for keys.

## The website

[quiverline.xyz](https://quiverline.xyz) is the control room, in [`public/`](public/): setup wizard that generates your MCP config, live Clanker board with radar and leaderboard, Guard, safety tools (permit check, injection shield, approval checker, decode + simulate), policy builder, portfolio X-ray, and the exact fee calculator. Wallet connect is read-only.

Honest status, labelled on the site itself: website, hosted MCP, Guard, live board, safety tools, and fee calculator are **Live**; policy builder and agent templates are **Preview** (local only — enforcement is not live yet); agent-wallet enforcement, autopilot, privacy relay, Safe execution, inheritance switch, and tag-to-buy are **Planned**.

## How it works

A stateless MCP server runs as a serverless function at [`api/mcp.js`](api/mcp.js), rewritten to `/mcp` by [`vercel.json`](vercel.json). It speaks Streamable HTTP JSON-RPC 2.0, holds no keys, and cannot sign or send. Reads come from the Base RPC, GeckoTerminal / DexScreener indexers, and the Clanker API server-side, each labelled with its source and timestamp. More in [docs/architecture.md](docs/architecture.md).

## Run your own

```bash
git clone https://github.com/quiverline/quiverline-site.git
cd quiverline-site
npm test                 # offline tests: fee math + tool catalog
npm run check:endpoint   # verify the live endpoint lists 12 tools
```

Deploy `public/` plus `api/` to Vercel, or serve `public/` with any static host and point clients at the hosted endpoint.

## Documentation

[Getting started](docs/getting-started.md) · [Connect clients](docs/connect-clients.md) · [Tools](docs/tools.md) · [Networks](docs/networks.md) · [Security](docs/security.md) · [Architecture](docs/architecture.md) · [FAQ](docs/faq.md) · [Roadmap](docs/roadmap.md)

## Security

Quiverline never holds keys and cannot send transactions. Scores and simulations are snapshots with visible factors — always verify in your wallet before signing. Never paste a private key or seed phrase into any tool, including this one. Report vulnerabilities privately — see [SECURITY.md](SECURITY.md).

## Contributing

Issues and pull requests are welcome: [CONTRIBUTING.md](CONTRIBUTING.md). One hard rule: keep the read-only boundary. No feature may sign, send, or ask for secrets.

## Contributors

| [@quiverline](https://github.com/quiverline) | Creator & maintainer |
| --- | --- |

## Community

- Website: [quiverline.xyz](https://quiverline.xyz)
- X / Twitter: [@usequiverline](https://x.com/usequiverline)
- GitHub: [@quiverline](https://github.com/quiverline)
- MCP endpoint: `https://quiverline.xyz/mcp`

## License

[MIT](LICENSE) © 2026 Quiverline
