import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { firstIn } from "./config.ts";
import { creator, DIR, readConfig, readTickets, withLock } from "./store.ts";

const SKIP = new Set([
  "node_modules", "build", "Build", "Builds", "dist", "out", "vendor", "Pods", "Library", "Temp",
  "Logs", "Packages", "coverage", "reference", "DerivedData", "test-results", "_archive", "archive",
]);
// File names that say nothing about the feature, so the heading has to.
const GENERIC = /^(todo|tasks?|plan|pending|readme|claude|agents|checklist|notes|implementation|launch|release|spec|prd|phase[-_ ]?\d*)$/i;

const TAGS: [tag: string, pattern: RegExp][] = [
  ["ui", /\b(ui|screen|layout|widget|button|theme|animation|design|icon|dark mode)\b/i],
  ["backend", /\b(backend|server|api|database|schema|supabase|amplify|firebase|lambda|sync|migration)\b/i],
  ["auth", /\b(auth|sign[- ]?in|sign[- ]?up|log[- ]?in|oauth|password)\b/i],
  ["testing", /\b(tests?|testing|coverage|qa|verify|golden)\b/i],
  ["release", /\b(release|launch|app store|play store|testflight|store listing|submit|signing|fastlane)\b/i],
  ["payments", /\b(paywall|purchases?|subscription|iap|revenuecat|pricing|storekit|billing)\b/i],
  ["analytics", /\b(analytics|posthog|crashlytics|sentry|tracking|metrics)\b/i],
  ["accessibility", /\b(accessibility|a11y|voiceover|talkback|dynamic type|contrast)\b/i],
  ["security", /\b(security|encrypt\w*|privacy|keychain|secrets?|gdpr)\b/i],
  ["docs", /\b(docs?|documentation|readme|privacy policy|terms)\b/i],
  ["marketing", /\b(marketing|aso|social|video|screenshots?|landing)\b/i],
  ["ai", /\b(ai|llm|prompt|model|bedrock|claude)\b/i],
  ["performance", /\b(performance|latency|memory|fps|startup time)\b/i],
  ["ios", /\b(ios|iphone|ipad|xcode|swift)\b/i],
  ["android", /\b(android|gradle|kotlin|play console)\b/i],
];

const clean = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
const pretty = (s: string) => clean(s).replace(/^[\d.\s)-]+/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

export type Item = { done: boolean; indent: number; text: string; feature: string; file: string; line: number; hash: string };

export function parse(markdown: string, file: string): Item[] {
  const stem = path.basename(file, path.extname(file)).replace(/\.tasks$/i, "");
  const fromName = GENERIC.test(stem) ? "" : pretty(stem);
  const headings: string[] = [];
  const items: Item[] = [];
  const seen = new Map<string, number>();
  let fenced = false;
  let last: Item | undefined;
  markdown.split(/\r?\n/).forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; return; }
    if (fenced) return;
    const h = line.match(/^(#{1,6})\s+(.*)/);
    if (h) { headings.length = h[1].length - 1; headings[h[1].length - 1] = h[2]; last = undefined; return; }
    const t = line.match(/^(\s*)[-*] \[([ xX])\]\s+(.*)/);
    if (t) {
      // The level-2 heading is usually the feature; level 1 is the document title.
      const heading = headings[1] ?? headings.filter(Boolean).at(-1) ?? "";
      const feature = (fromName || pretty(heading) || "General").slice(0, 60).trim();
      const base = `${file}\n${headings.filter(Boolean).join("/")}\n${t[3]}`;
      const nth = seen.get(base) ?? 0;
      seen.set(base, nth + 1);
      const hash = crypto.createHash("sha1").update(`${base}\n${nth}`).digest("hex").slice(0, 12);
      last = { done: t[2] !== " ", indent: t[1].length, text: t[3], feature, file, line: i + 1, hash };
      items.push(last);
      return;
    }
    // Indented lines under a checkbox belong to it.
    if (last && /^\s+\S/.test(line) && line.search(/\S/) > last.indent) last.text += `\n${line.trim()}`;
    else if (line.trim()) last = undefined;
  });
  return items;
}

function title(text: string) {
  const first = clean(text.split("\n")[0]);
  const sentence = first.match(/^.{12,110}?[.!?](?=\s|$)/)?.[0] ?? first;
  return sentence.length <= 120 ? sentence : `${sentence.slice(0, 117).replace(/\s+\S*$/, "")}...`;
}

const haystackTags = (text: string) => TAGS.filter(([, p]) => p.test(text)).map(([t]) => t);

/** A guess from the wording; change the type on the ticket when it is wrong. */
export function classify(title: string, tags: string[]) {
  if (/^(fix|bug)\b|\b(crash(es|ed)?|regression|broken)\b/i.test(title)) return "Bug";
  if (/^(spike|research|investigate|explore|evaluate|compare|decide|choose)\b/i.test(title)) return "Spike";
  if (tags.includes("ui") && !tags.includes("testing") && !tags.includes("docs")) return "Story";
  return "Task";
}

function markdownFiles(dir: string, depth = 0): string[] {
  if (depth > 6) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith(".")) return [];
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return SKIP.has(e.name) || fs.existsSync(path.join(full, DIR)) ? [] : markdownFiles(full, depth + 1);
    // isFile() leaves out symlinks, which could point anywhere.
    return e.isFile() && /\.md$/i.test(e.name) ? [full] : [];
  });
}

/** Turns markdown checkboxes into tickets. Safe to run again: imported lines are skipped. */
export function importMarkdown(dir: string, from = dir) {
  return withLock(dir, () => importFrom(dir, from));
}
function importFrom(dir: string, from: string) {
  const config = readConfig(dir);
  const existing = readTickets(dir);
  const imported = new Set(existing.map((t) => t.source?.hash));
  const epics = new Map(existing.filter((t) => t.type === "Epic").map((t) => [t.feature.toLowerCase(), t.id]));
  const items = markdownFiles(path.resolve(from))
    .sort()
    .flatMap((f) => parse(fs.readFileSync(f, "utf8"), path.relative(from, f).split(path.sep).join("/")))
    .filter((i) => !imported.has(i.hash));

  const features = new Map<string, Item[]>();
  for (const i of items) {
    const key = i.feature.toLowerCase();
    features.set(key, [...(features.get(key) ?? []), i]);
  }

  const create = creator(dir);
  for (const [key, list] of features) {
    const feature = list[0].feature;
    let epic = epics.get(key);
    if (!epic) {
      const status = list.every((i) => i.done) ? firstIn(config, "done", "Done") : list.some((i) => i.done) ? firstIn(config, "in_progress", "In Progress") : undefined;
      epic = create({ type: "Epic", title: feature, feature, status }).id;
    }
    const parents: { indent: number; id: string }[] = [];
    for (const item of list) {
      while (parents.length && parents.at(-1)!.indent >= item.indent) parents.pop();
      const parent = parents.at(-1)?.id;
      const headline = title(item.text);
      const body = clean(item.text);
      const haystack = `${feature} ${item.file} ${body}`;
      const ticket = create({
        type: parent ? "Sub-task" : classify(headline, haystackTags(haystack)),
        title: headline,
        status: item.done ? firstIn(config, "done", "Done") : undefined,
        feature,
        epic,
        parent,
        tags: haystackTags(haystack),
        description: body === headline ? undefined : body,
        source: { file: item.file, line: item.line, hash: item.hash },
      });
      // Sub-tasks cannot nest, so deeper lines share the same parent.
      if (!parent) parents.push({ indent: item.indent, id: ticket.id });
    }
  }
  return { tickets: items.length, features: features.size };
}
