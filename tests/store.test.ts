import { cli, folder, HOME, TEMP, write } from "./helpers.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import YAML from "yaml";

const store = await import("../core/store.ts");
const app = folder("app");
store.init(app, { key: "app", name: "App" });
const make = (title: string, extra = {}) => store.createTicket("APP", { title, ...extra });
const config = () => store.readConfig(app);

test("init and register", () => {
  assert.equal(config().project.key, "APP");
  assert.equal(store.init(app).project.name, "App", "running init again keeps the config");
  assert.equal(store.registryPaths().filter((p) => p === app).length, 1);
  assert.equal(store.init(folder("my cool app")).project.key, "MYCO");
  assert.equal(store.init(folder("my-cool-app")).project.key, "MYCO2");
  assert.equal(store.init(folder("123")).project.key, "PROJ");
  assert.throws(() => store.init(folder("taken"), { key: "APP" }), /already taken/);
  assert.throws(() => store.init(path.join(TEMP, "nowhere")), /No folder/);
  assert.throws(() => store.init(folder("bad"), { key: "../../X" }), /project\.key/);
  assert.throws(() => store.register(folder("empty")), /ticketbooth init/);
});

test("a second project cannot take a key, and a broken one is skipped", () => {
  const twin = folder("twin", { ".ticketbooth/config.json": JSON.stringify(config()) });
  assert.throws(() => store.register(twin), /already used/);
  const broken = folder("broken");
  store.init(broken);
  fs.writeFileSync(path.join(broken, ".ticketbooth/config.json"), "{ nope");
  assert.ok(store.projects().every((p) => p.path !== broken));
  // Added to the registry by hand, the duplicate is ignored rather than mixed in.
  fs.appendFileSync(path.join(HOME, "projects.yaml"), `  - path: ${twin}\n`);
  assert.equal(store.projects().filter((p) => p.config.project.key === "APP").length, 1);
  store.unregister(twin);
  store.unregister(broken);
  assert.throws(() => store.project("NOPE"), /Unknown project/);
});

test("currentKey only answers for the watched folder", () => {
  assert.equal(store.currentKey(path.join(app, ".ticketbooth")), "APP");
  assert.equal(store.currentKey(TEMP), undefined);
  const clone = folder("clone", { ".ticketbooth/config.json": JSON.stringify(config()) });
  assert.throws(() => store.currentKey(clone), /not being watched/);
});

test("hierarchy", () => {
  const epic = make("Epic one", { type: "Epic" });
  const story = make("Story", { type: "Story", epic: epic.id });
  const sub = make("Sub", { type: "Sub-task", parent: story.id });
  assert.equal(sub.epic, epic.id);
  assert.throws(() => make("x", { type: "Sub-task" }), /needs a parent/);
  assert.throws(() => make("x", { type: "Epic", epic: epic.id }), /top level/);
  assert.throws(() => make("x", { parent: story.id }), /belongs to an epic/);
  assert.throws(() => make("x", { epic: story.id }), /not an epic/);
  assert.throws(() => make("x", { type: "Sub-task", parent: epic.id }), /parent of a Sub-task/);
  assert.throws(() => store.updateTicket(story.id, { type: "Epic", epic: null }), /child tickets/);
  assert.throws(() => store.updateTicket(story.id, { epic: story.id }), /cannot contain itself/);
  assert.throws(() => store.deleteTicket(story.id), /child ticket/);

  // Moving the story moves its sub-task, and both epics are recalculated.
  const other = make("Epic two", { type: "Epic" });
  store.updateTicket(story.id, { epic: other.id });
  assert.equal(store.getTicket(sub.id).epic, other.id);
  store.updateTicket(sub.id, { status: "Done" });
  assert.equal(store.getTicket(other.id).status, "In Progress");
  store.updateTicket(story.id, { status: "Done" });
  assert.equal(store.getTicket(other.id).status, "Done");
});

