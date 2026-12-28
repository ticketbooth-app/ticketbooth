import Link from "next/link";
import { rows } from "../../../../core/db.ts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress as Bar } from "@/components/ui/progress";
import { loadProject, type Row } from "@/lib/project";
import { IssueType } from "../../../components/fields";
import { Burndown, type Burn } from "../../../components/burndown";
import { Progress } from "../../../ui";

export const dynamic = "force-dynamic";

export default async function SummaryPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { config, tickets, sprints } = loadProject(key);
  const work = tickets.filter((t) => t.type !== "Epic");
  const open = work.filter((t) => t.category !== "done");
  const count = (field: keyof Row, values: string[]) => values.map((v) => [v, open.filter((t) => t[field] === v).length] as const).filter(([, n]) => n);
  const active = sprints.find((s) => s.state === "active");
  const burn = active ? rows<Burn>("select story_points points, category, resolved from tickets where project = ? and sprint = ? and type != 'Epic'", key, active.id) : [];

  const panel = (title: string, children: React.ReactNode) => (
    <Card size="sm" key={title}>
      <CardHeader><CardTitle className="text-muted-foreground text-xs font-medium">{title}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-2">{children}</CardContent>
    </Card>
  );

  return (
    <div className="flex flex-col gap-4">
      {panel(active ? `Burndown · ${active.name}` : "Burndown", active ? <Burndown sprint={active} tickets={burn} /> : <p className="text-muted-foreground text-xs">Start a sprint from the backlog to see its burndown.</p>)}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-4">
        {([["Open by status", count("status", config.statuses.map((s) => s.name))], ["Open by type", count("type", config.ticketTypes)],
          ["Open by priority", count("priority", config.priorities)], ["Open by severity", count("severity", config.severities)]] as const).map(([title, list]) => panel(title, <>
            {list.map(([name, n]) => (
              <div className="grid grid-cols-[6rem_1fr_2.5rem] items-center gap-2 text-xs" key={name}><span>{name}</span><Bar value={(100 * n) / open.length} className="h-1" aria-label={name} /><b className="text-right tabular-nums">{n}</b></div>
            ))}
            {!list.length && <p className="text-muted-foreground text-xs">Nothing open.</p>}
          </>))}
      </div>
      {panel("Epics", tickets.filter((t) => t.type === "Epic").map((e) => {
        const children = work.filter((t) => t.epic === e.id);
        return (
          <div className="grid grid-cols-[1rem_minmax(0,1fr)_12rem] items-center gap-3" key={e.id}>
            <IssueType type="Epic" /><Link href={`/t/${e.id}`} prefetch={false} className="truncate">{e.title}</Link>
            <Progress done={children.filter((t) => t.category === "done").length} total={children.length} />
          </div>
        );
      }))}
      {sprints.some((s) => s.state === "closed") && panel("Completed sprints", sprints.filter((s) => s.state === "closed").map((s) => <p key={s.id}>{s.name} <span className="text-muted-foreground text-xs">{s.start} to {s.end} · {work.filter((t) => t.sprint === s.id).length} finished</span></p>))}
    </div>
  );
}
