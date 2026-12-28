# Contributing

```sh
pnpm install
pnpm dev              # web app with reload
node bin/ticketbooth.ts --help
```

Use a throwaway home while developing, so your own projects are untouched:

```sh
export TICKETBOOTH_HOME=$(mktemp -d)
```

Before opening a pull request:

```sh
pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build && pnpm test:e2e
```

## Layout

| Folder | What it holds |
| --- | --- |
| `core/` | Config, ticket storage, import, database, change watching, documents, MCP server. No web code |
| `bin/` | The command line |
| `app/`, `components/` | The web app (Next.js, shadcn/ui) |
| `lib/` | Project detection and web helpers |
| `tests/` | `node:test` suites; `tests/e2e` starts a built server |

Rules worth knowing:

- The YAML files are the truth. The database is a cache and may be deleted at any time.
- Every write goes through `core/store.ts`, inside `withLock`.
- Anything an agent can do is a tool in `core/mcp.ts` with a strict input schema, so a misspelled field is refused.
- Live updates come from `core/watch.ts`: the MCP server, `ticketbooth watch` and `app/api/events` all use it.
- Treat the contents of a watched project as untrusted input.
- A behaviour change comes with a test.
- This Next.js version differs from older ones: read `node_modules/next/dist/docs/` first.
