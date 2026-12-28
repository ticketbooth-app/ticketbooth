import { level } from "../../core/config.ts";
import { linksOf, rows } from "../../core/db.ts";
import { locate, readSprints, readTicketFile } from "../../core/store.ts";
import { cn } from "@/lib/utils";
import { ChildIssues } from "./children";
import { LinkedIssues } from "./links";
import { TicketView } from "./ticket";

/** Everything a ticket screen needs, shared by the full page and the side panel. */
export function loadIssue(id: string) {
  let hit: ReturnType<typeof locate>;
  try {
    hit = locate(id);
  } catch {
    return null;
  }
  const ticket = readTicketFile(hit.file);
  const { config, path: dir } = hit.project;
  const key = config.project.key;
  const epics = rows<{ id: string; title: string }>("select id, title from tickets where project = ? and type = 'Epic' order by rank", key);
  const children = rows<{ id: string; type: string; title: string; status: string; category: string }>(
    `select id, type, title, status, category from tickets where project = ? and ${ticket.type === "Epic" ? "epic" : "parent"} = ? order by rank`, key, ticket.id);
  const depth = level(config, ticket.type);
  const parents = depth === 2 ? rows<{ id: string; title: string; type: string }>("select id, title, type from tickets where project = ? order by rank", key).filter((t) => level(config, t.type) === 1) : [];
  return { ticket, config, key, depth, children, links: linksOf(ticket.id), props: { ticket, config, sprints: readSprints(dir), epics, parents } };
}

export function IssueBody({ issue, stacked }: { issue: NonNullable<ReturnType<typeof loadIssue>>; stacked?: boolean }) {
  const { ticket, config, key, depth, children, links, props } = issue;
  return (
    <div className={cn("grid max-w-6xl grid-cols-1 gap-8", !stacked && "lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12")}>
      <div className="flex min-w-0 flex-col gap-6">
        <TicketView key={`m${ticket.id}`} {...props} section="main" />
        {depth < 2 && <ChildIssues key={ticket.id} projectKey={key} parentId={ticket.id} depth={depth} feature={ticket.feature} types={config.hierarchy[depth + 1]} items={children} />}
        <LinkedIssues key={`l${ticket.id}`} ticketId={ticket.id} types={config.linkTypes} items={links} />
      </div>
      <aside className="min-w-0"><TicketView key={`s${ticket.id}`} {...props} section="side" /></aside>
    </div>
  );
}
