"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CheckCircle, Play, Plus } from "@phosphor-icons/react";
import type { Sprint } from "../../core/store";
import type { Row } from "@/lib/project";
import { addSprint, beginSprint, bulkMove, finishSprint, moveTicket, saveSprint, type Outcome } from "../actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Confirm } from "./confirm";
import { IssueType, Priority, Status } from "./fields";
import { Pick } from "./pick";
import { toast } from "./toast";

const PAGE = 60;

export function Backlog({ projectKey, tickets, sprints }: { projectKey: string; tickets: Row[]; sprints: Sprint[] }) {
  const [busy, start] = useTransition();
  const [drag, setDrag] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<string[]>([]);
  const [last, setLast] = useState("");
  const run = (action: () => Promise<Outcome>) => start(async () => { const { error } = await action(); if (error) toast({ text: error, error: true }); });

  const open = sprints.filter((s) => s.state !== "closed").sort((a, b) => Number(b.state === "active") - Number(a.state === "active") || a.id - b.id);
  const match = (t: Row) => `${t.id} ${t.title} ${t.tags} ${t.feature}`.toLowerCase().includes(q.toLowerCase());
  const backlog = tickets.filter((t) => t.sprint == null && t.category !== "done" && match(t));

  /** Drops the dragged ticket into `list`, above the ticket at `index` (or at the end). */
  function drop(sprint: number | null, list: Row[], index: number) {
    const id = drag;
    setDrag("");
    if (!id || list[index]?.id === id) return;
    const rest = list.filter((t) => t.id !== id);
    const at = list[index] ? rest.findIndex((t) => t.id === list[index].id) : rest.length;
    run(() => moveTicket(id, sprint, rest[at - 1]?.rank ?? null, rest[at]?.rank ?? null));
  }

  /** Click picks one; shift-click picks everything since the previous click in the same list. */
  function pick(id: string, visible: Row[], range: boolean) {
    const ids = visible.map((t) => t.id);
    const [a, b] = [ids.indexOf(last), ids.indexOf(id)];
    const chosen = range && a >= 0 ? ids.slice(Math.min(a, b), Math.max(a, b) + 1) : [id];
    const on = !picked.includes(id);
    setPicked(on ? [...new Set([...picked, ...chosen])] : picked.filter((x) => !chosen.includes(x)));
    setLast(id);
  }

  function movePicked(sprint: number | null) {
    const ids = picked;
    start(async () => {
      const r = await bulkMove(ids, sprint);
      if (r.error) return void toast({ text: r.error, error: true });
      setPicked([]);
      toast({ text: `${ids.length} tickets moved to ${open.find((s) => s.id === sprint)?.name ?? "the backlog"}` });
    });
  }

  const rowsOf = (sprint: number | null, list: Row[], visible = list) => (
    <ul className="divide-border divide-y" onDragOver={(e) => e.preventDefault()} onDrop={() => drop(sprint, list, list.length)}>
      {visible.map((t, i) => (
        <li key={t.id} data-flip={t.id} className="hover:bg-muted/40 relative flex min-w-0 cursor-grab items-center gap-3 rounded-lg px-2 py-2 transition-colors" draggable onDragStart={() => setDrag(t.id)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.stopPropagation(); drop(sprint, list, i); }}>
          <Checkbox checked={picked.includes(t.id)} aria-label={`Select ${t.id}`} onClick={(e) => pick(t.id, visible, e.shiftKey)} />
          <IssueType type={t.type} />
          <Link href={`/t/${t.id}`} prefetch={false} className="text-muted-foreground font-mono text-xs whitespace-nowrap">{t.id}</Link>
          <Link href={`/t/${t.id}`} prefetch={false} className="min-w-0 flex-1 truncate">{t.title}</Link>
          <span className="text-muted-foreground hidden max-w-44 truncate text-xs lg:block">{t.feature}</span>
          <Status name={t.status} category={t.category} />
          <span className="text-muted-foreground w-6 text-center text-xs tabular-nums">{t.story_points ?? "–"}</span>
          <Priority value={t.priority} />
          <Pick size="sm" className="hidden w-28 md:block" value={String(t.sprint ?? "")} aria-label={`Sprint for ${t.id}`}
            onChange={(e) => run(() => moveTicket(t.id, e.target.value ? Number(e.target.value) : null, t.rank - 1, t.rank + 1))}
            options={[["", "Backlog"], ...open.map((s): [string, string] => [String(s.id), s.name])]} />
        </li>
      ))}
      {!list.length && <li className="text-muted-foreground rounded-xl border border-dashed py-6 text-center">Drag tickets here</li>}
    </ul>
  );

  return (
    <div aria-busy={busy} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search backlog" aria-label="Search backlog" />
        <Button variant="outline" onClick={() => run(() => addSprint(projectKey))}><Plus data-icon="inline-start" /> New sprint</Button>
      </div>
      {picked.length > 0 && (
        <div className="bg-popover sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-2xl border px-3 py-2 shadow-lg motion-safe:animate-in motion-safe:slide-in-from-top-2">
          <strong>{picked.length} selected</strong>
          <span className="text-muted-foreground text-xs">Move to</span>
          {open.map((s) => <Button variant="secondary" size="sm" key={s.id} disabled={busy} onClick={() => movePicked(s.id)}>{s.name}</Button>)}
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => movePicked(null)}>Backlog</Button>
          <span className="flex-1" />
          <Button variant="ghost" size="sm" onClick={() => setPicked([])}>Clear</Button>
        </div>
      )}
      {open.map((s) => {
        const list = tickets.filter((t) => t.sprint === s.id);
        const done = list.filter((t) => t.category === "done").length;
        const points = list.reduce((n, t) => n + (t.story_points ?? 0), 0);
        const next = open.find((x) => x.id !== s.id && x.state === "future");
        const save = (field: "name" | "goal" | "start" | "end", value: string) => value !== (s[field] ?? "") && run(() => saveSprint(projectKey, s.id, { [field]: value }));
        return (
          <Card key={s.id} size="sm">
            <CardContent className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input className="w-40 font-semibold" defaultValue={s.name} aria-label="Sprint name" onBlur={(e) => save("name", e.target.value)} />
                <Status name={s.state === "active" ? "Active" : "Planned"} category={s.state === "active" ? "in_progress" : "todo"} />
                <span className="text-muted-foreground text-xs">{done}/{list.length} done · {points} points</span>
                <span className="flex-1" />
                <Input type="date" className="w-36" defaultValue={s.start ?? ""} aria-label="Start date" onBlur={(e) => save("start", e.target.value)} />
                <Input type="date" className="w-36" defaultValue={s.end ?? ""} aria-label="End date" onBlur={(e) => save("end", e.target.value)} />
                {s.state === "active" ? (
                  <Confirm title={`Complete ${s.name}?`} text={`Unfinished tickets move to ${next?.name ?? "the backlog"}.`} action="Complete" onConfirm={() => run(() => finishSprint(projectKey, s.id, next?.id ?? null))}>
                    <Button variant="outline"><CheckCircle data-icon="inline-start" /> Complete sprint</Button>
                  </Confirm>
                ) : (
                  <Button disabled={!list.length || open.some((x) => x.state === "active")} onClick={() => run(() => beginSprint(projectKey, s.id))}><Play data-icon="inline-start" weight="fill" /> Start sprint</Button>
                )}
              </div>
              <Input defaultValue={s.goal ?? ""} placeholder="Sprint goal" aria-label="Sprint goal" onBlur={(e) => save("goal", e.target.value)} />
              {rowsOf(s.id, list, list.filter(match))}
            </CardContent>
          </Card>
        );
      })}
      <Card size="sm">
        <CardContent className="flex flex-col gap-2">
          <div className="flex items-center gap-2"><strong>Backlog</strong><span className="text-muted-foreground text-xs">{backlog.length} open tickets</span></div>
          {rowsOf(null, backlog, backlog.slice(0, limit))}
          {backlog.length > limit && <Button variant="ghost" size="sm" onClick={() => setLimit(limit + PAGE * 3)}>Show more ({backlog.length - limit} left)</Button>}
        </CardContent>
      </Card>
    </div>
  );
}
