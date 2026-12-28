#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { packageRoot, version } from "../core/package.ts";

// node:sqlite prints an experimental warning that would clutter every command.
process.removeAllListeners("warning");

const HELP = `ticketbooth: file-based tickets in .ticketbooth/

  ticketbooth                                  web UI for every watched project
  ticketbooth <dir>...                         web UI for just these project folders
  -C, --dir <dir>                              run any command on this project folder

  init [dir] [--key K] [--name N] [--type T]   create .ticketbooth and watch this project
  add [dir] | remove [dir]                     watch or stop watching a project
  projects                                     list watched projects
  import [dir] [--from folder]                 turn markdown checkboxes into tickets
  list [--status S] [--tag T] [--feature F] [--text Q] [--all] [--project K] [--limit N]
  next [--project K] [--limit N]               what to work on next
  show <ID>                                    add --json for links, blockers and allowed moves
  --json                                       machine-readable list, next, show, projects
  create <title> [--type T] [--feature F] [--priority P] [--tags a,b] [--description D] [--project K]
  move <ID> <status>
  comment <ID> <text>
  link <ID> "<relationship>" <ID>             e.g. link DAYL-2 "depends on" DAYL-1
  unlink <ID> "<relationship>" <ID>
  watch [--project K] [--ignore ai] [--json]   print each ticket change as it happens
  query "<select ...>"
  set <ID> field=value ...                     e.g. severity=Major storyPoints=3 sprint=1
  sprint list|create [name]|start <id>|complete <id> [--project K]
  serve [dir...] [--port N] [--no-open] [--dev]  web UI on http://127.0.0.1:4321
  mcp [dir...]                                 MCP server on stdio
  skill install [dir]                          add the agent skill (default ~/.claude/skills)
  --version

Settings: ~/.ticketbooth/config.yaml (branding, port). Set TICKETBOOTH_HOME to use another folder.`;

function parse() {
  return parseArgs({
    allowPositionals: true,
    options: {
      key: { type: "string" }, name: { type: "string" }, type: { type: "string" }, from: { type: "string" },
      status: { type: "string" }, tag: { type: "string" }, tags: { type: "string" }, feature: { type: "string" },
      text: { type: "string" }, project: { type: "string" }, limit: { type: "string" }, priority: { type: "string" },
      description: { type: "string" }, port: { type: "string" }, all: { type: "boolean" }, dev: { type: "boolean" }, "no-open": { type: "boolean" },
      json: { type: "boolean" }, ignore: { type: "string" }, help: { type: "boolean" }, version: { type: "boolean" }, dir: { type: "string", short: "C", multiple: true },
    },
  });
}

const COMMANDS = ["watch", "next", "init", "add", "remove", "projects", "import", "list", "show", "create", "move", "comment", "link", "unlink", "set", "sprint", "serve", "mcp", "skill", "query"];

function need(value: string | undefined, what: string) {
  if (!value) throw new Error(`Missing ${what}. See: ticketbooth --help`);
  return value;
}

const isFree = (port: number) => new Promise<boolean>((resolve) => {
  const probe = createServer().once("error", () => resolve(false)).once("listening", () => probe.close(() => resolve(true)));
  probe.listen(port, "127.0.0.1");
});
async function freePort(from: number) {
  for (let port = from; port < from + 20; port++) if (await isFree(port)) return port;
  throw new Error(`No free port from ${from}. Choose one with --port`);
}

/** The instance id of whatever answers on a port: "" if it is not ticketbooth, undefined if nothing answers. */
const whoIsThere = (port: number) => fetch(`http://127.0.0.1:${port}/favicon.svg`, { signal: AbortSignal.timeout(2000) })
  .then((r) => r.headers.get("x-ticketbooth") ?? "", () => undefined);

