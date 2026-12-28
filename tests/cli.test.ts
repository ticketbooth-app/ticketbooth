import { cli, folder, HOME, TEMP, write } from "./helpers.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const dir = folder("cli", { "todo.md": "## Area\n- [ ] Imported" });
const run = (...args: string[]) => cli(args, dir);
const ok = (...args: string[]) => {
  const r = run(...args);
  assert.equal(r.code, 0, `${args.join(" ")}: ${r.err}`);
  return r.out;
};
const fails = (reason: RegExp, ...args: string[]) => {
  const r = run(...args);
  assert.equal(r.code, 1, args.join(" "));
  assert.match(r.err, reason);
};

test("a named folder is used instead of the watched list", () => {
  const solo = folder("solo", { ".ticketbooth/config.json": JSON.stringify({ project: { key: "SOLO", name: "Solo" } }), "sub/x": "" });
  const listed = () => cli(["projects"], TEMP).out;
  const before = listed();
  assert.equal(cli(["create", "From elsewhere", "-C", path.join(solo, "sub")], dir).out, "SOLO-1");
  assert.match(cli(["list", "--dir", solo], TEMP).out, /From elsewhere/);
  assert.equal(cli(["query", "select count(*) n from tickets", "-C", solo], TEMP).out.includes('"n": 1'), true);
  assert.equal(listed(), before, "naming a folder does not watch it");
  assert.match(cli(["list", "-C", folder("bare")], TEMP).err, /ticketbooth init/);
  assert.match(cli([folder("bare")], TEMP).err, /ticketbooth init/);
});

test("help and version", () => {
  assert.match(ok("--help"), /init \[dir\]/);
  assert.match(ok("--version"), /^\d+\.\d+\.\d+/);
  fails(/Unknown command/, "dance");
  fails(/Unknown option/, "list", "--colour");
});

test("a project from start to finish", () => {
  assert.match(ok("init", "--key", "CLI", "--name", "Cli", "--type", "Library"), /Ready: Cli \(CLI\)/);
  assert.match(ok("import"), /Imported 1 tickets/);
  assert.equal(ok("create", "Second", "ticket", "--priority", "High", "--tags", "a, b", "--description", "d", "--feature", "Area"), "CLI-3");
  assert.match(ok("list"), /Second ticket/);
  assert.match(ok("list", "--all", "--limit", "1"), /CLI-1/);
  assert.match(ok("show", "CLI-3"), /title: Second ticket/);
  assert.match(ok("move", "CLI-3", "In", "Progress"), /CLI-3 → In Progress/);
  ok("comment", "CLI-3", "looks", "good");
  ok("set", "CLI-3", "severity=Major", "storyPoints=3", "tags=x,y", "description=a=b");
  ok("link", "CLI-3", "depends on", "CLI-2");
  assert.match(ok("show", "CLI-3"), /depends on/);
  ok("unlink", "CLI-3", "depends on", "CLI-2");
  assert.equal(ok("sprint", "create", "First", "one"), "1");
  ok("sprint", "start", "1");
  assert.match(ok("sprint"), /First one/);
  assert.match(ok("sprint", "complete", "1"), /moved/);
  assert.match(ok("query", "select count(*) n from tickets"), /"n": 3/);
  assert.match(ok("projects"), /CLI/);
  ok("remove");
  fails(/not being watched/, "list");
  ok("add");
});

test("mistakes are explained", () => {
  fails(/Missing ticket id/, "show");
  fails(/Write fields as name=value/, "set", "CLI-3", "severity");
  fails(/Unknown field/, "set", "CLI-3", "colour=red");
  fails(/ticketbooth link/, "set", "CLI-3", "links=zz");
  fails(/no such table/, "query", "select * from nope");
  assert.match(cli(["create", "x"], TEMP).err, /Missing --project/);
  assert.match(cli(["import", folder("plain")], TEMP).err, /run init first/);
  fails(/--port/, "serve", "--port", "nope");
});

test("serve asks for a build when there is none", (t) => {
  if (fs.existsSync(path.join(import.meta.dirname, "..", ".next", "BUILD_ID"))) return t.skip("already built");
  fails(/not built/, "serve");
});

test("skill install does not overwrite", () => {
  const skills = path.join(TEMP, "skills");
  assert.match(ok("skill", "install", skills), /Installed/);
  assert.ok(fs.existsSync(path.join(skills, "ticketbooth", "SKILL.md")));
  fails(/already exists/, "skill", "install", skills);
  fails(/skill install/, "skill");
});

test("the compiled package runs from node_modules", () => {
  const root = path.join(import.meta.dirname, "..");
  const installed = path.join(TEMP, "node_modules", "ticketbooth");
  const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
  const built = spawnSync(process.execPath, [tsc, "-p", path.join(root, "tsconfig.cli.json"), "--outDir", path.join(installed, "dist")], { encoding: "utf8" });
  assert.equal(built.status, 0, built.stdout);
  write(installed, { "package.json": fs.readFileSync(path.join(root, "package.json"), "utf8") });
  fs.symlinkSync(path.join(root, "node_modules"), path.join(installed, "node_modules"), "dir");
  const r = spawnSync(process.execPath, [path.join(installed, "dist", "bin", "ticketbooth.js"), "projects"], { encoding: "utf8", env: { ...process.env, TICKETBOOTH_HOME: HOME } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /CLI/);
});

test("next and --json for agents without MCP", () => {
  const dir = folder("json");
  cli(["init", "--key", "JSN"], dir);
  cli(["create", "Low", "--priority", "Low"], dir);
  cli(["create", "Urgent", "--priority", "Highest"], dir);
  assert.deepEqual(JSON.parse(cli(["next", "--json"], dir).out).map((t: { id: string }) => t.id), ["JSN-2", "JSN-1"]);
  assert.match(cli(["next"], dir).out, /Urgent/);
  assert.equal(JSON.parse(cli(["list", "--json"], dir).out).length, 2);
  assert.ok(JSON.parse(cli(["projects", "--json"], dir).out).some((p: { key: string }) => p.key === "JSN"));
  assert.ok(JSON.parse(cli(["show", "JSN-1", "--json"], dir).out).moves.length);
});
