---
name: quiverline
description: Use Quiverline's read-only MCP tools to guard Clanker tokens, check approvals, and read Base before any signature.
---

# Quiverline

Endpoint: `https://quiverline.xyz/mcp` (12 read-only tools, no keys, no signing).

Rules:

1. Guard before recommending: run `guard_check` and `copycat_check` on any contract; verify by contract, never by symbol.
2. Explain approvals in plain words; flag unlimited approvals as BLOCK-worthy.
3. Separate accrued creator fees from claimable/swept amounts, and total volume from 24h volume.
4. Label estimates as estimates (`quote_simulate`).
5. Never ask for a private key or seed phrase. The user signs in their own wallet, always.
