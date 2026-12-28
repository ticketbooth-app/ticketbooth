/* What an agent needs to choose and carry out work, without reading the whole config and every file. */
import { linksOf, openBlockers } from "./db.ts";
import { categoryOf, level, transitionsFrom } from "./config.ts";
import { childrenOf, getTicket, locate, project, readSprints, readTickets, type Ticket } from "./store.ts";

/** Statuses where someone else has to act first. */
const WAITING = new Set(["Blocked", "In Review"]);

/** Tickets ready to work on, best first: resume what is started, then the active sprint, then by priority. */
export function nextTickets(key: string, limit = 5) {
  const { path: dir, config } = project(key);
  const tickets = readTickets(dir);
  const blockers = openBlockers(config.project.key);
  const active = readSprints(dir).find((s) => s.state === "active")?.id;
  const open = (t: Ticket) => categoryOf(config, t.status) !== "done";
  // A ticket with open sub-tasks is worked through them.
  const split = new Set(tickets.filter((t) => t.parent && open(t)).map((t) => t.parent));
  const order = (t: Ticket) => [
    categoryOf(config, t.status) === "in_progress" ? 0 : 1,
    active !== undefined && t.sprint === active ? 0 : 1,
    t.status === "Backlog" ? 1 : 0,
    config.priorities.indexOf(t.priority),
    t.rank ?? Number.MAX_SAFE_INTEGER,
    Number(t.id.slice(t.id.lastIndexOf("-") + 1)),
  ];
  return tickets
    .filter((t) => open(t) && level(config, t.type) > 0 && !WAITING.has(t.status) && !blockers[t.id] && !split.has(t.id))
    .map((t) => ({ t, by: order(t) }))
    .sort((a, b) => a.by.map((v, i) => v - b.by[i]).find((d) => d !== 0) ?? 0)
    .slice(0, limit)
    .map(({ t }) => ({ id: t.id, type: t.type, title: t.title, status: t.status, priority: t.priority, assignee: t.assignee, sprint: t.sprint, epic: t.epic }));
}

/** One ticket with everything around it: links, blockers, children and the moves allowed from here. */
export function brief(id: string) {
  const t = getTicket(id);
  const { path: dir, config } = locate(t.id).project;
  const links = linksOf(t.id);
  return {
    ...t,
    links,
    blockedBy: openBlockers(config.project.key)[t.id] ?? [],
    children: childrenOf(dir, t.id).map((c) => ({ id: c.id, type: c.type, title: c.title, status: c.status })),
    moves: transitionsFrom(config, t.type, t.status).map((m) => ({ to: m.to, via: m.name, requires: m.requires })),
  };
}
