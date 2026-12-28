import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { rows } from "../core/db.ts";
import { findIcon } from "./icons.ts";
import { detectTech } from "./tech.ts";

const run = promisify(execFile);

export async function git(dir: string, ...args: string[]) {
  // Only report a repository that belongs to this folder, not a parent one.
  if (!(await fs.access(path.join(dir, ".git")).then(() => true, () => false))) return "";
  // A cloned repository's own config must not be able to run programs when its status is read.
  const safe = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "core.pager=cat"];
  return run("git", [...safe, "-C", dir, ...args], { timeout: 10_000 }).then((r) => r.stdout.trim(), () => "");
}

const icons = new Map<string, Promise<string | null>>();
/** The search is slow next to the rest, so it runs once per server start. */
export function icon(dir: string) {
  let hit = icons.get(dir);
  if (!hit) icons.set(dir, (hit = findIcon(dir).catch(() => null)));
  return hit;
}

const tech = new Map<string, ReturnType<typeof detectTech>>();
function techOf(dir: string) {
  let hit = tech.get(dir);
  if (!hit) tech.set(dir, (hit = detectTech(dir)));
  return hit;
}

export type Card = {
  key: string; name: string; type: string; stage: string; next: string; notes: string; path: string;
  done: number; total: number; last: string; platforms: string[]; stack: string[]; icon: boolean;
};

export async function cards(only?: string): Promise<Card[]> {
  type Row = { key: string; name: string; type: string; stage: string; next_step: string; notes: string; path: string; done: number; total: number };
  const list = rows<Row>(
    `select p.*, count(t.id) total, coalesce(sum(t.category = 'done'), 0) done
     from projects p left join tickets t on t.project = p.key and t.type != 'Epic'
     ${only ? "where p.key = ?" : ""} group by p.key`,
    ...(only ? [only] : []),
  );
  return Promise.all(
    list.map(async ({ next_step, ...p }) => ({
      ...p,
      next: next_step,
      last: await git(p.path, "log", "-1", "--format=%as"),
      ...(await techOf(p.path)),
      icon: (await icon(p.path)) !== null,
    })),
  );
}
