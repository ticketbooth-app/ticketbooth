"use client";

import Link from "next/link";
import { useState } from "react";
import type { Row } from "@/lib/project";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Toggle } from "@/components/ui/toggle";
import { IssueType, Priority, Severity, Status } from "./fields";
import { Pick } from "./pick";

const PAGE = 100;
const FILTERS = ["type", "status", "priority", "severity", "feature"] as const;

export function TicketList({ tickets }: { tickets: Row[] }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Partial<Record<(typeof FILTERS)[number], string>>>({});
  const [sort, setSort] = useState<{ key: keyof Row; dir: number }>({ key: "rank", dir: 1 });
  const [limit, setLimit] = useState(PAGE);
  const [tree, setTree] = useState(true);
  const [closed, setClosed] = useState<string[]>([]);

  const shown = tickets
    .filter((t) => FILTERS.every((f) => !filter[f] || t[f] === filter[f]) && `${t.id} ${t.title} ${t.tags}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sort.dir * String(a[sort.key] ?? "").localeCompare(String(b[sort.key] ?? ""), undefined, { numeric: true }));

  // In tree view each ticket follows its epic or parent, indented like Jira's hierarchy.
  const above = (t: Row) => t.parent ?? t.epic;
  const nested: [Row, number, boolean][] = [];
  if (tree) {
    const ids = new Set(shown.map((t) => t.id));
    const add = (t: Row, depth: number) => {
      const children = shown.filter((c) => above(c) === t.id);
      nested.push([t, depth, children.length > 0]);
      if (!closed.includes(t.id)) children.forEach((c) => add(c, depth + 1));
    };
    shown.filter((t) => !above(t) || !ids.has(above(t)!)).forEach((t) => add(t, 0));
  }
  const view: [Row, number, boolean][] = tree ? nested : shown.map((t) => [t, 0, false]);

  const head = (key: keyof Row, label: string) => (
    <TableHead aria-sort={sort.key === key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
      <Button variant="ghost" size="xs" className="-ml-2.5" onClick={() => setSort({ key, dir: sort.key === key ? -sort.dir : 1 })}>{label}{sort.key === key && (sort.dir > 0 ? " ↑" : " ↓")}</Button>
    </TableHead>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tickets" aria-label="Search tickets" />
        {FILTERS.map((f) => (
          <Pick key={f} value={filter[f] ?? ""} aria-label={f} className="max-w-48" onChange={(e) => setFilter({ ...filter, [f]: e.target.value })}
            options={[["", `Any ${f}`], ...[...new Set(tickets.map((t) => t[f]))].sort()]} />
        ))}
        <Toggle pressed={tree} onPressedChange={setTree}>Hierarchy</Toggle>
      </div>
      <p className="text-muted-foreground text-xs">{shown.length} tickets</p>
      <Card className="py-0">
        <Table>
          <TableHeader><TableRow>{head("type", "Type")}{head("id", "Key")}{head("title", "Summary")}{head("status", "Status")}{head("priority", "Priority")}{head("severity", "Severity")}{head("story_points", "Points")}{head("assignee", "Assignee")}{head("updated", "Updated")}</TableRow></TableHeader>
          <TableBody>
            {view.slice(0, limit).map(([t, depth, open]) => (
              <TableRow key={t.id}>
                <TableCell><IssueType type={t.type} /></TableCell>
                <TableCell><Link href={`/t/${t.id}`} prefetch={false} className="text-muted-foreground font-mono text-xs">{t.id}</Link></TableCell>
                <TableCell className="min-w-72 whitespace-normal" style={{ paddingLeft: 10 + depth * 22 }}>
                  {tree && (open
                    ? <button className="text-muted-foreground mr-1 inline-block w-4" aria-expanded={!closed.includes(t.id)} aria-label={`Toggle ${t.id}`} onClick={() => setClosed(closed.includes(t.id) ? closed.filter((x) => x !== t.id) : [...closed, t.id])}>{closed.includes(t.id) ? "▸" : "▾"}</button>
                    : <span className="mr-1 inline-block w-4" />)}
                  <Link href={`/t/${t.id}`} prefetch={false}>{t.title}</Link>
                </TableCell>
                <TableCell><Status name={t.status} category={t.category} /></TableCell>
                <TableCell><Priority value={t.priority} /></TableCell>
                <TableCell><Severity value={t.severity} /></TableCell>
                <TableCell>{t.story_points ?? "–"}</TableCell>
                <TableCell>{t.assignee ?? "–"}</TableCell>
                <TableCell className="text-muted-foreground">{t.updated.slice(0, 10)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      {view.length > limit && <Button variant="ghost" onClick={() => setLimit(limit + PAGE * 3)}>Show more</Button>}
    </div>
  );
}
