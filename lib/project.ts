import { notFound } from "next/navigation";
import { rows } from "../core/db.ts";
import { projects, readSprints } from "../core/store.ts";

export type Row = {
  id: string; type: string; title: string; status: string; category: string; priority: string; severity: string; feature: string;
  epic: string | null; parent: string | null; sprint: number | null; story_points: number | null; rank: number; assignee: string | null; tags: string; updated: string;
};

export function loadProject(key: string) {
  const found = projects().find((p) => p.config.project.key === key);
  if (!found) notFound();
  const tickets = rows<Row>(
    `select id, type, title, status, category, priority, severity, feature, epic, parent, sprint, story_points, rank, assignee, tags, updated
     from tickets where project = ? order by rank, id`,
    key,
  );
  return { ...found, tickets, sprints: readSprints(found.path) };
}
