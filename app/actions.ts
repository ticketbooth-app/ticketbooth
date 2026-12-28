"use server";

import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { STAGES } from "../core/config.ts";
import { linkCandidates, search } from "../core/db.ts";
import { importMarkdown } from "../core/import.ts";
import * as store from "../core/store.ts";

const FIXED = "This server was started for particular folders. Run ticketbooth with no folder to manage the list.";

export type Outcome = { error?: string; id?: string };

/** Errors come back as values, so the page can show them next to what was clicked. */
async function attempt(change: () => string | void): Promise<Outcome> {
  try {
    const id = change() ?? undefined;
    revalidatePath("/", "layout");
    return { id };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function patchTicket(id: string, patch: store.Patch) {
  return attempt(() => void store.updateTicket(id, patch));
}
export async function newTicket(key: string, input: store.NewTicket) {
  return attempt(() => store.createTicket(key, input).id);
}
export async function moveTicket(id: string, sprint: number | null, after: number | null, before: number | null) {
  return attempt(() => void store.rankTicket(id, after, before, sprint));
}
export async function addSprint(key: string) {
  return attempt(() => void store.createSprint(key));
}
export async function saveSprint(key: string, id: number, patch: { name?: string; goal?: string; start?: string; end?: string }) {
  return attempt(() => store.editSprint(key, id, patch));
}
export async function beginSprint(key: string, id: number) {
  return attempt(() => store.startSprint(key, id));
}
export async function finishSprint(key: string, id: number, moveTo: number | null) {
  return attempt(() => void store.completeSprint(key, id, moveTo ?? undefined));
}
export async function addProject(dir: string, load: boolean) {
  return attempt(() => {
    if (store.scope().length) throw new Error(FIXED);
    if (!path.isAbsolute(dir)) throw new Error("Give the full path to the folder");
    const config = store.init(dir);
    if (load) importMarkdown(dir);
    return config.project.key;
  });
}
export async function saveProject(key: string, fields: { stage: string; next: string; notes: string }) {
  return attempt(() => {
    const p = store.project(key);
    if (!STAGES.includes(fields.stage)) throw new Error("Unknown stage");
    store.writeConfig(p.path, { ...p.config, project: { ...p.config.project, ...fields } });
  });
}
export async function removeProject(key: string) {
  return attempt(() => {
    if (store.scope().length) throw new Error(FIXED);
    store.unregister(store.project(key).path);
  });
}
export async function destroyTicket(id: string) {
  return attempt(() => store.deleteTicket(id));
}
export async function duplicateTicket(id: string) {
  return attempt(() => store.cloneTicket(id).id);
}
export async function saveWorkflow(key: string, text: string) {
  return attempt(() => store.saveConfigText(key, text));
}

/** Subfolders of `dir`, for picking a project in the browser. */
export async function browse(dir: string) {
  const at = path.resolve(dir || os.homedir());
  const entries = await fs.readdir(at, { withFileTypes: true }).catch(() => []);
  const watched = new Set(store.registryPaths());
  return {
    path: at,
    parent: path.dirname(at),
    folders: entries.filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => ({ name: e.name, path: path.join(at, e.name), watched: watched.has(path.join(at, e.name)) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
export async function findTickets(text: string) {
  return search({ text, limit: 8 });
}
export async function findLinkTargets(from: string, text: string) {
  return linkCandidates(from, text);
}
export async function bulkMove(ids: string[], sprint: number | null) {
  return attempt(() => {
    for (const id of ids) store.updateTicket(id, { sprint });
  });
}
export async function linkTicket(id: string, type: string, target: string) {
  return attempt(() => void store.linkTickets(id, type, target));
}
export async function unlinkTicket(id: string, type: string, target: string) {
  return attempt(() => void store.unlinkTickets(id, type, target));
}
