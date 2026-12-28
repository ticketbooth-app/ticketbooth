import { HOME, write } from "./helpers.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

const { readSettings, DEFAULTS } = await import("../core/settings.ts");
const read = (text: string) => {
  write(HOME, { "config.yaml": text });
  const warnings: string[] = [];
  return { ...readSettings((m) => warnings.push(m)), warnings };
};

test("no file means the defaults", () => assert.deepEqual(readSettings(), DEFAULTS));

test("branding and port are read, with paths from the home folder", () => {
  write(HOME, { "brand/l.svg": "<svg/>", "brand/i.png": "x" });
  const s = read("port: 5000\nbranding:\n  name: Acme\n  logo: brand/l.svg\n  icon: brand/i.png\n  url: https://acme.test\n  footer: Made by\n");
  assert.equal(s.port, 5000);
  assert.deepEqual([s.branding.name, s.branding.logo, s.branding.icon, s.branding.url, s.branding.footer],
    ["Acme", path.join(HOME, "brand/l.svg"), path.join(HOME, "brand/i.png"), "https://acme.test", "Made by"]);
  assert.deepEqual(s.warnings, []);
});

test("bad values are dropped with a warning", () => {
  write(HOME, { "secret.txt": "x" });
  const s = read("port: 99999\nbranding:\n  logo: secret.txt\n  logoDark: missing.svg\n  url: javascript:alert(1)\n");
  assert.equal(s.port, 4321);
  assert.equal(s.branding.name, "Ticketbooth");
  assert.equal(s.branding.logo ?? s.branding.logoDark ?? s.branding.url, undefined);
  assert.equal(s.warnings.length, 4);
  assert.match(read("branding: [").warnings[0], /not valid YAML/);
  assert.deepEqual(read("").branding.name, "Ticketbooth");
});
