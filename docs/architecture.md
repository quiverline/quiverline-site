# Architecture

- `public/` — the website at quiverline.xyz: setup wizard, live Clanker board, Guard, safety tools, policy builder, portfolio X-ray, fee calculator.
- `api/mcp.js` — stateless Streamable HTTP MCP server (JSON-RPC 2.0), rewritten to `/mcp` by `vercel.json`. No auth, because every tool is read-only. Rate limited per IP, short resclankere cache, upstream timeouts.
- `src/` — shared pure logic (fee math, tool catalog) covered by `test/`.
- `scripts/check-endpoint.mjs` — verifies the live endpoint answers `tools/list` with twelve tools.

Data sources, labelled in every result: Base RPC, GeckoTerminal, DexScreener, and the Clanker API (server-side, since it is not CORS-accessible from browsers).