test("workflow rules", () => {
  const t = make("Flow", { tags: ["a"] });
  assert.throws(() => store.updateTicket(t.id, { status: "Blocked" }), /does not allow/);
  store.updateTicket(t.id, { status: "In Progress", comment: "going", author: "ai" });
  const done = store.updateTicket(t.id, { status: "Done" });
  assert.equal(done.resolution, "Done");
  assert.ok(done.resolved);
  assert.deepEqual(done.history!.map((h) => h.field), ["status", "status"]);
  assert.equal(done.comments![0].author, "ai");
  assert.equal(store.updateTicket(t.id, { status: "To Do" }).resolution, undefined);

  const parent = make("Parent");
  make("Child", { type: "Sub-task", parent: parent.id });
  assert.throws(() => store.updateTicket(parent.id, { status: "Done" }), /child ticket/);

  const c = config();
  c.workflows.software.transitions = [{ name: "Ship", from: "*", to: "Done", requires: ["comment", "assignee"], assign: "qa" }];
  store.writeConfig(app, c);
  assert.throws(() => store.updateTicket(t.id, { status: "Done", assignee: "me" }), /needs a comment/);
  assert.throws(() => store.updateTicket(t.id, { status: "Done", comment: "ok" }), /needs assignee/);
  assert.equal(store.updateTicket(t.id, { status: "Done", comment: "ok", assignee: "me" }).assignee, "qa");
  c.workflows.software = store.readConfig(folder("fresh-config", { ".ticketbooth/config.json": "{\"project\":{\"key\":\"F\",\"name\":\"F\"}}" })).workflows.software;
  store.writeConfig(app, c);
});

test("bad values are refused", () => {
  const t = make("Values");
  const bad: [object, RegExp][] = [
    [{ title: "" }, /title cannot be empty/], [{ title: "  " }, /Title/], [{ type: "Chore" }, /Unknown type/],
    [{ priority: "Urgent" }, /Unknown priority/], [{ storyPoints: -1 }, /Story points/], [{ dueDate: "soon" }, /YYYY-MM-DD/],
    [{ links: "x" }, /ticketbooth link/], [{ links: [{ type: "eats", id: "APP-1" }] }, /link type/], [{ tags: "a" }, /list of words/],
    [{ rank: "first" }, /must be a number/], [{ sprint: 99 }, /No sprint/], [{ nope: 1 }, /Unknown field/],
  ];
  for (const [patch, reason] of bad) assert.throws(() => store.updateTicket(t.id, patch as never), reason);
  assert.throws(() => store.getTicket("APP-9999"), /No ticket/);
  const cleared = store.updateTicket(t.id, { description: "d" });
  assert.equal(store.updateTicket(cleared.id, { description: "" }).description, undefined);
});

test("links are stored once and seen from both sides", () => {
  const a = make("A");
  const b = make("B");
  store.linkTickets(a.id, "depends on", b.id);
  assert.throws(() => store.linkTickets(b.id, "is depended on by", a.id), /already/);
  assert.throws(() => store.linkTickets(a.id, "blocks", a.id), /itself/);
  store.unlinkTickets(b.id, "is depended on by", a.id);
  assert.deepEqual(store.getTicket(a.id).links, []);
  store.linkTickets(a.id, "blocks", b.id);
  store.unlinkTickets(a.id, "blocks", b.id);
  assert.throws(() => store.unlinkTickets(a.id, "blocks", b.id), /has no/);
  store.linkTickets(a.id, "relates to", b.id);
  store.deleteTicket(b.id);
  assert.deepEqual(store.getTicket(a.id).links, [], "deleting a ticket removes links to it");
});

test("clone and delete never reuse an id", () => {
  const original = make("Original", { description: "d", tags: ["x"] });
  const copy = store.cloneTicket(original.id);
  assert.equal(copy.title, "CLONE - Original");
  assert.deepEqual(store.getTicket(copy.id).links, [{ type: "clones", id: original.id }]);
  store.deleteTicket(copy.id);
  assert.notEqual(make("Next").id, copy.id);
});

