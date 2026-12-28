import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { categoryOf } from "../../../../core/config.ts";
import { loadProject } from "@/lib/project";
import { IssueType, Status } from "../../../components/fields";
import { WorkflowEditor } from "../../../components/workflow";

export const dynamic = "force-dynamic";

export default async function WorkflowPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { config } = loadProject(key);
  const chip = (name: string) => <Status key={name} name={name} category={categoryOf(config, name)} />;
  const typesFor = (id: string) => config.ticketTypes.filter((t) => (config.workflowScheme[t] ?? config.workflowScheme["*"]) === id);

  const heading = "font-heading text-sm font-semibold";

  return (
    <div className="flex flex-col gap-4">
      {Object.entries(config.workflows).map(([id, w]) => (
        <section key={id} className="flex flex-col gap-3">
          <h2 className={`${heading} flex items-center gap-2`}>Workflow: {id} {typesFor(id).map((t) => <IssueType key={t} type={t} />)}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["todo", "in_progress", "done"] as const).map((category) => (
              <Card key={category} size="sm">
                <CardHeader><CardTitle className="text-muted-foreground text-xs font-medium">{{ todo: "To do", in_progress: "In progress", done: "Done" }[category]}</CardTitle></CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {config.statuses.filter((s) => s.category === category).map((s) => (
                    <span key={s.name} className="inline-flex items-center gap-1">{chip(s.name)}{w.initial === s.name && <Badge variant="outline">start</Badge>}</span>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
          <Card className="py-0">
            <Table>
              <TableHeader><TableRow><TableHead>Transition</TableHead><TableHead>From</TableHead><TableHead>To</TableHead><TableHead>Rules</TableHead></TableRow></TableHeader>
              <TableBody>
                {w.transitions.map((t) => (
                  <TableRow key={t.name}>
                    <TableCell>{t.name}</TableCell>
                    <TableCell className="whitespace-normal"><span className="flex flex-wrap gap-1">{t.from === "*" ? "Any status" : t.from.map(chip)}</span></TableCell>
                    <TableCell>{chip(t.to)}</TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">{[t.requires?.length && `needs ${t.requires.join(", ")}`, t.blockIfOpenChildren && "blocked while children are open", t.resolution && `resolves as ${t.resolution}`, t.assign && `assigns ${t.assign}`].filter(Boolean).join(" · ") || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </section>
      ))}
      <h2 className={`${heading} mt-4`}>Configuration</h2>
      <p className="text-muted-foreground text-xs">
        This is the project&apos;s <code>.ticketbooth/config.json</code>. A transition takes <code>name</code>, <code>from</code> (a list, or <code>&quot;*&quot;</code>), <code>to</code>, and optionally
        <code> requires</code>, <code>blockIfOpenChildren</code>, <code>resolution</code> and <code>assign</code>. <code>workflowScheme</code> gives a ticket type its own workflow. Board columns and limits are under <code>board</code>.
      </p>
      <WorkflowEditor projectKey={key} text={JSON.stringify(config, null, 2)} key={JSON.stringify(config)} />
    </div>
  );
}
