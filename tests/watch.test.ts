import { CLI, cli, folder, write } from "./helpers.ts";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const store = await import("../core/store.ts");
const { createFeed, describe, watchFiles } = await import("../core/watch.ts");
const until = async (check: () => boolean, what: string) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(check(), what);
};

test("the feed reports changes by app, hand and removal, and nothing twice", () => {
  const dir = folder("feed");
  cli(["init", "--key", "FEED"], dir);
  store.createTicket("FEED", { title: "One", feature: "A" });
  const feed = createFeed("FEED");
  assert.deepEqual(feed.poll(), { changes: [], dirty: false });
  assert.deepEqual(feed.poll(), { changes: [], dirty: false });

  store.updateTicket("FEED-1", { status: "In Progress", comment: "on it", author: "ai" });
  let [c] = feed.poll().changes;
  assert.equal(c.by, "ai");
  assert.match(describe(c), /FEED-1 changed by ai: .*status To Do → In Progress.*comment from ai: "on it"/);

  const file = store.locate("FEED-1").file;
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("title: One", "title: Uno"));
  [c] = feed.poll().changes;
  assert.equal(c.by, "file");
  assert.match(describe(c), /by a file edit: title One → Uno/);

  fs.writeFileSync(file, "not: [valid");
  assert.deepEqual(feed.poll().changes, [], "a half-written file is not a removal");

  store.createTicket("FEED", { title: "Two" });
  assert.match(feed.poll().changes.map(describe).join(), /FEED-2 created by me: Two/);
  fs.rmSync(store.locate("FEED-2").file);
  assert.match(feed.poll().changes.map(describe).join(), /FEED-2 removed/);

  store.createSprint("FEED", {});
  assert.deepEqual(feed.poll(), { changes: [], dirty: true });
});

test("watching notices a write", async () => {
  const dir = folder("watched");
  cli(["init", "--key", "WAT"], dir);
  let seen = 0;
  const stop = watchFiles(() => seen++, 60_000);
  await new Promise((r) => setTimeout(r, 300));
  write(dir, { ".ticketbooth/sprints.yaml": "sprints: []\n" });
  await until(() => seen > 0, "no event");
  stop();
});

test("an agent hears about changes made elsewhere, but not its own", async () => {
  const dir = folder("notify");
  cli(["init", "--key", "NTF"], dir);
  cli(["create", "Watch me"], dir);
  const client = new Client({ name: "agent", version: "1" });
  const pushed: string[] = [];
  client.fallbackNotificationHandler = async (n) => { if (n.method === "notifications/claude/channel") pushed.push(String(n.params!.content)); };
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, "mcp"], cwd: dir, env: process.env as Record<string, string> }));
  const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })).content as { text: string }[];
  try {
    assert.ok(client.getServerCapabilities()!.experimental!["claude/channel"]);
    assert.equal((await call("update_ticket", { id: "NTF-1", priority: "High" })).length, 1);
    assert.equal((await call("get_ticket", { id: "NTF-1" })).length, 1, "its own write is not news");
    assert.deepEqual(pushed, []);

    store.updateTicket("NTF-1", { comment: "please add tests" });
    await until(() => pushed.length > 0, "nothing was pushed");
    assert.match(pushed[0], /NTF-1 changed by me: comment from me: "please add tests"/);
    const next = await call("list_projects");
    assert.match(next[1].text, /Changed by others since your last call:\nNTF-1 changed by me/);
    assert.equal((await call("list_projects")).length, 1, "told once");

    const waiting = call("wait_for_changes", { timeoutSeconds: 20 });
    await new Promise((r) => setTimeout(r, 300));
    store.updateTicket("NTF-1", { status: "In Progress" });
    assert.match(JSON.parse((await waiting)[0].text).changes[0], /status To Do → In Progress/);
    assert.match((await call("wait_for_changes", { timeoutSeconds: 1 }))[0].text, /Nothing changed/);
  } finally {
    await client.close();
  }
});

test("ticketbooth watch prints changes, without the ignored author", async () => {
  const dir = folder("cli-watch");
  cli(["init", "--key", "CW"], dir);
  cli(["create", "Line"], dir);
  const child = spawn(process.execPath, [CLI, "watch", "--ignore", "ai", "-C", path.resolve(dir)], { env: process.env });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  try {
    await new Promise((r) => setTimeout(r, 1500));
    store.updateTicket("CW-1", { priority: "Low", author: "ai" });
    await new Promise((r) => setTimeout(r, 1500));
    store.updateTicket("CW-1", { status: "In Progress" });
    await until(() => out.includes("In Progress"), "nothing printed");
    assert.ok(!out.includes("priority"), out);
  } finally {
    child.kill();
  }
});