function openBrowser(url: string) {
  const [command, ...args] = process.platform === "darwin" ? ["open", url] : process.platform === "win32" ? ["cmd", "/c", "start", "", url] : ["xdg-open", url];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

async function main() {
  const { values: opt, positionals } = parse();
  let [command = "serve", ...args] = positionals;
  if (opt.version) return console.log(version());
  if (opt.help) return console.log(HELP);
  // `ticketbooth ./my-project` is short for `ticketbooth serve ./my-project`.
  if (!COMMANDS.includes(command) && fs.statSync(command, { throwIfNoEntry: false })?.isDirectory()) [command, args] = ["serve", [command, ...args]];
  const store = await import("../core/store.ts");
  const dirs = [...(opt.dir ?? []), ...(command === "serve" || command === "mcp" ? args : [])];
  if (dirs.length) store.setScope(dirs);
  const current = () => opt.project ?? store.currentKey();
  const print = (items: object[], columns?: string[]) => (opt.json ? console.log(JSON.stringify(items)) : console.table(items, columns));
  switch (command) {
    case "init": {
      const c = store.init(args[0] ?? ".", { key: opt.key, name: opt.name, type: opt.type });
      return console.log(`Ready: ${c.project.name} (${c.project.key})`);
    }
    case "add": return store.register(args[0] ?? ".");
    case "remove": return store.unregister(args[0] ?? ".");
    case "projects": return print(store.projects().map((p) => ({ key: p.config.project.key, name: p.config.project.name, path: p.path })));
    case "import": {
      const dir = need(store.findRoot(args[0] ?? ".") ?? undefined, ".ticketbooth (run init first)");
      const { importMarkdown } = await import("../core/import.ts");
      const r = importMarkdown(dir, opt.from ? path.resolve(opt.from) : dir);
      return console.log(`Imported ${r.tickets} tickets in ${r.features} features`);
    }
    case "list": {
      const { search } = await import("../core/db.ts");
      return print(search({ project: current(), status: opt.status, tag: opt.tag, feature: opt.feature, text: opt.text, open: !opt.all && !opt.status, limit: opt.limit ? Number(opt.limit) : undefined }),
        ["id", "type", "status", "priority", "title"]);
    }
    case "next": {
      const { nextTickets } = await import("../core/agent.ts");
      return print(nextTickets(need(current(), "--project"), opt.limit ? Number(opt.limit) : undefined), ["id", "type", "status", "priority", "title"]);
    }
    case "watch": {
      const { createFeed, describe, watchFiles } = await import("../core/watch.ts");
      const feed = createFeed(current()?.toUpperCase());
      feed.poll();
      watchFiles(() => {
        for (const c of feed.poll().changes) if (c.by !== opt.ignore) console.log(opt.json ? JSON.stringify(c) : describe(c));
      }, 1000);
      setInterval(() => {}, 60_000); // stay until stopped
      return;
    }
    case "show": {
      const id = need(args[0], "ticket id");
      if (!opt.json) return console.log(fs.readFileSync(store.locate(id).file, "utf8"));
      const { brief } = await import("../core/agent.ts");
      return console.log(JSON.stringify(brief(id)));
    }
    case "create": {
      const t = store.createTicket(need(current(), "--project"), {
        title: need(args.join(" "), "title"), type: opt.type, feature: opt.feature, priority: opt.priority,
        description: opt.description, tags: opt.tags?.split(",").map((s) => s.trim()).filter(Boolean),
      });
      return console.log(t.id);
    }
    case "move": {
      const t = store.updateTicket(need(args[0], "ticket id"), { status: need(args.slice(1).join(" "), "status") });
      return console.log(`${t.id} → ${t.status}`);
    }
    case "comment": {
      store.updateTicket(need(args[0], "ticket id"), { comment: need(args.slice(1).join(" "), "comment") });
      return;
    }
    case "link":
    case "unlink": {
      const [from, type, to] = [need(args[0], "ticket id"), need(args[1], "relationship"), need(args[2], "other ticket id")];
      if (command === "link") store.linkTickets(from, type, to);
      else store.unlinkTickets(from, type, to);
      return;
    }
    case "set": {
      const patch: Record<string, unknown> = {};
      for (const pair of args.slice(1)) {
        const at = pair.indexOf("=");
        if (at < 1) throw new Error(`Write fields as name=value, not "${pair}"`);
        const [k, v] = [pair.slice(0, at), pair.slice(at + 1)];
        patch[k] = ["tags", "components", "fixVersions"].includes(k) ? v.split(",").filter(Boolean) : ["sprint", "storyPoints"].includes(k) && v ? Number(v) : v;
      }
      store.updateTicket(need(args[0], "ticket id"), patch);
      return;
    }
    case "sprint": {
      const key = need(current(), "--project");
      const [action = "list", value] = args;
      if (action === "create") console.log(store.createSprint(key, { name: args.slice(1).join(" ") }).id);
      else if (action === "start") store.startSprint(key, Number(need(value, "sprint id")));
      else if (action === "complete") console.log(store.completeSprint(key, Number(need(value, "sprint id"))));
      else console.table(store.readSprints(store.project(key).path));
      return;
    }
    case "query": {
      const { query } = await import("../core/db.ts");
      const r = query(need(args.join(" "), "SQL"));
      if ("error" in r) throw new Error(r.error);
      return console.log(JSON.stringify(r.rows.map((row) => Object.fromEntries(r.columns.map((c, i) => [c, row[i]]))), null, 1));
    }
    case "serve": {
      const app = packageRoot();
      const { readSettings, validPort } = await import("../core/settings.ts");
      let port = opt.port ? Number(opt.port) : readSettings().port;
      if (!validPort(port)) throw new Error("--port must be a number from 1 to 65535");
      // Only a person at a terminal wants a browser window.
      const open = (url: string) => { if (!opt["no-open"] && process.stdout.isTTY) openBrowser(url); };
      const running = await whoIsThere(port);
      if (running === store.instanceId()) {
        console.log(`Ticketbooth is already running: http://127.0.0.1:${port}`);
        return open(`http://127.0.0.1:${port}`);
      }
      // Something else has the port, so take the next one unless a port was asked for.
      if (!opt.port) port = await freePort(port);
      const mode = opt.dev ? "dev" : "start";
      if (mode === "start" && !fs.existsSync(path.join(app, ".next", "BUILD_ID"))) throw new Error(`The web app is not built. Run: (cd ${app} && pnpm build)`);
      const next = createRequire(path.join(app, "package.json")).resolve("next/dist/bin/next");
      const server = spawn(process.execPath, [next, mode, "-H", "127.0.0.1", "-p", String(port)], { cwd: app, stdio: "inherit" });
      for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.kill(signal));
      server.on("exit", (code) => { process.exitCode = code ?? 0; });
      const url = `http://127.0.0.1:${port}`;
      for (let tries = 0; tries < 150 && server.exitCode === null; tries++) {
        if ((await whoIsThere(port)) !== undefined) {
          console.log(`Ticketbooth: ${url}`);
          open(url);
          break;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      return;
    }
    case "skill": {
      if (args[0] !== "install") throw new Error("Use: ticketbooth skill install [dir]");
      const target = path.join(path.resolve(args[1] ?? path.join(os.homedir(), ".claude", "skills")), "ticketbooth");
      if (fs.lstatSync(target, { throwIfNoEntry: false })) throw new Error(`${target} already exists. Remove it first to reinstall.`);
      fs.cpSync(path.join(packageRoot(), "skills", "ticketbooth"), target, { recursive: true });
      return console.log(`Installed the skill in ${target}`);
    }
    case "mcp": {
      const { serveMcp } = await import("../core/mcp.ts");
      return serveMcp();
    }
    default: throw new Error(`Unknown command "${command}"\n\n${HELP}`);
  }
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
