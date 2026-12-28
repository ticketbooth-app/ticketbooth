import { cards } from "@/lib/data";
import { loadProject } from "@/lib/project";
import { CreateTicket } from "../../components/create";
import { Tabs } from "../../components/tabs";
import { TechRow } from "../../components/tech";
import { ProjectProgress } from "../../components/project-progress";
import { AppIcon } from "../../ui";

export const dynamic = "force-dynamic";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { config, tickets, sprints } = loadProject(key);
  const [p] = await cards(key);
  return (
    <>
      <header className="mb-5 flex flex-wrap items-center gap-4">
        <AppIcon id={p.key} type={p.type} icon={p.icon} size={48} />
        <div className="min-w-40 flex-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{p.name}</h1>
          <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-xs">{p.key} · {p.type}<TechRow stack={p.stack} platforms={p.platforms} labels /></div>
        </div>
        <ProjectProgress done={p.done} total={p.total} active={tickets.filter((t) => t.type !== "Epic" && t.category === "in_progress").length} />
        <CreateTicket projectKey={key} types={config.ticketTypes} priorities={config.priorities} severities={config.severities}
          epics={tickets.filter((t) => t.type === "Epic").map(({ id, title, feature }) => ({ id, title, feature }))}
          sprints={sprints.filter((s) => s.state !== "closed")} />
      </header>
      <Tabs base={`/p/${key}`} />
      {children}
    </>
  );
}
