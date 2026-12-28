import Link from "next/link";
import { CaretRight, FilePdf, FileText } from "@phosphor-icons/react/ssr";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { STAGES } from "../../../../core/config.ts";
import { cards, git } from "@/lib/data";
import { DOC_ORDER, listDocs, projectInfo } from "@/lib/info";
import { loadProject } from "@/lib/project";
import { scope } from "../../../../core/store.ts";
import { ProjectForm } from "../../../components/project-forms";
import { TechRow } from "../../../components/tech";

export const dynamic = "force-dynamic";

export default async function InfoPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { path: dir, config, tickets, sprints } = loadProject(key);
  const [[p], info, docs, log] = await Promise.all([cards(key), projectInfo(dir), listDocs(dir), git(dir, "log", "-10", "--format=%as%x09%h%x09%s")]);
  const work = tickets.filter((t) => t.type !== "Epic");
  const facts: [string, string][] = [
    ["Key", key], ["Type", p.type], ["Stage", p.stage], ...info.facts,
    ["Tickets", `${work.filter((t) => t.category !== "done").length} open of ${work.length}`],
    ["Epics", String(tickets.length - work.length)],
    ["Active sprint", sprints.find((s) => s.state === "active")?.name ?? "None"],
    ["Folder", dir],
  ];
  const kinds = DOC_ORDER.filter((k) => docs.some((d) => d.kind === k));
  const link = (d: string) => `/p/${key}/doc?path=${encodeURIComponent(d)}`;

  const panel = (title: React.ReactNode, children: React.ReactNode) => (
    <Card size="sm">
      <CardHeader><CardTitle className="text-muted-foreground text-xs font-medium">{title}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-2">{children}</CardContent>
    </Card>
  );

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-4">
        {panel("About", <>
          <p>{info.description ?? <span className="text-muted-foreground">No description found in the README or manifest.</span>}</p>
          <TechRow stack={p.stack} platforms={p.platforms} labels />
        </>)}
        <h2 className="font-heading text-sm font-semibold">Documents <span className="text-muted-foreground text-xs">{docs.length}</span></h2>
        {!docs.length && <p className="text-muted-foreground">No documents found in this project.</p>}
        {kinds.map((kind) => {
          const list = docs.filter((d) => d.kind === kind);
          return (
            <Card size="sm" key={kind}>
              <CardContent>
                <Collapsible defaultOpen={["PRD", "Architecture", "UI spec"].includes(kind)}>
                  <CollapsibleTrigger className="group flex w-full items-center gap-2 font-medium">
                    <CaretRight className="transition-transform group-data-[state=open]:rotate-90" />{kind} <span className="text-muted-foreground text-xs">{list.length}</span>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pt-2">
                    {list.map((d) => (
                      <Link key={d.path} href={link(d.path)} prefetch={false} className="hover:bg-muted/50 flex min-w-0 items-center gap-3 rounded-lg px-2 py-1.5">
                        {d.path.endsWith(".pdf") ? <FilePdf size={18} weight="duotone" /> : <FileText size={18} weight="duotone" />}
                        <span className="min-w-0 flex-1 truncate">{d.path}</span>
                        <span className="text-muted-foreground text-xs">{Math.max(1, Math.round(d.size / 1024))} KB</span>
                      </Link>
                    ))}
                  </CollapsibleContent>
                </Collapsible>
              </CardContent>
            </Card>
          );
        })}
        {log && panel("Recent commits", (
          <Table><TableBody>
            {log.split("\n").map((line) => {
              const [date, hash, ...subject] = line.split("\t");
              return <TableRow key={hash}><TableCell className="text-muted-foreground">{date}</TableCell><TableCell className="font-mono text-xs">{hash}</TableCell><TableCell className="whitespace-normal">{subject.join("\t")}</TableCell></TableRow>;
            })}
          </TableBody></Table>
        ))}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {panel("Details", (
          <dl className="flex flex-col gap-1.5">{facts.map(([k, v]) => <div key={k} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2"><dt className="text-muted-foreground">{k}</dt><dd className="wrap-anywhere">{v}</dd></div>)}</dl>
        ))}
        <ProjectForm fixed={scope().length > 0} projectKey={key} stages={STAGES} stage={config.project.stage} next={config.project.next} notes={config.project.notes} />
        {info.dependencies.length > 0 && panel(`Dependencies · ${info.dependencies.length}`, (
          <div className="flex flex-wrap gap-1.5">{info.dependencies.map((d) => <Badge key={d} variant="secondary" className="font-mono">{d}</Badge>)}</div>
        ))}
      </div>
    </div>
  );
}
