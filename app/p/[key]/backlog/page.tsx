import { loadProject } from "@/lib/project";
import { Backlog } from "../../../components/backlog";

export const dynamic = "force-dynamic";

export default async function BacklogPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { tickets, sprints } = loadProject(key);
  return <Backlog projectKey={key} tickets={tickets.filter((t) => t.type !== "Epic")} sprints={sprints} />;
}
