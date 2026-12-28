import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { categoryOf, defaultConfig, firstIn, inverseLink, level, transitionsFrom, upgradeConfig, validateConfig, workflowFor, type Config } from "./config.ts";

export const DIR = ".ticketbooth";
export const HOME = process.env.TICKETBOOTH_HOME ?? path.join(os.homedir(), DIR);
const REGISTRY = path.join(HOME, "projects.yaml");

export type Comment = { at: string; author: string; body: string };
export type Link = { type: string; id: string };
export type Sprint = { id: number; name: string; goal?: string; start?: string; end?: string; state: "future" | "active" | "closed"; completed?: string };
export type Change = { at: string; author: string; field: string; from?: string; to?: string };
export type Ticket = {
  id: string; type: string; title: string; status: string; priority: string; severity: string;
  reporter?: string; components?: string[]; fixVersions?: string[]; sprint?: number; storyPoints?: number;
  estimate?: string; startDate?: string; dueDate?: string; environment?: string;
  resolution?: string; resolved?: string; links?: Link[]; rank?: number;
  feature: string; epic?: string; parent?: string; assignee?: string;
  tags: string[]; description?: string;
  source?: { file: string; line: number; hash: string };
  created: string; updated: string; comments?: Comment[]; history?: Change[];
};
export type NewTicket = Partial<Omit<Ticket, "id" | "created" | "updated" | "comments">> & { title: string };
export type Project = { path: string; config: Config };

export const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "") || "general";

