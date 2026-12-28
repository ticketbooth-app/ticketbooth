import { folder, write } from "./helpers.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const store = await import("../core/store.ts");
const db = await import("../core/db.ts");
const dir = folder("db");
store.init(dir, { key: "DB" });
store.init(folder("other"), { key: "OT" });
const a = store.createTicket("DB", { title: "Alpha screen", tags: ["ui"], feature: "Home", severity: "Major", assignee: "kim" });
const b = store.createTicket("DB", { title: "Beta" });
store.createTicket("OT", { title: "Alpha elsewhere" });
store.createSprint("DB");
store.updateTicket(b.id, { sprint: 1 });

test("search filters combine", () => {
  const ids = (f: Parameters<typeof db.search>[0]) => db.search(f).map((r) => r.id);
  assert.deepEqual(ids({ project: "db", tag: "ui", feature: "Home", severity: "Major", assignee: "kim", type: "Task", status: "To Do", text: "alpha", open: true }), [a.id]);
  assert.deepEqual(ids({ sprint: 1 }), [b.id]);
  assert.equal(ids({ limit: -5 }).length, 1);
  assert.equal(ids({ limit: Number("abc") }).length, 3);
});

test("links, blockers and candidates", () => {
  store.linkTickets(a.id, "is blocked by", b.id);
  assert.deepEqual(db.linksOf(b.id).map((l) => [l.type, l.id]), [["blocks", a.id]]);
  assert.deepEqual(db.openBlockers("DB"), { [a.id]: [b.id] });
  store.updateTicket(b.id, { status: "Done" });
  assert.deepEqual(db.openBlockers("DB"), {});
  assert.equal(db.linkCandidates(a.id, "alpha")[0].id, "OT-1");
  assert.equal(db.linkCandidates(b.id, "alpha")[0].id, a.id, "the same project comes first");
});

test("typed SQL is read-only and cannot run for ever", () => {
  assert.match((db.query("delete from tickets") as { error: string }).error, /Only SELECT/);
  assert.match((db.query("select * from nowhere") as { error: string }).error, /no such table/);
  assert.match((db.query("with x as (select 1) delete from tickets") as { error: string }).error, /readonly|read-only/i);
  const many = db.query("with recursive r(x) as (select 1 union all select x + 1 from r) select x from r");
  assert.ok("cut" in many && many.cut && many.rows.length === 500);
  const forever = db.query("with recursive r(x) as (select 1 union all select x + 1 from r) select count(*) from r", 500);
  assert.match((forever as { error: string }).error, /stopped/);
});

test("the cache follows the files", () => {
  const count = () => db.rows<{ n: number }>("select count(*) n from tickets where project = 'DB'")[0].n;
  const before = count();
  const config = store.readConfig(dir);
  config.statuses.find((s) => s.name === "To Do")!.category = "in_progress";
  store.writeConfig(dir, config);
  assert.equal(db.rows<{ category: string }>("select category from tickets where id = ?", a.id)[0].category, "in_progress");
  const bad = path.join(dir, ".ticketbooth/tickets/general/DB-50.yaml");
  write(dir, { ".ticketbooth/tickets/general/DB-50.yaml": "id: DB-50\ntitle: t\nstatus: To Do\npriority: { a: 1 }\n" });
  assert.equal(count(), before, "a file the database cannot hold is left out whole");
  fs.rmSync(bad);
  store.deleteTicket(a.id);
  assert.equal(count(), before - 1);
});
