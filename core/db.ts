import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inverseLink } from "./config.ts";
import { DIR, HOME, projects, readSprints, readTicketFile, scope, ticketFiles } from "./store.ts";

/** A run limited to named folders gets its own copy, so it never rewrites the shared one under another process. */
export function dbFile() {
  const named = scope().join(path.delimiter);
  return path.join(HOME, named ? `ticketbooth-${crypto.createHash("sha1").update(named).digest("hex").slice(0, 8)}.db` : "ticketbooth.db");
}
const LIMIT = 500;
const VERSION = 4;

export const SCHEMA = {
  projects: "key, name, type, stage, next_step, notes, path",
  tickets: "id, project, type, title, status, category, priority, severity, feature, epic, parent, sprint, story_points, rank, assignee, reporter, tags, components, fix_versions, start_date, due_date, estimate, environment, resolution, resolved, links, description, source, created, updated, comments, history, file",
  sprints: "project, id, name, goal, start, end, state, completed",
  tags: "ticket, tag",
  links: "source, type, target",
};

export type Value = string | number | null;

/** YAML files are the truth. This brings the SQLite copy up to date and opens it. */
export function sync(): DatabaseSync {
  fs.mkdirSync(HOME, { recursive: true });
  const db = new DatabaseSync(dbFile(), { timeout: 30_000 });
  db.exec("pragma journal_mode = wal");
  db.exec("begin immediate");
  try {
    // The database is a cache, so a schema change just rebuilds it.
    if ((db.prepare("pragma user_version").get() as { user_version: number }).user_version !== VERSION) {
      db.exec(`drop table if exists projects; drop table if exists tickets; drop table if exists tags; drop table if exists links; drop table if exists sprints; drop table if exists files; pragma user_version = ${VERSION}`);
    }
    db.exec(`create table if not exists projects (${SCHEMA.projects});
      create table if not exists tickets (${SCHEMA.tickets});
      create table if not exists tags (${SCHEMA.tags});
      create table if not exists links (${SCHEMA.links});
      create index if not exists links_source on links(source);
      create index if not exists links_target on links(target);
      create table if not exists sprints (${SCHEMA.sprints});
      create table if not exists files (file primary key, stamp);
      create index if not exists tickets_file on tickets(file);
      create index if not exists tickets_id on tickets(id);
      create index if not exists tags_ticket on tags(ticket);`);
    db.exec("delete from projects; delete from sprints");
    const addSprint = db.prepare("insert into sprints values (?,?,?,?,?,?,?,?)");
    const known = new Map(db.prepare("select file, stamp from files").all().map((r) => [r.file as string, r.stamp as string]));
    const addProject = db.prepare("insert into projects values (?,?,?,?,?,?,?)");
    const addTicket = db.prepare(`insert into tickets values (${Array(33).fill("?").join(",")})`);
    const addTag = db.prepare("insert into tags values (?,?)");
    const stampFile = db.prepare("insert or replace into files values (?,?)");
    const dropTags = db.prepare("delete from tags where ticket in (select id from tickets where file = ?)");
    const dropTicket = db.prepare("delete from tickets where file = ?");
    const addLink = db.prepare("insert into links values (?,?,?)");
    const dropLinks = db.prepare("delete from links where source in (select id from tickets where file = ?)");
    const dropFile = db.prepare("delete from files where file = ?");
    const drop = (file: string) => { dropTags.run(file); dropLinks.run(file); dropTicket.run(file); dropFile.run(file); };

    for (const { path: dir, config } of projects()) {
      const { key, name, type, stage, next, notes } = config.project;
      addProject.run(key, name, type, stage, next, notes, dir);
      // How a ticket is filed depends on the config, so a config change re-reads the tickets.
      const settings = fs.statSync(path.join(dir, DIR, "config.json")).mtimeMs;
      for (const s of readSprints(dir)) addSprint.run(key, s.id, s.name, s.goal ?? null, s.start ?? null, s.end ?? null, s.state, s.completed ?? null);
      const category = new Map(config.statuses.map((s) => [s.name, s.category]));
      for (const file of ticketFiles(dir)) {
        const s = fs.statSync(file);
        const stamp = `${s.mtimeMs}:${s.size}:${settings}`;
        const old = known.get(file);
        known.delete(file);
        if (old === stamp) continue;
        drop(file);
        try {
          db.exec("savepoint ticket");
          const t = readTicketFile(file);
          const join = (v?: string[]) => (v ?? []).join(", ");
          addTicket.run(t.id, key, t.type, t.title, t.status, category.get(t.status) ?? "todo", t.priority, t.severity ?? null, t.feature,
            t.epic ?? null, t.parent ?? null, t.sprint ?? null, t.storyPoints ?? null, t.rank ?? Number(t.id.slice(t.id.lastIndexOf("-") + 1)),
            t.assignee ?? null, t.reporter ?? null, join(t.tags), join(t.components), join(t.fixVersions), t.startDate ?? null,
            t.dueDate ?? null, t.estimate ?? null, t.environment ?? null, t.resolution ?? null, t.resolved ?? null,
            JSON.stringify(t.links ?? []), t.description ?? null, t.source ? `${t.source.file}:${t.source.line}` : null,
            t.created, t.updated, JSON.stringify(t.comments ?? []), JSON.stringify(t.history ?? []), file);
          for (const tag of t.tags ?? []) addTag.run(t.id, tag);
          for (const l of t.links ?? []) addLink.run(t.id, l.type, l.id);
          stampFile.run(file, stamp);
          db.exec("release ticket");
        } catch (e) {
          // One bad file must not take the whole board down.
          db.exec("rollback to ticket; release ticket");
          console.error(`Skipped ${file}: ${(e as Error).message}`);
        }
      }
    }
    for (const file of known.keys()) drop(file);
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    db.close();
    throw e;
  }
  return db;
}

