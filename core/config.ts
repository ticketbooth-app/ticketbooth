export type Category = "todo" | "in_progress" | "done";
export type Transition = {
  name: string;
  from: string[] | "*"; // "*" is a global transition
  to: string;
  requires?: string[]; // validator: fields that must be filled, or "comment"
  blockIfOpenChildren?: boolean; // condition
  resolution?: string; // post function
  assign?: string; // post function
};
export type Workflow = { initial: string; transitions: Transition[] };
export type Config = {
  version: 2;
  project: { key: string; name: string; type: string; stage: string; next: string; notes: string };
  ticketTypes: string[];
  hierarchy: string[][]; // [epic level, standard level, sub-task level]
  priorities: string[];
  severities: string[];
  resolutions: string[];
  linkTypes: string[];
  statuses: { name: string; category: Category }[];
  workflows: Record<string, Workflow>;
  workflowScheme: Record<string, string>; // ticket type -> workflow, "*" for the rest
  board: { columns: { name: string; statuses: string[]; limit?: number }[] };
  autoEpic: boolean;
};

/** Jira's relationships, each with the wording seen from the other ticket. */
const PAIRS = [["blocks", "is blocked by"], ["depends on", "is depended on by"], ["duplicates", "is duplicated by"], ["clones", "is cloned by"], ["causes", "is caused by"], ["relates to", "relates to"]];
export const inverseLink = (type: string) => {
  const pair = PAIRS.find((p) => p.includes(type));
  return pair ? (pair[0] === type ? pair[1] : pair[0]) : type;
};
const OLD_LINKS = ["blocks", "is blocked by", "relates to", "duplicates"];

export const KEY = /^[A-Z][A-Z0-9]{0,11}$/;
export const STAGES = ["Building", "Launch prep", "Live", "Paused", "Dropped"];

const softwareWorkflow = (): Workflow => ({
  initial: "To Do",
  transitions: [
    { name: "Move to backlog", from: ["To Do", "Won't Do"], to: "Backlog" },
    { name: "To do", from: ["Backlog", "In Progress", "Blocked", "Done", "Won't Do"], to: "To Do" },
    { name: "Start progress", from: ["To Do", "Blocked", "In Review", "Done"], to: "In Progress" },
    { name: "Block", from: ["In Progress"], to: "Blocked" },
    { name: "Send to review", from: ["In Progress"], to: "In Review" },
    { name: "Done", from: ["To Do", "In Progress", "In Review"], to: "Done", blockIfOpenChildren: true },
    { name: "Won't do", from: ["Backlog", "To Do", "Blocked"], to: "Won't Do", resolution: "Won't Do" },
  ],
});

export function defaultConfig(project: Partial<Config["project"]> & { key: string; name: string }): Config {
  return {
    version: 2,
    // A key set to undefined must not override its default.
    project: { type: "App", stage: "Building", next: "", notes: "", ...(Object.fromEntries(Object.entries(project).filter(([, v]) => v !== undefined)) as typeof project) },
    ticketTypes: ["Epic", "Story", "Task", "Bug", "Spike", "Sub-task"],
    hierarchy: [["Epic"], ["Story", "Task", "Bug", "Spike"], ["Sub-task"]],
    priorities: ["Highest", "High", "Medium", "Low", "Lowest"],
    severities: ["Critical", "Major", "Moderate", "Minor"],
    resolutions: ["Done", "Won't Do", "Duplicate", "Cannot Reproduce"],
    linkTypes: [...new Set(PAIRS.flat())],
    statuses: [
      { name: "Backlog", category: "todo" },
      { name: "To Do", category: "todo" },
      { name: "In Progress", category: "in_progress" },
      { name: "Blocked", category: "in_progress" },
      { name: "In Review", category: "in_progress" },
      { name: "Done", category: "done" },
      { name: "Won't Do", category: "done" },
    ],
    workflows: { software: softwareWorkflow() },
    workflowScheme: { "*": "software" },
    board: {
      columns: [
        { name: "Backlog", statuses: ["Backlog"] },
        { name: "To Do", statuses: ["To Do"] },
        { name: "In Progress", statuses: ["In Progress", "Blocked"] },
        { name: "In Review", statuses: ["In Review"] },
        { name: "Done", statuses: ["Done", "Won't Do"] },
      ],
    },
    autoEpic: true,
  };
}