export function writeAtomic(file: string, text: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // A random name, created exclusively, so a planted symlink is never written through.
  const tmp = `${file}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, text, { flag: "wx" });
  fs.renameSync(tmp, file);
}
const toYaml = (v: unknown) => YAML.stringify(v, { lineWidth: 0 });

const warned = new Set<string>();
function warnOnce(message: string) {
  if (!warned.has(message)) console.error(message);
  warned.add(message);
}

/* One writer per project at a time: the web app, the CLI and AI agents all change the same files. */
const held = new Map<string, number>(); // project folder -> session number of the lock this process holds
let session = 0;
const STALE_MS = 30_000;
const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function withLock<T>(dir: string, change: () => T): T {
  const full = path.resolve(dir);
  if (held.has(full)) return change();
  const lock = path.join(HOME, "locks", crypto.createHash("sha1").update(full).digest("hex"));
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  for (const deadline = Date.now() + STALE_MS * 2; ; nap(15)) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      // A process that died holding the lock must not block everyone for ever.
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > STALE_MS) fs.rmSync(lock, { recursive: true, force: true });
      else if (Date.now() > deadline) throw new Error(`Another process is still writing to ${full}`);
    }
  }
  held.set(full, ++session);
  try {
    return change();
  } finally {
    held.delete(full);
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

/* Registry: ~/.ticketbooth/projects.yaml */
function watchedPaths(): string[] {
  if (!fs.existsSync(REGISTRY)) return [];
  const data = YAML.parse(fs.readFileSync(REGISTRY, "utf8")) ?? {};
  return (data.projects ?? []).map((p: { path: string }) => path.resolve(p.path.replace(/^~(?=\/|$)/, os.homedir())));
}

/** Project folders named on the command line. They replace the watched list for this run only. */
const SCOPE = "TICKETBOOTH_PROJECTS";
export const scope = (): string[] => (process.env[SCOPE] ?? "").split(path.delimiter).filter(Boolean);

export function setScope(dirs: string[]) {
  const roots = dirs.map((dir) => {
    const root = findRoot(dir);
    if (!root) throw new Error(`No ${DIR} folder at or above ${path.resolve(dir)}. Run: ticketbooth init ${dir}`);
    readConfig(root); // a folder that was asked for by name fails loudly, not silently
    return root;
  });
  process.env[SCOPE] = [...new Set(roots)].join(path.delimiter);
}

/** Tells one running server from another: same home and same folders give the same value. */
export const instanceId = () => crypto.createHash("sha1").update(`${HOME}\n${process.env[SCOPE] ?? ""}`).digest("hex").slice(0, 16);

export function registryPaths(): string[] {
  const named = scope();
  return named.length ? named : watchedPaths();
}
const saveRegistry = (paths: string[]) => writeAtomic(REGISTRY, toYaml({ projects: paths.map((p) => ({ path: p })) }));

export function register(dir: string) {
  const full = path.resolve(dir);
  if (!fs.existsSync(path.join(full, DIR, "config.json"))) throw new Error(`No ${DIR}/config.json in ${full}. Run: ticketbooth init`);
  const config = readConfig(full);
  const paths = watchedPaths();
  if (paths.includes(full)) return;
  // Ticket ids are looked up by key, so two projects cannot share one.
  const clash = projects(paths).find((p) => p.config.project.key === config.project.key);
  if (clash) throw new Error(`Key ${config.project.key} is already used by ${clash.path}. Change project.key in one config.json.`);
  saveRegistry([...paths, full]);
}
export function unregister(dir: string) {
  saveRegistry(watchedPaths().filter((p) => p !== path.resolve(dir)));
}

/* Projects */
export function readConfig(dir: string): Config {
  const saved = JSON.parse(fs.readFileSync(path.join(dir, DIR, "config.json"), "utf8")) as Config;
  const config = upgradeConfig(saved as unknown as Record<string, unknown>);
  validateConfig(config);
  return config;
}
export function writeConfig(dir: string, config: Config) {
  validateConfig(config);
  writeAtomic(path.join(dir, DIR, "config.json"), JSON.stringify(config, null, 2) + "\n");
}

/** Saves a hand-edited config, refusing one that would strand existing tickets. */
export function saveConfigText(key: string, text: string) {
  const p = project(key);
  const next = JSON.parse(text) as Config;
  validateConfig(next);
  if (next.project.key !== p.config.project.key) throw new Error("The project key cannot change: ticket ids use it");
  const tickets = readTickets(p.path);
  for (const [field, allowed] of [["status", next.statuses.map((s) => s.name)], ["type", next.ticketTypes], ["priority", next.priorities], ["severity", next.severities]] as const) {
    const used = tickets.find((t) => t[field] && !allowed.includes(t[field]));
    if (used) throw new Error(`${used.id} still has ${field} "${used[field]}". Move those tickets first.`);
  }
  writeConfig(p.path, next);
}

export function projects(paths = registryPaths()): Project[] {
  const found: Project[] = [];
  for (const p of paths) {
    if (!fs.existsSync(path.join(p, DIR, "config.json"))) continue;
    try {
      const config = readConfig(p);
      const clash = found.find((f) => f.config.project.key === config.project.key);
      if (clash) warnOnce(`Skipped ${p}: key ${config.project.key} is already used by ${clash.path}`);
      else found.push({ path: p, config });
    } catch (e) {
      // One broken project must not take the others down.
      warnOnce(`Skipped ${p}: ${(e as Error).message}`);
    }
  }
  return found;
}

export function project(key: string): Project {
  const hit = projects().find((p) => p.config.project.key === key.toUpperCase());
  if (!hit) throw new Error(`Unknown project "${key}"`);
  return hit;
}

/** The nearest directory at or above `from` that has a .ticketbooth folder. */
export function findRoot(from = process.cwd()): string | null {
  for (let dir = path.resolve(/* turbopackIgnore: true */ from); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, DIR, "config.json"))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

/** The key of the watched project around `from`. Refuses a folder that merely shares a key with one. */
export function currentKey(from = process.cwd()): string | undefined {
  // Folders named on the command line win over wherever the command happens to run.
  if (scope().length) {
    const all = projects();
    return all.length === 1 ? all[0].config.project.key : undefined;
  }
  const root = findRoot(from);
  if (!root) return undefined;
  const hit = projects().find((p) => p.path === root);
  if (!hit) throw new Error(`${root} is not being watched. Run: ticketbooth add`);
  return hit.config.project.key;
}

function freeKey(name: string) {
  const taken = new Set(projects(watchedPaths()).map((p) => p.config.project.key));
  const base = name.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^[0-9]+/, "").slice(0, 4) || "PROJ";
  let key = base;
  for (let n = 2; taken.has(key); n++) key = base + n;
  return key;
}

export function init(dir: string, opts: Partial<Config["project"]> = {}) {
  const full = path.resolve(dir);
  if (!fs.statSync(full, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`No folder at ${full}`);
  if (!fs.existsSync(path.join(full, DIR, "config.json"))) {
    if (opts.key && projects(watchedPaths()).some((p) => p.config.project.key === opts.key!.toUpperCase())) throw new Error(`Key ${opts.key.toUpperCase()} is already taken`);
    const name = (opts.name ?? path.basename(full)) || "Project";
    writeConfig(full, defaultConfig({ ...opts, name, key: opts.key?.toUpperCase() ?? freeKey(name) }));
    fs.mkdirSync(path.join(full, DIR, "tickets"), { recursive: true });
  }
  register(full);
  return readConfig(full);
}

/* Tickets */
export function ticketFiles(dir: string): string[] {
  const found: string[] = [];
  const walk = (at: string) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && e.name.endsWith(".yaml")) found.push(full);
    }
  };
  const root = path.join(dir, DIR, "tickets");
  // Symlinks are left alone: a cloned repository could point them anywhere.
  if (fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) walk(root);
  return found;
}

const ID = /^[A-Z][A-Z0-9]*-\d+$/;
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** A ticket file with the fields the rest of the program relies on filled in. */
export function readTicketFile(file: string): Ticket {
  const raw = YAML.parse(fs.readFileSync(file, "utf8")) as Partial<Ticket> | null;
  const id = path.basename(file, ".yaml");
  if (!raw || typeof raw !== "object" || raw.id !== id || !ID.test(id)) throw new Error(`${file}: the id inside must match the file name, like KEY-1`);
  if (typeof raw.title !== "string" || typeof raw.status !== "string") throw new Error(`${file}: title and status are required`);
  const when = () => fs.statSync(file).mtime.toISOString();
  return {
    ...raw,
    type: raw.type ?? "Task", priority: raw.priority ?? "Medium", severity: raw.severity ?? "Moderate", feature: String(raw.feature ?? "General"),
    created: String(raw.created ?? when()), updated: String(raw.updated ?? when()), tags: strings(raw.tags),
    links: Array.isArray(raw.links) ? raw.links.filter((l) => typeof l?.type === "string" && ID.test(String(l.id))) : undefined,
    comments: Array.isArray(raw.comments) ? raw.comments : undefined,
    history: Array.isArray(raw.history) ? raw.history : undefined,
  } as Ticket;
}

export function readTickets(dir: string): Ticket[] {
  return ticketFiles(dir).flatMap((f) => {
    try {
      return [readTicketFile(f)];
    } catch (e) {
      warnOnce(`Skipped ${(e as Error).message}`);
      return [];
    }
  });
}

function findFile(dir: string, id: string) {
  const file = ticketFiles(dir).find((f) => path.basename(f) === `${id}.yaml`);
  if (!file) throw new Error(`No ticket ${id}`);
  return file;
}

export function locate(id: string) {
  const upper = id.toUpperCase();
  const p = project(upper.slice(0, upper.lastIndexOf("-")));
  return { project: p, file: findFile(p.path, upper) };
}
export const getTicket = (id: string) => readTicketFile(locate(id).file);

function check(config: Config, t: Partial<Ticket>) {
  const oneOf = (label: string, value: string | undefined, list: string[]) => {
    if (value !== undefined && !list.includes(value)) throw new Error(`Unknown ${label} "${value}". Use one of: ${list.join(", ")}`);
  };
  oneOf("type", t.type, config.ticketTypes);
  oneOf("priority", t.priority, config.priorities);
  oneOf("status", t.status, config.statuses.map((s) => s.name));
  oneOf("severity", t.severity, config.severities);
  if (t.resolution) oneOf("resolution", t.resolution, config.resolutions);
  if (t.links !== undefined) {
    if (!Array.isArray(t.links)) throw new Error("Links are added with: ticketbooth link");
    for (const l of t.links) oneOf("link type", l.type, config.linkTypes);
  }
  for (const k of ["tags", "components", "fixVersions"] as const)
    if (t[k] !== undefined && !(Array.isArray(t[k]) && t[k]!.every((x) => typeof x === "string"))) throw new Error(`${k} must be a list of words`);
  for (const k of ["sprint", "rank"] as const) if (t[k] != null && !Number.isFinite(t[k])) throw new Error(`${k} must be a number`);
  if (t.storyPoints != null && !(t.storyPoints >= 0)) throw new Error("Story points must be a number, 0 or more");
  for (const d of [t.startDate, t.dueDate]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error("Dates are written YYYY-MM-DD");
  if (t.title !== undefined && !t.title.trim()) throw new Error("Title cannot be empty");
}

const sequenceFile = (dir: string) => path.join(dir, DIR, "sequence");
/** The largest id used so far, including ids of deleted tickets. */
function highest(dir: string, key: string) {
  const kept = fs.existsSync(sequenceFile(dir)) ? Number(fs.readFileSync(sequenceFile(dir), "utf8")) || 0 : 0;
  return ticketFiles(dir).reduce((max, f) => {
    const m = path.basename(f).match(/-(\d+)\.yaml$/);
    return m && path.basename(f).startsWith(`${key}-`) ? Math.max(max, Number(m[1])) : max;
  }, kept);
}

/** Jira's hierarchy: epics hold standard tickets, which hold sub-tasks. */
function place(dir: string, config: Config, t: { id?: string; type: string; epic?: string | null; parent?: string | null }) {
  const at = level(config, t.type);
  const other = (id: string) => {
    if (id === t.id) throw new Error("A ticket cannot contain itself");
    return readTicketFile(findFile(dir, id));
  };
  if (at === 0 && (t.epic || t.parent)) throw new Error(`${t.type} is the top level and cannot have a parent`);
  if (at === 1) {
    if (t.parent) throw new Error(`${t.type} belongs to an epic, not to another ticket. Only ${config.hierarchy[2].join(", ")} can have a parent.`);
    if (t.epic && level(config, other(t.epic).type) !== 0) throw new Error(`${t.epic} is not an epic`);
  }
  if (at === 2) {
    if (!t.parent) throw new Error(`${t.type} needs a parent ticket`);
    const parent = other(t.parent);
    if (level(config, parent.type) !== 1) throw new Error(`The parent of a ${t.type} must be one of: ${config.hierarchy[1].join(", ")}`);
    return parent.epic ?? null;
  }
  return t.epic ?? null;
}

export const childrenOf = (dir: string, id: string) =>
  readTickets(dir).filter((t) => t.parent === id || (t.epic === id && !t.parent));

/** Returns a writer that hands out ids from one directory scan, so bulk imports stay fast. */
export function creator(dir: string) {
  const config = readConfig(dir);
  let n = 0;
  let scanned = 0;
  return (raw: NewTicket): Ticket => withLock(dir, () => {
    // Ids are only safe to count on while nobody else could have written.
    if (scanned !== held.get(path.resolve(dir))) {
      n = highest(dir, config.project.key);
      scanned = held.get(path.resolve(dir))!;
    }
    // A key set to undefined would otherwise override the default below.
    const input = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined)) as unknown as NewTicket;
    const now = new Date().toISOString();
    const feature = input.feature?.trim() || "General";
    const ticket = {
      type: "Task", status: workflowFor(config, input.type ?? "Task").initial, priority: "Medium", severity: "Moderate", reporter: "me", tags: [] as string[],
      ...input, feature, created: now, updated: now,
    };
    check(config, ticket);
    if (ticket.sprint != null) findSprint(dir, ticket.sprint);
    const epic = place(dir, config, ticket);
    if (epic) ticket.epic = epic;
    check(config, ticket);
    const folder = path.join(dir, DIR, "tickets", slugify(feature));
    fs.mkdirSync(folder, { recursive: true });
    if (fs.lstatSync(folder).isSymbolicLink()) throw new Error(`${folder} is a symlink, so nothing was written`);
    const id = `${config.project.key}-${++n}`;
    const full: Ticket = { id, ...ticket };
    fs.writeFileSync(path.join(folder, `${id}.yaml`), toYaml(full), { flag: "wx" });
    return full;
  });
}
export const createTicket = (key: string, input: NewTicket) => creator(project(key).path)(input);

const EDITABLE = ["title", "type", "status", "priority", "severity", "assignee", "reporter", "tags", "components", "fixVersions",
  "description", "feature", "epic", "parent", "sprint", "storyPoints", "estimate", "startDate", "dueDate", "environment", "resolution", "links", "rank"] as const;
/** null or "" clears a field. */
export type Patch = { [K in (typeof EDITABLE)[number]]?: Ticket[K] | null } & { comment?: string; author?: string };

export function updateTicket(id: string, patch: Patch): Ticket {
  const unknown = Object.keys(patch).find((k) => !(EDITABLE as readonly string[]).includes(k) && k !== "comment" && k !== "author");
  if (unknown) throw new Error(`Unknown field "${unknown}". Use one of: ${EDITABLE.join(", ")}`);
  return withLock(locate(id).project.path, () => apply(id, patch));
}

function apply(id: string, patch: Patch): Ticket {
  const { project: p, file } = locate(id);
  const doc = YAML.parseDocument(fs.readFileSync(file, "utf8")); // keeps hand-written comments
  const before: Ticket = readTicketFile(file);
  const { comment, author = "me" } = patch;
  const fields = Object.fromEntries(EDITABLE.filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]])) as Patch;
  const cleared = (v: unknown) => v === null || v === "";
  for (const k of ["title", "type", "status", "priority", "severity", "feature"] as const) {
    if (cleared(fields[k])) throw new Error(`${k} cannot be empty`);
  }
  check(p.config, Object.fromEntries(Object.entries(fields).filter(([, v]) => !cleared(v))) as Partial<Ticket>);
  if (fields.sprint != null) findSprint(p.path, fields.sprint);
  const now = new Date().toISOString();
  const moved = fields.status !== undefined && fields.status !== before.status;
  const type = fields.type ?? before.type;
  if ((fields.type !== undefined && fields.type !== before.type) || fields.epic !== undefined || fields.parent !== undefined) {
    const next = { id: before.id, type, epic: fields.epic === undefined ? before.epic : fields.epic, parent: fields.parent === undefined ? before.parent : fields.parent };
    // A sub-task's epic is its parent's, so an old value is not an error.
    const epic = place(p.path, p.config, next);
    if (level(p.config, type) === 2) fields.epic = epic;
    if (level(p.config, type) !== level(p.config, before.type) && childrenOf(p.path, before.id).length)
      throw new Error(`${before.id} has child tickets. Move them before changing its level.`);
  }
  let transition;
  if (moved) {
    const allowed = transitionsFrom(p.config, type, before.status);
    transition = allowed.find((t) => t.to === fields.status);
    if (!transition) {
      throw new Error(`The workflow does not allow ${before.status} → ${fields.status}. Allowed: ${[...new Set(allowed.map((t) => t.to))].join(", ") || "none"}`);
    }
    for (const need of transition.requires ?? []) {
      const filled = need === "comment" ? comment?.trim() : (fields as Record<string, unknown>)[need] ?? (before as Record<string, unknown>)[need];
      if (!filled) throw new Error(`"${transition.name}" needs ${need === "comment" ? "a comment" : need}`);
    }
    if (transition.blockIfOpenChildren) {
      const open = childrenOf(p.path, before.id).filter((t) => categoryOf(p.config, t.status) !== "done");
      if (open.length) throw new Error(`"${transition.name}" is blocked: ${open.length} child ticket(s) still open, starting with ${open[0].id}`);
    }
    if (transition.assign) fields.assignee = transition.assign;
  }
  const changes: Change[] = [];
  const show = (v: unknown) => (v == null || v === "" ? "" : Array.isArray(v) ? v.map((x) => (typeof x === "object" ? `${x.type} ${x.id}` : x)).join(", ") : String(v));
  for (const [k, v] of Object.entries(fields)) {
    const from = show((before as Record<string, unknown>)[k]);
    if (show(v) !== from && k !== "rank") {
      changes.push(k === "description" ? { at: now, author, field: k } : { at: now, author, field: k, from, to: show(v) });
    }
    if (cleared(v)) doc.delete(k);
    else doc.set(k, doc.createNode(v));
  }
  if (moved) {
    if (categoryOf(p.config, fields.status!) === "done") {
      doc.set("resolution", transition?.resolution || fields.resolution || (p.config.resolutions.includes(fields.status!) ? fields.status : "Done"));
      doc.set("resolved", now);
    } else {
      doc.delete("resolution");
      doc.delete("resolved");
    }
  }
  if (changes.length) doc.set("history", doc.createNode([...(before.history ?? []), ...changes]));
  if (comment?.trim()) doc.set("comments", doc.createNode([...(before.comments ?? []), { at: now, author, body: comment.trim() }]));
  doc.set("updated", now);
  writeAtomic(file, doc.toString({ lineWidth: 0 }));
  const after: Ticket = doc.toJS();
  if (after.epic !== before.epic && level(p.config, after.type) === 1) {
    for (const child of childrenOf(p.path, after.id)) writeAtomic(findFile(p.path, child.id), toYaml({ ...child, epic: after.epic }));
  }
  if (p.config.autoEpic && (moved || after.epic !== before.epic)) {
    for (const epic of new Set([before.epic, after.epic])) if (epic) rollUp(p, epic);
  }
  return after;
}

const sameLink = (l: Link, type: string, id: string) => l.type === type && l.id === id;

/** Links two tickets. `type` reads from `id`'s side; the other side is derived, so it is stored once. */
export function linkTickets(id: string, type: string, target: string, author = "me") {
  return withLock(locate(id).project.path, () => link(id, type, target, author));
}
function link(id: string, type: string, target: string, author: string) {
  const from = getTicket(id);
  const to = getTicket(target);
  if (from.id === to.id) throw new Error("A ticket cannot link to itself");
  const exists = from.links?.some((l) => sameLink(l, type, to.id)) || to.links?.some((l) => sameLink(l, inverseLink(type), from.id));
  if (exists) throw new Error(`${from.id} already ${type} ${to.id}`);
  return updateTicket(from.id, { links: [...(from.links ?? []), { type, id: to.id }], author });
}

/** Removes the link from whichever of the two tickets holds it. */
export function unlinkTickets(id: string, type: string, target: string, author = "me") {
  return withLock(locate(id).project.path, () => unlink(id, type, target, author));
}
function unlink(id: string, type: string, target: string, author: string) {
  const from = getTicket(id);
  const to = getTicket(target);
  if (from.links?.some((l) => sameLink(l, type, to.id))) return updateTicket(from.id, { links: from.links.filter((l) => !sameLink(l, type, to.id)), author });
  const inverse = inverseLink(type);
  if (to.links?.some((l) => sameLink(l, inverse, from.id))) return updateTicket(to.id, { links: to.links.filter((l) => !sameLink(l, inverse, from.id)), author });
  throw new Error(`${from.id} has no "${type}" link to ${to.id}`);
}

/** Drops every link that points at a ticket which is going away. */
function forgetLinks(id: string) {
  for (const p of projects()) {
    for (const file of ticketFiles(p.path)) {
      if (!fs.readFileSync(file, "utf8").includes(id)) continue;
      const t = readTickets(p.path).find((x) => `${x.id}.yaml` === path.basename(file));
      if (t?.links?.some((l) => l.id === id)) updateTicket(t.id, { links: t.links.filter((l) => l.id !== id) });
    }
  }
}

export function deleteTicket(id: string) {
  withLock(locate(id).project.path, () => remove(id));
}
function remove(id: string) {
  const { project: p, file } = locate(id);
  const t = readTicketFile(file);
  const children = childrenOf(p.path, t.id);
  if (children.length) throw new Error(`${t.id} has ${children.length} child ticket(s). Delete or move them first.`);
  const n = Number(t.id.slice(t.id.lastIndexOf("-") + 1));
  if (n >= highest(p.path, p.config.project.key)) writeAtomic(sequenceFile(p.path), `${n}\n`);
  fs.rmSync(file);
  forgetLinks(t.id);
  if (t.epic && p.config.autoEpic) rollUp(p, t.epic);
}

export function cloneTicket(id: string) {
  const { project: p, file } = locate(id);
  const { title, type, priority, severity, feature, epic, parent, tags, components, fixVersions, description, storyPoints, estimate, environment } = readTicketFile(file);
  const input = { title: `CLONE - ${title}`, type, priority, severity, feature, epic, parent, tags, components, fixVersions, description, storyPoints, estimate, environment };
  const copy = creator(p.path)(Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as unknown as NewTicket);
  return p.config.linkTypes.includes("clones") ? linkTickets(copy.id, "clones", id) : copy;
}

/* Sprints: .ticketbooth/sprints.yaml */
const sprintFile = (dir: string) => path.join(dir, DIR, "sprints.yaml");
export function readSprints(dir: string, strict = false): Sprint[] {
  if (!fs.existsSync(sprintFile(dir))) return [];
  try {
    const list = YAML.parse(fs.readFileSync(sprintFile(dir), "utf8"))?.sprints ?? [];
    if (!Array.isArray(list) || !list.every((s) => Number.isInteger(s?.id) && typeof s.name === "string")) throw new Error("each sprint needs an id and a name");
    return list;
  } catch (e) {
    // Writers must stop here, or saving would wipe the file someone needs to repair.
    const message = `${sprintFile(dir)}: ${(e as Error).message}`;
    if (strict) throw new Error(message);
    warnOnce(message);
    return [];
  }
}
const saveSprints = (dir: string, sprints: Sprint[]) => writeAtomic(sprintFile(dir), toYaml({ sprints }));
function findSprint(dir: string, id: number) {
  const hit = readSprints(dir, true).find((s) => s.id === Number(id));
  if (!hit) throw new Error(`No sprint ${id} in this project`);
  return hit;
}

export function createSprint(key: string, input: { name?: string; goal?: string; start?: string; end?: string } = {}): Sprint {
  const { path: dir } = project(key);
  return withLock(dir, () => {
  const all = readSprints(dir, true);
  const id = all.reduce((n, s) => Math.max(n, s.id), 0) + 1;
  const sprint: Sprint = { id, state: "future", ...input, name: input.name?.trim() || `Sprint ${id}` };
  saveSprints(dir, [...all, sprint]);
  return sprint;
  });
}

export function editSprint(key: string, id: number, patch: { name?: string; goal?: string; start?: string; end?: string }) {
  const { path: dir } = project(key);
  const changes = Object.fromEntries(Object.entries(patch).filter(([k, v]) => ["name", "goal", "start", "end"].includes(k) && typeof v === "string"));
  withLock(dir, () => {
    findSprint(dir, id);
    saveSprints(dir, readSprints(dir, true).map((s) => (s.id === id ? { ...s, ...changes } : s)));
  });
}

export function startSprint(key: string, id: number, days = 14) {
  const { path: dir } = project(key);
  withLock(dir, () => {
  const sprint = findSprint(dir, id);
  const all = readSprints(dir, true);
  if (sprint.state !== "future") throw new Error(`${sprint.name} is already ${sprint.state}`);
  const active = all.find((s) => s.state === "active");
  if (active) throw new Error(`Complete ${active.name} first. A project has one active sprint.`);
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("en-CA");
  saveSprints(dir, all.map((s) => (s.id === id ? { ...s, state: "active", start: s.start || day(0), end: s.end || day(days) } : s)));
  });
}

/** Closes the active sprint. Unfinished tickets move to `moveTo`, or back to the backlog. */
export function completeSprint(key: string, id: number, moveTo?: number) {
  const p = project(key);
  return withLock(p.path, () => {
  const sprint = findSprint(p.path, id);
  if (sprint.state !== "active") throw new Error(`${sprint.name} is not active`);
  if (moveTo === id) throw new Error("Choose a different sprint for unfinished tickets");
  const done = new Set(p.config.statuses.filter((s) => s.category === "done").map((s) => s.name));
  const open = readTickets(p.path).filter((t) => t.sprint === id && !done.has(t.status));
  for (const t of open) updateTicket(t.id, { sprint: moveTo ?? null });
  saveSprints(p.path, readSprints(p.path).map((s) => (s.id === id ? { ...s, state: "closed", completed: new Date().toISOString() } : s)));
  return { moved: open.length };
  });
}

/** Puts a ticket between two neighbours in the backlog order. */
export function rankTicket(id: string, after: number | null, before: number | null, sprint: number | null) {
  const rank = after != null && before != null ? (after + before) / 2 : after != null ? after + 1 : before != null ? before - 1 : 0;
  return updateTicket(id, { rank, sprint });
}

/** An epic follows its children: all done, all untouched, or in progress. */
function rollUp(p: Project, epicId: string) {
  const files = new Map(ticketFiles(p.path).map((f) => [path.basename(f, ".yaml"), f]));
  const all = readTickets(p.path).map((t) => [files.get(t.id)!, t] as const);
  const children = all.filter(([, t]) => t.epic === epicId);
  const epic = all.find(([, t]) => t.id === epicId);
  if (!epic || !children.length) return;
  const every = (c: "todo" | "done") => children.every(([, t]) => categoryOf(p.config, t.status) === c);
  const status = every("done") ? firstIn(p.config, "done", "Done")
    : every("todo") ? workflowFor(p.config, epic[1].type).initial
    : firstIn(p.config, "in_progress", "In Progress");
  if (status === epic[1].status) return;
  writeAtomic(epic[0], toYaml({ ...epic[1], status, updated: new Date().toISOString() }));
}
