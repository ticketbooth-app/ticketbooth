# ticketbooth

**Ticket tracking built for AI agents first.** Your agent picks up the next task, reads the ticket
and the specs, moves it through your workflow and records what it did. You watch and steer from a
local Jira-style board. Tickets are YAML files in your repository. No account, no hosted service.

## Connect your agent

```sh
claude mcp add --scope user ticketbooth -- ticketbooth mcp    # any MCP client can run `ticketbooth mcp`
ticketbooth skill install                                     # optional: a skill for Claude Code
```

Then ask: *"Set up ticketbooth here, plan docs/PRD.md as tickets, and start on the first one."*

| The agent wants to | Tool |
| --- | --- |
| Set up a project, import checklists | `init_project` |
| Know what to do next | `next_tickets` |
| See a ticket, its blockers and allowed moves | `get_ticket` |
| Read the PRD, architecture or UI spec | `list_documents`, `read_document` |
| Plan and record work | `create_ticket`, `update_ticket`, `link_tickets` |

A misspelled field is refused, never silently dropped. There is no delete tool.

**Live both ways.** The board updates and animates as agents, editors or `git pull` change tickets.
Agents hear what you changed: at the end of their next tool reply, by waiting with
`wait_for_changes`, or from `ticketbooth watch`. In Claude Code you can also have changes pushed into
the session with channels, a research preview:
`claude --dangerously-load-development-channels server:ticketbooth`.
Agents without MCP can use the CLI with `--json`.

## Install

Needs Node.js 22.18 or later. Tested on macOS and Linux. Windows is not tested yet.

```sh
npm install -g @ticketbooth-app/ticketbooth
```

From source:

```sh
git clone https://github.com/ticketbooth-app/ticketbooth.git && cd ticketbooth
pnpm install && pnpm build && npm link
```

## Start

```sh
cd your-project
ticketbooth init        # creates .ticketbooth/ and watches this folder
ticketbooth import      # optional: markdown checkboxes become tickets (safe to repeat)
ticketbooth create "Sign-in screen" --type Story --priority High
ticketbooth             # launches the app and opens it in your browser
```

Commit `.ticketbooth/` with your code, so tickets branch and merge with it.

## Which projects

Run `ticketbooth` from anywhere.

```sh
ticketbooth                      # every watched project, from ~/.ticketbooth/projects.yaml
ticketbooth ~/code/api           # only this folder, watched or not
ticketbooth list -C ~/code/api   # any command can be pointed at a folder
```

A folder you name must have `.ticketbooth/` (at it or above it). Naming it does not add it to the list.

## Commands

| Command | What it does |
| --- | --- |
| `init [dir] [--key --name --type]` | Set up a project and watch it |
| `add [dir]`, `remove [dir]`, `projects` | Choose which folders are watched |
| `import [dir] [--from folder]` | Turn markdown checkboxes into tickets |
| `list`, `show <ID>`, `create <title>` | Read and add tickets |
| `move <ID> <status>`, `set <ID> field=value`, `comment <ID> <text>` | Change tickets |
| `link <ID> "<relationship>" <ID>`, `unlink` | Relate tickets |
| `sprint list\|create\|start\|complete` | Run sprints |
| `query "<select ...>"` | SQL over every project |
| `serve [dir...] [--port N] [--no-open]` | Launch the app (the default command) |
| `mcp [dir...]` | MCP server on stdio |
| `watch [--ignore ai]` | Print each ticket change as it happens |
| `next`, `show <ID> --json` | What to work on; a ticket with its blockers and allowed moves |
| `skill install [dir]` | Install the agent skill (default `~/.claude/skills`) |

## AI agents

```sh
claude mcp add --scope user ticketbooth -- ticketbooth mcp
ticketbooth skill install
```

Any MCP client can run `ticketbooth mcp`.

## Settings and branding

`~/.ticketbooth/config.yaml`. Everything is optional.

```yaml
port: 4321
branding:
  name: Acme Boards          # title and sidebar
  logo: brand/logo.svg       # relative to ~/.ticketbooth, or an absolute path
  logoDark: brand/dark.svg   # used in dark mode
  icon: brand/icon.png       # browser tab
  url: https://acme.example  # footer link
  footer: Built by           # line above the logo at the bottom of the sidebar
```

Images may be svg, png, jpg, webp or ico. Reload the page to see a change.

`TICKETBOOTH_HOME` moves this folder elsewhere.

## Where things are

| File | What it holds |
| --- | --- |
| `<project>/.ticketbooth/config.json` | Ticket types, priorities, statuses, workflow, project details |
| `<project>/.ticketbooth/tickets/<feature>/<KEY>-<n>.yaml` | One ticket |
| `<project>/.ticketbooth/sprints.yaml` | Sprints |
| `~/.ticketbooth/projects.yaml` | Watched folders |
| `~/.ticketbooth/ticketbooth.db` | SQLite copy of the YAML, safe to delete |

## Project detection

The web app reads manifests to show what each project is built with: JavaScript and TypeScript
(React, Next.js, Vue, Nuxt, Svelte, Angular, Astro, Electron, Tauri, React Native, Expo), Flutter,
Dart, Swift, Kotlin, Java, Python, Go, Rust, Ruby, PHP, .NET, Elixir, C/C++, Unity and Godot.
A project it does not recognise works the same, without the badges.

## Security

The server has no login. It listens on `127.0.0.1` only, refuses other host names and cross-site
data requests, and loads no remote images. Anyone who can use your machine can use it.
See [SECURITY.md](SECURITY.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). MIT licensed.
