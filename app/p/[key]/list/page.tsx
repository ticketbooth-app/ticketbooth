import { loadProject } from "@/lib/project";
import { TicketList } from "../../../components/list";

export const dynamic = "force-dynamic";

export default async function ListPage({ params }: { params: Promise<{ key: string }> }) {
  const { tickets } = loadProject((await params).key);
  return <TicketList tickets={tickets} />;
}