test("sprints", () => {
  const one = store.createSprint("APP", { name: "One" });
  const two = store.createSprint("APP");
  assert.equal(two.name, "Sprint 2");
  store.editSprint("APP", one.id, { goal: "ship" });
  const t = make("In sprint", { sprint: one.id });
  assert.throws(() => store.completeSprint("APP", one.id), /not active/);
  store.startSprint("APP", one.id);
  assert.throws(() => store.startSprint("APP", one.id), /already active/);
  assert.throws(() => store.startSprint("APP", two.id), /Complete One first/);
  assert.throws(() => store.completeSprint("APP", one.id, one.id), /different sprint/);
  assert.deepEqual(store.completeSprint("APP", one.id, two.id), { moved: 1 });
  assert.equal(store.getTicket(t.id).sprint, two.id);
  assert.equal(store.rankTicket(t.id, 1, 2, null).rank, 1.5);
  assert.equal(store.rankTicket(t.id, 4, null, null).rank, 5);
  assert.equal(store.rankTicket(t.id, null, 4, null).rank, 3);
  assert.equal(store.rankTicket(t.id, null, null, null).rank, 0);

  const file = path.join(app, ".ticketbooth/sprints.yaml");
  const good = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, "sprints: nope");
  assert.deepEqual(store.readSprints(app), []);
  assert.throws(() => store.createSprint("APP"), /id and a name/);
  assert.equal(fs.readFileSync(file, "utf8"), "sprints: nope", "a broken file is not overwritten");
  fs.writeFileSync(file, good);
});

test("saving a workflow cannot strand tickets", () => {
  const c = config();
  assert.throws(() => store.saveConfigText("APP", JSON.stringify({ ...c, project: { ...c.project, key: "ZZ" } })), /cannot change/);
  assert.throws(() => store.saveConfigText("APP", JSON.stringify({ ...c, priorities: ["Highest"] })), /still has priority/);
  store.saveConfigText("APP", JSON.stringify(c));
});

test("hostile and broken files", () => {
  const dir = folder("hostile");
  store.init(dir, { key: "HOS" });
  const outside = folder("outside", { "HOS-7.yaml": YAML.stringify({ id: "HOS-7", title: "secret", status: "To Do" }) });
  fs.symlinkSync(outside, path.join(dir, ".ticketbooth/tickets/linked"), "dir");
  assert.equal(store.ticketFiles(dir).length, 0, "symlinks are not followed");
  fs.symlinkSync(outside, path.join(dir, ".ticketbooth/tickets/general"), "dir");
  assert.throws(() => store.createTicket("HOS", { title: "x" }), /symlink/);
  write(dir, {
    ".ticketbooth/tickets/a/HOS-1.yaml": "id: HOS-2\ntitle: wrong name\nstatus: To Do\n",
    ".ticketbooth/tickets/a/HOS-3.yaml": "id: HOS-3\n",
    ".ticketbooth/tickets/a/HOS-4.yaml": "id: HOS-4\ntitle: By hand\nstatus: To Do\nlinks: [{ type: blocks, id: '<script>' }]\n",
  });
  assert.deepEqual(store.readTickets(dir).map((t) => t.id), ["HOS-4"]);
  const t = store.readTickets(dir)[0];
  assert.deepEqual([t.type, t.tags, t.links], ["Task", [], []]);
  assert.ok(t.created);
});

test("tickets created at the same moment get different ids", async () => {
  const run = promisify(execFile);
  const made = await Promise.all(Array.from({ length: 8 }, (_, i) =>
    run(process.execPath, [path.join(import.meta.dirname, "../bin/ticketbooth.ts"), "create", `parallel ${i}`, "--feature", `f${i}`, "--project", "APP"]).then((r) => r.stdout.trim())));
  assert.equal(new Set(made).size, 8);
});

test("a lock left by a dead process is cleared", () => {
  const t = make("Locked");
  store.withLock(app, () => {});
  const locks = path.join(HOME, "locks");
  const name = store.withLock(app, () => fs.readdirSync(locks)[0]);
  fs.mkdirSync(path.join(locks, name));
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(locks, name), old, old);
  assert.equal(store.updateTicket(t.id, { priority: "High" }).priority, "High");
  assert.equal(cli(["show", t.id]).code, 0);
});

test("the instance id changes with the folders named", () => {
  const all = store.instanceId();
  store.setScope([app]);
  assert.notEqual(store.instanceId(), all);
  assert.deepEqual(store.scope(), [app]);
  delete process.env.TICKETBOOTH_PROJECTS;
  assert.equal(store.instanceId(), all);
});
