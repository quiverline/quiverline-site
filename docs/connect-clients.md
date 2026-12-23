# Connect clients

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

Any client that speaks MCP over Streamable HTTP works the same way: name it `quiverline`, point it at the endpoint, and confirm `tools/list` returns twelve tools.
