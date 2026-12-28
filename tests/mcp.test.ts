import { CLI, cli, folder } from "./helpers.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("every MCP tool", async () => {
  const dir = folder("mcp");
  assert.equal(cli(["init", "--key", "MCP"], dir).code, 0);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, "mcp"], cwd: dir, env: process.env as Record<string, string> }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { text: string }[])[0].text;
    assert.ok(!r.isError, `${name}: ${text}`);
    return JSON.parse(text);
  };
  try {
    assert.equal((await call("list_projects")).current, "MCP");
    assert.equal((await call("get_config", { project: "MCP" })).project.key, "MCP");
    const one = await call("create_ticket", { project: "MCP", title: "One" });
    const two = await call("create_ticket", { project: "MCP", title: "Two" });
    assert.equal((await call("search_tickets", { project: "MCP", text: "One" })).length, 1);
    assert.equal((await call("update_ticket", { id: one.id, status: "In Progress", comment: "started" })).comments[0].author, "ai");
    await call("link_tickets", { id: two.id, type: "depends on", target: one.id });
    assert.equal((await call("get_ticket", { id: one.id })).links[0].type, "is depended on by");
    assert.deepEqual((await call("get_ticket", { id: two.id })).blockedBy, [one.id]);
    assert.deepEqual((await call("next_tickets")).map((t: { id: string }) => t.id), [one.id], "blocked work is left out");
    await call("unlink_tickets", { id: two.id, type: "depends on", target: one.id });
    const sprint = await call("create_sprint", { project: "MCP" });
    assert.equal((await call("start_sprint", { project: "MCP", id: sprint.id }))[0].state, "active");
    assert.equal((await call("list_sprints", { project: "MCP" })).length, 1);
    assert.deepEqual(await call("complete_sprint", { project: "MCP", id: sprint.id }), { moved: 0 });
    assert.equal((await call("query", { sql: "select count(*) n from tickets where project = 'MCP'" })).rows[0][0], 2);
    const bad = await client.callTool({ name: "get_ticket", arguments: { id: "MCP-99" } });
    assert.ok(bad.isError);
  } finally {
    await client.close();
  }
});

test("MCP limited to a folder", async () => {
  const dir = folder("mcp-solo", { ".ticketbooth/config.json": JSON.stringify({ project: { key: "ONLY", name: "Only" } }) });
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, "mcp", dir], cwd: folder("elsewhere"), env: process.env as Record<string, string> }));
  try {
    const r = await client.callTool({ name: "list_projects", arguments: {} });
    const out = JSON.parse((r.content as { text: string }[])[0].text);
    assert.equal(out.current, "ONLY");
    assert.deepEqual(out.projects.map((p: { key: string }) => p.key), ["ONLY"]);
  } finally {
    await client.close();
  }
});

test("an agent can set up a project, read its specs and work a ticket", async () => {
  const dir = folder("agent", {
    "docs/PRD.md": "# Product\n\nWhat to build.\n", "docs/manual.pdf": "%PDF", "docs/long.md": "x".repeat(150_000),
    "todo.md": "## Sign in\n- [ ] Password reset\n",
  });
  const client = new Client({ name: "agent", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, "mcp"], cwd: folder("nowhere"), env: process.env as Record<string, string> }));
  const raw = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { failed: !!r.isError, text: (r.content as { text: string }[])[0].text };
  };
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await raw(name, args);
    assert.ok(!r.failed, `${name}: ${r.text}`);
    return JSON.parse(r.text);
  };
  const refused = async (name: string, args: Record<string, unknown>, why: RegExp) => {
    const r = await raw(name, args);
    assert.ok(r.failed, `${name} should be refused: ${r.text}`);
    assert.match(r.text, why);
  };
  try {
    assert.match(client.getInstructions()!, /next_tickets/);
    const { tools } = await client.listTools();
    for (const t of tools) assert.ok(t.description && t.annotations, `${t.name} is described and annotated`);
    await refused("next_tickets", {}, /init_project/);
    await refused("init_project", { dir: "relative" }, /absolute/);
    assert.deepEqual(await call("init_project", { dir, key: "AGNT", import: true }), { project: "AGNT", name: "agent", imported: 1 });
    assert.equal((await call("init_project", { dir, import: true })).imported, 0, "safe to repeat");

    assert.equal((await call("list_documents", { project: "AGNT" }))[0].kind, "PRD");
    assert.match((await call("read_document", { project: "AGNT", path: "docs/PRD.md" })).text, /What to build/);
    const part = await call("read_document", { project: "AGNT", path: "docs/long.md" });
    assert.equal(part.nextOffset, 100_000);
    assert.equal((await call("read_document", { project: "AGNT", path: "docs/long.md", offset: part.nextOffset })).nextOffset, null);
    await refused("read_document", { project: "AGNT", path: "../nowhere" }, /No document/);
    await refused("read_document", { project: "AGNT", path: "docs/manual.pdf" }, /PDF/);

    const [task] = await call("next_tickets", { project: "AGNT" });
    assert.equal(task.title, "Password reset");
    const before = await call("get_ticket", { id: task.id });
    assert.ok(before.moves.some((m: { to: string }) => m.to === "In Progress"));
    await refused("update_ticket", { id: task.id, status: "Nonsense" }, /./);
    await refused("update_ticket", { id: task.id, labels: ["a"] }, /labels|[Uu]nrecognized/);
    await refused("create_ticket", { project: "AGNT", title: "x", points: 3 }, /points|[Uu]nrecognized/);
    await refused("update_ticket", { id: task.id }, /Nothing to change/);
    await refused("query", { sql: "delete from tickets" }, /SELECT/);

    const sub = await call("create_ticket", { project: "AGNT", title: "Reset email", type: "Sub-task", parent: task.id });
    assert.equal(sub.reporter, "ai");
    assert.deepEqual((await call("next_tickets", { project: "AGNT" })).map((t: { id: string }) => t.id), [sub.id], "the sub-task comes before its parent");
    assert.equal((await call("get_ticket", { id: task.id })).children[0].id, sub.id);
    await call("update_ticket", { id: sub.id, status: "In Progress" });
    const done = await call("update_ticket", { id: sub.id, status: "Done", comment: "checked" });
    assert.equal(done.history, undefined);
    assert.ok(done.resolved);
  } finally {
    await client.close();
  }
});