/** Fills in what an older config.json lacks. */
export function upgradeConfig(saved: Record<string, unknown>): Config {
  const old = saved.workflow as { initial: string; transitions: Record<string, string[]>; autoEpic?: boolean } | undefined;
  const base = defaultConfig(saved.project as Config["project"]);
  const merged = { ...base, ...saved, project: base.project, version: 2 } as Config & { workflow?: unknown };
  if (!saved.workflows && old) {
    // v1 listed targets per status; v2 lists transitions.
    const byTarget = new Map<string, string[]>();
    for (const [from, targets] of Object.entries(old.transitions))
      for (const to of targets) byTarget.set(to, [...(byTarget.get(to) ?? []), from]);
    merged.workflows = { software: { initial: old.initial, transitions: [...byTarget].map(([to, from]) => ({ name: to, from, to })) } };
    merged.autoEpic = old.autoEpic ?? true;
  }
  // A list nobody edited gets the newer relationships.
  if (JSON.stringify(merged.linkTypes) === JSON.stringify(OLD_LINKS)) merged.linkTypes = base.linkTypes;
  delete merged.workflow;
  return merged;
}

export function validateConfig(c: Config) {
  const fail = (message: string) => { throw new Error(`config.json: ${message}`); };
  if (!c.project?.key || !c.project.name) fail("project.key and project.name are required");
  // The key becomes part of file names and web addresses.
  if (!KEY.test(c.project.key)) fail("project.key must be 1 to 12 capital letters or digits, starting with a letter");
  for (const k of ["ticketTypes", "priorities", "severities", "resolutions", "linkTypes", "statuses"] as const)
    if (!Array.isArray(c[k]) || !c[k].length) fail(`${k} must be a non-empty list`);
  const names = c.statuses.map((s) => s.name);
  if (new Set(names).size !== names.length) fail("status names must be unique");
  for (const s of c.statuses) if (!["todo", "in_progress", "done"].includes(s.category)) fail(`status "${s.name}" needs a category: todo, in_progress or done`);
  const status = (name: string, where: string) => { if (!names.includes(name)) fail(`${where} uses unknown status "${name}"`); };
  for (const [id, w] of Object.entries(c.workflows ?? {})) {
    status(w.initial, `workflow "${id}"`);
    for (const t of w.transitions ?? []) {
      if (!t.name) fail(`a transition in "${id}" has no name`);
      status(t.to, `transition "${t.name}"`);
      if (t.from !== "*") for (const f of t.from) status(f, `transition "${t.name}"`);
      if (t.resolution && !c.resolutions.includes(t.resolution)) fail(`transition "${t.name}" sets unknown resolution "${t.resolution}"`);
    }
  }
  if (!c.workflowScheme?.["*"]) fail('workflowScheme needs a "*" entry');
  for (const id of Object.values(c.workflowScheme)) if (!c.workflows[id]) fail(`workflowScheme names unknown workflow "${id}"`);
  if (!Array.isArray(c.hierarchy) || c.hierarchy.length !== 3) fail("hierarchy needs three levels: epics, standard, sub-tasks");
  for (const t of c.ticketTypes) if (c.hierarchy.filter((level) => level.includes(t)).length !== 1) fail(`type "${t}" must be in exactly one hierarchy level`);
  for (const col of c.board?.columns ?? []) for (const s of col.statuses) status(s, `board column "${col.name}"`);
}

export const level = (c: Config, type: string) => c.hierarchy.findIndex((l) => l.includes(type));
export const workflowFor = (c: Config, type: string) => c.workflows[c.workflowScheme[type] ?? c.workflowScheme["*"]];
export const transitionsFrom = (c: Config, type: string, status: string) =>
  workflowFor(c, type).transitions.filter((t) => t.to !== status && (t.from === "*" || t.from.includes(status)));
export const categoryOf = (c: Config, status: string): Category => c.statuses.find((s) => s.name === status)?.category ?? "todo";
export const firstIn = (c: Config, category: Category, preferred: string) =>
  c.statuses.find((s) => s.name === preferred && s.category === category)?.name ?? c.statuses.find((s) => s.category === category)!.name;