export function rows<T = Record<string, Value>>(sql: string, ...params: Value[]): T[] {
  const db = sync();
  try {
    return db.prepare(sql).all(...params).map((r) => ({ ...r })) as T[];
  } finally {
    db.close();
  }
}

export type Linked = { type: string; id: string; kind: string; title: string; status: string; category: string };

/** A ticket's links in both directions, each worded from its own side. */
export function linksOf(id: string): Linked[] {
  const columns = "t.id, t.type kind, t.title, t.status, t.category";
  const out = rows<Linked>(`select l.type, ${columns} from links l join tickets t on t.id = l.target where l.source = ?`, id);
  const back = rows<Linked>(`select l.type, ${columns} from links l join tickets t on t.id = l.source where l.target = ?`, id);
  return [...out, ...back.map((l) => ({ ...l, type: inverseLink(l.type) }))];
}

/** Which unfinished tickets each ticket is waiting for. */
export function openBlockers(project: string): Record<string, string[]> {
  const found = rows<{ id: string; blocker: string }>(
    `select w.id, w.blocker from (
       select source id, target blocker from links where type in ('is blocked by', 'depends on')
       union select target, source from links where type in ('blocks', 'is depended on by')
     ) w join tickets t on t.id = w.id join tickets b on b.id = w.blocker
     where t.project = ? and t.category != 'done' and b.category != 'done'`, project);
  const out: Record<string, string[]> = {};
  for (const { id, blocker } of found) (out[id] ??= []).push(blocker);
  return out;
}

/** Candidates for a link: this project's tickets first, unfinished before done. */
export function linkCandidates(from: string, text: string) {
  const like = `%${text}%`;
  return rows<{ id: string; title: string; type: string }>(
    `select id, title, type from tickets where id != ? and (title like ? or id like ?)
     order by id != ?, project != ?, category = 'done', title not like ?, length(id), id limit 8`,
    from, like, like, text.toUpperCase(), from.slice(0, from.lastIndexOf("-")), like.slice(1));
}

export type Result = { columns: string[]; rows: Value[][]; cut: boolean } | { error: string };

// SQLite has no way to interrupt a statement from here, so typed SQL runs in a process that can be killed.
const RUNNER = `
const { DatabaseSync } = require("node:sqlite");
const [file, sql, limit] = process.argv.slice(1);
try {
  const statement = new DatabaseSync(file, { readOnly: true }).prepare(sql);
  statement.setReturnArrays(true);
  const out = { columns: statement.columns().map((c) => c.name), rows: [], cut: false };
  for (const row of statement.iterate()) {
    if (out.rows.length === Number(limit)) { out.cut = true; break; }
    out.rows.push(row);
  }
  process.stdout.write(JSON.stringify(out));
} catch (e) {
  process.stdout.write(JSON.stringify({ error: e.message }));
}`;

/** For SQL typed by a person or an AI: one SELECT, read-only, with a time limit. */
export function query(sql: string, timeout = Number(process.env.TICKETBOOTH_QUERY_TIMEOUT ?? 5000)): Result {
  if (!/^\s*(select|with)\b/i.test(sql)) return { error: "Only SELECT and WITH queries are allowed." };
  sync().close();
  const run = spawnSync(process.execPath, ["--no-warnings", "-e", RUNNER, "--", dbFile(), sql, String(LIMIT)], { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024 });
  if (run.error || run.status !== 0 || !run.stdout) return { error: `The query was stopped: it ran longer than ${timeout / 1000} s or returned too much.` };
  return JSON.parse(run.stdout);
}

export type Filter = { sprint?: number; severity?: string; assignee?: string; project?: string; status?: string; type?: string; feature?: string; tag?: string; text?: string; open?: boolean; limit?: number };

export function search(f: Filter) {
  const where: string[] = [];
  const params: Value[] = [];
  const add = (clause: string, ...v: Value[]) => { where.push(clause); params.push(...v); };
  if (f.project) add("project = ?", f.project.toUpperCase());
  if (f.status) add("status = ?", f.status);
  if (f.type) add("type = ?", f.type);
  if (f.sprint != null) add("sprint = ?", f.sprint);
  if (f.severity) add("severity = ?", f.severity);
  if (f.assignee) add("assignee = ?", f.assignee);
  if (f.feature) add("feature like ?", `%${f.feature}%`);
  if (f.tag) add("id in (select ticket from tags where tag = ?)", f.tag);
  if (f.text) add("(title like ? or description like ? or id = ?)", `%${f.text}%`, `%${f.text}%`, f.text.toUpperCase());
  if (f.open) add("category != 'done'");
  return rows(
    `select id, project, type, title, status, priority, severity, sprint, story_points, feature, tags from tickets
     ${where.length ? `where ${where.join(" and ")}` : ""}
     order by project, cast(substr(id, instr(id, '-') + 1) as integer) limit ?`,
    ...params, Math.max(1, Math.min(Math.trunc(f.limit || 50), LIMIT)),
  );
}
