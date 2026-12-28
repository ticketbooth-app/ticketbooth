import assert from "node:assert/strict";
import { test } from "node:test";
import { categoryOf, defaultConfig, firstIn, inverseLink, level, transitionsFrom, upgradeConfig, validateConfig, type Config } from "../core/config.ts";

const base = () => defaultConfig({ key: "AB", name: "Ab" });

test("the default config is valid, and undefined options keep the defaults", () => {
  validateConfig(base());
  const c = defaultConfig({ key: "AB", name: "Ab", type: undefined });
  assert.equal(c.project.type, "App");
});

test("every relationship has an inverse that leads back", () => {
  for (const type of base().linkTypes) assert.equal(inverseLink(inverseLink(type)), type);
  assert.equal(inverseLink("depends on"), "is depended on by");
  assert.equal(inverseLink("mentors"), "mentors");
});

test("broken configs are refused with a reason", () => {
  const cases: [(c: Config) => void, RegExp][] = [
    [(c) => (c.project.key = "../X"), /project\.key/],
    [(c) => (c.project.key = "lower"), /project\.key/],
    [(c) => (c.project.name = ""), /required/],
    [(c) => (c.priorities = []), /priorities/],
    [(c) => c.statuses.push({ name: "Done", category: "done" }), /unique/],
    [(c) => (c.statuses[0].category = "later" as never), /category/],
    [(c) => (c.workflows.software.initial = "Nowhere"), /unknown status/],
    [(c) => (c.workflows.software.transitions[0].name = ""), /no name/],
    [(c) => (c.workflows.software.transitions[0].from = ["Nowhere"]), /unknown status/],
    [(c) => (c.workflows.software.transitions[0].resolution = "Magic"), /unknown resolution/],
    [(c) => delete (c.workflowScheme as Record<string, string>)["*"], /"\*"/],
    [(c) => (c.workflowScheme.Bug = "missing"), /unknown workflow/],
    [(c) => (c.hierarchy = [["Epic"]]), /three levels/],
    [(c) => c.ticketTypes.push("Chore"), /exactly one/],
    [(c) => (c.board.columns[0].statuses = ["Nowhere"]), /unknown status/],
  ];
  for (const [breakIt, reason] of cases) {
    const c = base();
    breakIt(c);
    assert.throws(() => validateConfig(c), reason);
  }
});

test("a version 1 config is upgraded", () => {
  const c = upgradeConfig({ project: { key: "AB", name: "Ab" }, workflow: { initial: "To Do", transitions: { "To Do": ["Done"] }, autoEpic: false }, linkTypes: ["blocks", "is blocked by", "relates to", "duplicates"] });
  assert.equal(c.version, 2);
  assert.equal(c.autoEpic, false);
  assert.deepEqual(c.workflows.software.transitions, [{ name: "Done", from: ["To Do"], to: "Done" }]);
  assert.ok(c.linkTypes.includes("depends on"));
  assert.ok(!("workflow" in c));
});

test("lookups", () => {
  const c = base();
  assert.equal(level(c, "Epic"), 0);
  assert.equal(level(c, "Sub-task"), 2);
  assert.equal(categoryOf(c, "In Review"), "in_progress");
  assert.equal(categoryOf(c, "Unknown"), "todo");
  assert.equal(firstIn(c, "done", "Won't Do"), "Won't Do");
  assert.equal(firstIn(c, "done", "Shipped"), "Done");
  assert.ok(transitionsFrom(c, "Task", "In Progress").some((t) => t.to === "Blocked"));
});
