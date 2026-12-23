# Contributing

Issues and pull requests are welcome.

One hard rule: keep the read-only boundary. No feature may sign, send, or ask for secrets.

Before opening a PR:

```bash
npm test
npm run check:endpoint
```

Keep status labels honest: Live means live, Preview means local-only, Planned means not built yet.
