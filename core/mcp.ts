import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { version } from "./package.ts";
import { query, rows, SCHEMA, search } from "./db.ts";
import { brief, nextTickets } from "./agent.ts";
import { createFeed, describe, watchFiles, type Change } from "./watch.ts";
import { listDocs, readDoc } from "./docs.ts";
import { importMarkdown } from "./import.ts";
import { completeSprint, createSprint, createTicket, currentKey, init, linkTickets, project, readSprints, scope, startSprint, unlinkTickets, updateTicket } from "./store.ts";

const reply = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
/** A misspelled field must fail, not vanish: the caller would believe it had been saved. */
const input = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict();
const tags = z.array(z.string()).optional();
const jira = {
  severity: z.string().optional(), sprint: z.number().int().optional(), storyPoints: z.number().optional(), assignee: z.string().optional(),
  reporter: z.string().optional(), components: tags, fixVersions: tags, startDate: z.string().optional(), dueDate: z.string().optional(),
  estimate: z.string().optional(), environment: z.string().optional(),
};
const key = z.string().optional().describe("Project key, e.g. DAYL. Defaults to the project of the working directory");
const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

const INSTRUCTIONS = `Ticketbooth holds this project's tasks. Use it instead of todo files.
To pick up work: next_tickets, then get_ticket (it lists blockers, sub-tasks and the status moves allowed), then update_ticket to "In Progress".
When the work is verified, move it to "Done" (or "In Review" if a person must check it) with a comment saying what changed and how it was checked. Unverified work is not Done. If stuck, move it to "Blocked" and comment why.
Before creating, search_tickets for duplicates. Specs (PRD, architecture, UI spec) are in list_documents and read_document.
If there is no project yet, init_project sets one up.
People change tickets while you work. A tool reply ends with what others changed since your last call, and a <channel> event may announce it: re-read those tickets and follow what was asked, such as a comment or a status moved back. wait_for_changes waits for the next one.`;

/** The project a call is about: named, or the one around the working directory. */
function which(named?: string) {
  const found = named ?? currentKey();
  if (!found) throw new Error("Pass `project`: see list_projects. For a new project use init_project");
  return found;
}

