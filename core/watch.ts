/* Notices ticket changes, whoever made them: the board, the CLI, an agent, an editor or a git pull. */
import fs from "node:fs";
import path from "node:path";
import { DIR, HOME, projects, readTicketFile, ticketFiles, type Project, type Ticket } from "./store.ts";

export type Change = {
  project: string; id: string; title: string; kind: "created" | "changed" | "removed";
  by: string; // the author recorded in the file, or "file" for an edit made by hand
  fields: { field: string; from?: string; to?: string }[];
  comments: { author: string; body: string }[];
};

/** Kept in step automatically, or only about ordering. */
const QUIET = new Set(["updated", "history", "comments", "rank", "source", "created"]);
const show = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === "object" ? `${x.type} ${x.id}` : x)).join(", ") : String(v ?? ""));
const stampOf = (file: string) => {
  const s = fs.statSync(file, { throwIfNoEntry: false });
  return s ? `${s.mtimeMs}:${s.size}` : "";
};

function diff(project: string, before: Ticket | undefined, after: Ticket): Change | null {
  const base = { project, id: after.id, title: after.title };
  if (!before) return { ...base, kind: "created", by: after.reporter ?? "file", fields: [], comments: [] };
  const names = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof Ticket>;
  const fields = [...names].filter((k) => !QUIET.has(k) && show(before[k]) !== show(after[k]))
    .map((k) => (k === "description" ? { field: k } : { field: k, from: show(before[k]), to: show(after[k]) }));
  const comments = (after.comments ?? []).slice(before.comments?.length ?? 0).map((c) => ({ author: c.author, body: c.body }));
  if (!fields.length && !comments.length) return null;
  const history = (after.history ?? []).slice(before.history?.length ?? 0);
  return { ...base, kind: "changed", by: history.at(-1)?.author ?? comments.at(-1)?.author ?? "file", fields, comments };
}

/**
 * Each `poll` says what changed since the one before; the first only takes note of how things are.
 * `dirty` is also true for changes with nothing to report, such as a new sprint or a reorder.
 */
export function createFeed(only?: string) {
  type Seen = { stamp: string; ticket: Ticket };
  const files = new Map<string, Seen & { project: string }>();
  const known = new Set<string>(); // projects already noted, so a newly watched one is not all "created"
  let other = "";
  let started = false;

  return {
    poll(): { changes: Change[]; dirty: boolean } {
      const all: Project[] = projects().filter((p) => !only || p.config.project.key === only);
      const changes: Change[] = [];
      let dirty = false;
      const present = new Set<string>();
      const before = new Map([...files.values()].map((f) => [f.ticket.id, f]));
      const extra = all.map((p) => `${p.path}:${stampOf(path.join(p.path, DIR, "config.json"))}:${stampOf(path.join(p.path, DIR, "sprints.yaml"))}`).join("|");
      if (extra !== other) dirty = true;
      other = extra;

      for (const p of all) {
        const key = p.config.project.key;
        for (const file of ticketFiles(p.path)) {
          const stamp = stampOf(file);
          if (!stamp) continue;
          let seen = files.get(file);
          if (!seen || seen.stamp !== stamp) {
            let ticket: Ticket;
            try {
              ticket = readTicketFile(file);
            } catch {
              if (seen) present.add(seen.ticket.id); // half written; look again next time
              continue;
            }
            dirty = true;
            const old = before.get(ticket.id);
            if (started && known.has(key)) {
              const change = diff(key, old?.ticket, ticket);
              if (change) changes.push(change);
            }
            seen = { stamp, ticket, project: key };
            files.set(file, seen);
          }
          present.add(seen.ticket.id);
        }
        known.add(key);
      }
      const live = new Set(all.map((p) => p.config.project.key));
      for (const [file, f] of files) {
        if (fs.existsSync(file)) continue;
        files.delete(file);
        dirty = true;
        // A ticket that moved to another folder is still there.
        if (live.has(f.project) && !present.has(f.ticket.id)) changes.push({ project: f.project, id: f.ticket.id, title: f.ticket.title, kind: "removed", by: "file", fields: [], comments: [] });
      }
      const result = { changes: started ? changes : [], dirty: started && dirty };
      started = true;
      return result;
    },
  };
}

/** Calls `changed` soon after anything under a watched project moves. Returns a function that stops. */
export function watchFiles(changed: () => void, everyMs = 3000) {
  const watchers = new Map<string, fs.FSWatcher>();
  let soon: NodeJS.Timeout | undefined;
  const fire = () => {
    clearTimeout(soon);
    soon = setTimeout(() => { arm(); changed(); }, 150);
    soon.unref();
  };
  function watch(dir: string, recursive: boolean, wanted: (name: string) => boolean) {
    if (watchers.has(dir) || !fs.existsSync(dir)) return;
    try {
      const w = fs.watch(dir, { recursive, persistent: false }, (_, name) => wanted(String(name)) && fire());
      w.on("error", () => { w.close(); watchers.delete(dir); });
      watchers.set(dir, w);
    } catch {} // the timer below still notices
  }
  function arm() {
    // Home also holds the database, which changes on every read.
    watch(HOME, false, (name) => name === "projects.yaml");
    for (const p of projects()) watch(path.join(p.path, DIR), true, (name) => !name.endsWith(".tmp"));
  }
  arm();
  // File watching can miss events, so look again now and then.
  const timer = setInterval(() => { arm(); changed(); }, everyMs);
  timer.unref();
  return () => {
    clearInterval(timer);
    clearTimeout(soon);
    for (const w of watchers.values()) w.close();
  };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s).replace(/\s+/g, " ");

/** One line per change, for a person or an agent. */
export function describe(c: Change) {
  const who = c.by === "file" ? "a file edit" : c.by;
  if (c.kind !== "changed") return `${c.id} ${c.kind} by ${who}: ${clip(c.title, 80)}`;
  const parts = c.fields.map((f) => (f.to === undefined ? `${f.field} edited` : `${f.field} ${f.from || "none"} → ${f.to || "none"}`));
  for (const note of c.comments) parts.push(`comment from ${note.author}: "${clip(note.body, 300)}"`);
  return `${c.id} changed by ${who}: ${parts.join("; ")} (${clip(c.title, 80)})`;
}
