import Link from "next/link";
import { openBlockers } from "../../../core/db.ts";
import { loadProject } from "@/lib/project";
import { Board } from "../../components/board";
import { Drawer } from "../../components/drawer";
import { IssueBody, loadIssue } from "../../components/issue";

export const dynamic = "force-dynamic";

export default async function BoardPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ view?: string; ticket?: string }> }) {
  const { key } = await params;
  const { view, ticket } = await searchParams;
  const issue = ticket ? loadIssue(ticket) : null;
  const { config, tickets, sprints } = loadProject(key);
  const active = sprints.find((s) => s.state === "active");
  const sprintOnly = !!active && view !== "all";
  const work = tickets.filter((t) => t.type !== "Epic" && (!sprintOnly || t.sprint === active.id));
  return (
    <>
      <div className="text-muted-foreground mb-3 flex flex-wrap items-baseline gap-2 text-xs">
        {active ? (
          <>
            <strong className="text-foreground text-sm">{sprintOnly ? active.name : "All tickets"}</strong>
            {sprintOnly && <span>{active.goal} {active.end && `· ends ${active.end}`}</span>}
            <span className="flex-1" />
            <Link href={sprintOnly ? "?view=all" : "?"} className="underline underline-offset-4">{sprintOnly ? "Show all tickets" : `Show ${active.name}`}</Link>
          </>
        ) : (
          <span>No active sprint, so every ticket is shown. <Link href={`/p/${key}/backlog`} className="underline underline-offset-4">Start one from the backlog.</Link></span>
        )}
      </div>
      <Board blockers={openBlockers(key)} tickets={work} config={config} projectKey={key} sprint={sprintOnly ? active.id : undefined}
        epics={Object.fromEntries(tickets.filter((t) => t.type === "Epic").map((t) => [t.id, t.title]))} />
      {issue && issue.key === key && <Drawer id={issue.ticket.id}><IssueBody issue={issue} stacked /></Drawer>}
    </>
  );
}