export async function serveMcp() {
  const server = new McpServer({ name: "ticketbooth", version: version() }, { instructions: INSTRUCTIONS, capabilities: { experimental: { "claude/channel": {} } } });

  // Two readings of the same changes: one pushed as they happen, one handed over with the next reply.
  // A client that does not listen for channel events drops them silently, so both are needed.
  let mine: string | undefined;
  try { mine = currentKey(); } catch {}
  const pushed = createFeed(mine);
  const pulled = createFeed(mine);
  let unread: Change[] = [];
  const collect = () => {
    for (const c of pushed.poll().changes) {
      void server.server.notification({ method: "notifications/claude/channel", params: { content: describe(c), meta: { ticket: c.id.replace("-", "_"), by: c.by, kind: c.kind } } }).catch(() => {});
    }
    unread = [...unread, ...pulled.poll().changes].slice(-50);
  };
  const take = () => unread.splice(0).map(describe);
  const absorb = () => { pushed.poll(); pulled.poll(); }; // what this server just wrote is not news to it

  // Every tool registered through `tool` reports what others did in the meantime.
  type Reply = { content: { type: "text"; text: string }[] };
  const register = server.registerTool.bind(server) as unknown as (name: string, config: object, handler: (args: unknown) => Promise<Reply>) => void;
  const tool = ((name: string, config: { annotations?: { readOnlyHint?: boolean } }, handler: (args: unknown) => Promise<Reply>) =>
    register(name, config, async (args) => {
      collect();
      const result = await handler(args);
      if (!config.annotations?.readOnlyHint) absorb();
      const news = take();
      if (news.length) result.content.push({ type: "text", text: `Changed by others since your last call:\n${news.join("\n")}` });
      return result;
    })) as unknown as typeof server.registerTool;

  tool("list_projects", { description: "Every project ticketbooth tracks, with open and total ticket counts. `current` is the project of the working directory.", inputSchema: input({}), annotations: READ }, async () => {
    let current: string | null = null;
    try { current = currentKey() ?? null; } catch {} // a folder that is not watched has no key
    return reply({
      current,
      projects: rows(`select p.key, p.name, p.type, p.stage, count(t.id) total, coalesce(sum(t.category != 'done'), 0) open
        from projects p left join tickets t on t.project = p.key and t.type != 'Epic' group by p.key order by p.name`),
    });
  });

  tool("init_project", {
    description: "Set up tickets in a folder (creates .ticketbooth/) and watch it. Safe to repeat. `import` turns markdown checkboxes into tickets.",
    inputSchema: input({ dir: z.string().describe("Absolute path of the project folder"), key: z.string().optional().describe("Ticket id prefix, e.g. API"), name: z.string().optional(), type: z.string().optional(), import: z.boolean().optional() }),
    annotations: WRITE,
  }, async ({ dir, import: load, ...opts }) => {
    if (scope().length) throw new Error("This server is limited to the folders it was started with");
    if (!path.isAbsolute(dir)) throw new Error("`dir` must be an absolute path");
    const config = init(dir, opts);
    const imported = load ? importMarkdown(path.resolve(dir)).tickets : 0;
    return reply({ project: config.project.key, name: config.project.name, imported });
  });

  tool("next_tickets", {
    description: "What to work on next, best first: started work, then the active sprint, then by priority. Leaves out blocked, in-review, epic and finished tickets.",
    inputSchema: input({ project: key, limit: z.number().int().positive().max(50).optional() }), annotations: READ,
  }, async ({ project: k, limit }) => reply(nextTickets(which(k), limit)));

  tool("get_config", { description: "A project's config: ticket types, hierarchy (epic > story/task/bug > sub-task), workflows with their transitions and rules, and board columns.", inputSchema: input({ project: key }), annotations: READ },
    async ({ project: k }) => reply(project(which(k)).config));

  tool("search_tickets", {
    description: "Find tickets. All filters are optional and combine with AND. Without `project`, searches every project. Returns up to `limit` (default 50).",
    inputSchema: input({
      project: z.string().optional(), status: z.string().optional(), type: z.string().optional(), feature: z.string().optional(),
      tag: z.string().optional(), text: z.string().optional(), open: z.boolean().optional().describe("Only unfinished tickets"),
      sprint: z.number().int().optional(), severity: z.string().optional(), assignee: z.string().optional(), limit: z.number().int().positive().max(500).optional(),
    }),
    annotations: READ,
  }, async (filter) => reply(search(filter)));

  tool("get_ticket", { description: "One ticket with its description, comments, links, blockers, children and the status moves allowed from here.", inputSchema: input({ id: z.string() }), annotations: READ },
    async ({ id }) => reply(brief(id)));

  tool("list_documents", { description: "A project's specs and documents: PRD, architecture, UI spec, plans, guides.", inputSchema: input({ project: key }), annotations: READ },
    async ({ project: k }) => reply(await listDocs(project(which(k)).path)));
  tool("read_document", { description: "The text of one document from list_documents. Long ones come in parts: pass `nextOffset` back as `offset`.", inputSchema: input({ project: key, path: z.string(), offset: z.number().int().min(0).optional() }), annotations: READ },
    async ({ project: k, path: file, offset }) => reply(await readDoc(project(which(k)).path, file, offset)));

  const linkInput = input({ id: z.string(), type: z.string().describe("Relationship read from `id`: blocks, is blocked by, depends on, is depended on by, duplicates, clones, causes, relates to"), target: z.string() });
  tool("link_tickets", { description: "Link two tickets. The other side of the relationship appears automatically.", inputSchema: linkInput, annotations: WRITE },
    async ({ id, type, target }) => { linkTickets(id, type, target, "ai"); return reply(brief(id).links); });
  tool("unlink_tickets", { description: "Remove a link between two tickets.", inputSchema: linkInput, annotations: WRITE },
    async ({ id, type, target }) => { unlinkTickets(id, type, target, "ai"); return reply(brief(id).links); });

  tool("create_ticket", {
    description: "Add a ticket. Search first to avoid duplicates. Put acceptance criteria in `description`. Standard tickets take `epic`; a Sub-task requires `parent`.",
    inputSchema: input({
      project: key, title: z.string(), type: z.string().optional(), priority: z.string().optional(), status: z.string().optional(),
      feature: z.string().optional(), epic: z.string().optional(), parent: z.string().optional(),
      description: z.string().optional().describe("Markdown"), tags, ...jira,
    }),
    annotations: WRITE,
  }, async ({ project: k, reporter, ...fields }) => reply(createTicket(which(k), { ...fields, reporter: reporter ?? "ai" })));

  tool("update_ticket", {
    description: "Change a ticket: status (must be one of the moves get_ticket lists), fields, or add a comment. `tags` replaces the whole list.",
    inputSchema: input({
      id: z.string(), status: z.string().optional(), title: z.string().optional(), type: z.string().optional(), priority: z.string().optional(),
      description: z.string().optional().describe("Markdown"), feature: z.string().optional(), epic: z.string().optional(), parent: z.string().optional(),
      resolution: z.string().optional(), tags, ...jira, sprint: z.number().int().nullable().optional().describe("null moves it to the backlog"), comment: z.string().optional(),
    }),
    annotations: WRITE,
  }, async ({ id, ...patch }) => {
    if (!Object.keys(patch).length) throw new Error("Nothing to change: pass a field, a status or a comment");
    // History only grows and is in the file, so it is left out of the answer.
    return reply({ ...updateTicket(id, { ...patch, author: "ai" }), history: undefined });
  });

  tool("list_sprints", { description: "A project's sprints.", inputSchema: input({ project: key }), annotations: READ },
    async ({ project: k }) => reply(readSprints(project(which(k)).path)));
  tool("create_sprint", { description: "Plan a new sprint. Add tickets to it with update_ticket.", inputSchema: input({ project: key, name: z.string().optional(), goal: z.string().optional(), start: z.string().optional(), end: z.string().optional() }), annotations: WRITE },
    async ({ project: k, ...fields }) => reply(createSprint(which(k), fields)));
  tool("start_sprint", { description: "Start a planned sprint. Only one can be active. Only when the user asks.", inputSchema: input({ project: key, id: z.number().int(), days: z.number().int().positive().optional() }), annotations: WRITE },
    async ({ project: k, id, days }) => { const p = which(k); startSprint(p, id, days); return reply(readSprints(project(p).path)); });
  tool("complete_sprint", { description: "Close the active sprint. Unfinished tickets move to `moveTo`, else to the backlog. Only when the user asks.", inputSchema: input({ project: key, id: z.number().int(), moveTo: z.number().int().optional() }), annotations: WRITE },
    async ({ project: k, id, moveTo }) => reply(completeSprint(which(k), id, moveTo)));

  tool("query", {
    description: `Run one read-only SQL SELECT over all tickets. Tables: ${Object.entries(SCHEMA).map(([t, c]) => `${t}(${c})`).join("; ")}. category is todo, in_progress or done.`,
    inputSchema: input({ sql: z.string() }),
    annotations: READ,
  }, async ({ sql }) => {
    const result = query(sql);
    if ("error" in result) throw new Error(result.error);
    return reply(result);
  });

  server.registerTool("wait_for_changes", {
    description: "Wait until someone else changes a ticket (on the board, by CLI, another agent or a git pull), then say what changed. Returns at once if something already has.",
    inputSchema: input({ timeoutSeconds: z.number().int().min(1).max(600).optional().describe("Default 50") }),
    annotations: READ,
  }, async ({ timeoutSeconds = 50 }) => {
    const deadline = Date.now() + timeoutSeconds * 1000;
    for (collect(); !unread.length && Date.now() < deadline; collect()) await new Promise((r) => setTimeout(r, 500));
    const changes = take();
    return reply(changes.length ? { changes } : { changes, note: "Nothing changed. Call again to keep waiting." });
  });

  collect(); // note how things are now
  watchFiles(collect);
  await server.connect(new StdioServerTransport());
}
