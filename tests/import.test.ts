import { folder, TEMP, write } from "./helpers.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const store = await import("../core/store.ts");
const { classify, importMarkdown, parse } = await import("../core/import.ts");

test("parse reads checkboxes, headings and continuation lines", () => {
  const items = parse("# Doc\n## Login\n- [ ] Add form\n  with details\n  - [x] Nested\n```\n- [ ] not me\n```\ntext\n", "todo.md");
  assert.deepEqual(items.map((i) => [i.feature, i.done, i.indent]), [["Login", false, 0], ["Login", true, 2]]);
  assert.equal(items[0].text, "Add form\nwith details");
  assert.equal(parse("- [ ] x", "docs/payment_flow.tasks.md")[0].feature, "payment flow");
});

test("classify guesses a type", () => {
  assert.equal(classify("Fix crash", []), "Bug");
  assert.equal(classify("Investigate caching", []), "Spike");
  assert.equal(classify("Home screen", ["ui"]), "Story");
  assert.equal(classify("Write docs", ["ui", "docs"]), "Task");
});

test("import makes epics, tickets and sub-tasks once", () => {
  const dir = folder("import", {
    "todo.md": "## Auth\n- [x] Sign in screen. Extra words about it that follow the sentence\n  - [ ] Password reset\n    - [ ] Deeper\n## Ship\n- [x] Release\n- [ ] " + "long ".repeat(40),
    "node_modules/pkg/todo.md": "- [ ] ignore me",
    "nested/.ticketbooth/config.json": "{}",
    "nested/todo.md": "- [ ] belongs to the nested project",
  });
  fs.writeFileSync(path.join(TEMP, "outside.md"), "- [ ] from outside");
  fs.symlinkSync(path.join(TEMP, "outside.md"), path.join(dir, "link.md"));
  store.init(dir, { key: "IMP" });
  assert.deepEqual(importMarkdown(dir), { tickets: 5, features: 2 });
  const all = store.readTickets(dir);
  assert.equal(all.filter((t) => t.type === "Epic").length, 2);
  assert.equal(all.filter((t) => t.type === "Sub-task").length, 2);
  assert.ok(all.every((t) => t.title.length <= 120));
  assert.equal(all.find((t) => t.title === "Sign in screen.")?.status, "Done");
  assert.deepEqual(importMarkdown(dir), { tickets: 0, features: 0 });
  write(dir, { "more.md": "## Auth\n- [ ] Another" });
  assert.equal(importMarkdown(dir).tickets, 1);
});
