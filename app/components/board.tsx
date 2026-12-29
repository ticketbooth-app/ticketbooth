"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { Lock, MagnifyingGlass, Plus } from "@phosphor-icons/react";
import { categoryOf, transitionsFrom, workflowFor, type Config } from "../../core/config";
import type { Row } from "@/lib/project";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import { newTicket, patchTicket } from "../actions";
import { Pick } from "./pick";
import { toast } from "./toast";
import { IssueType, Priority, Severity, Status } from "./fields";

const PER_COLUMN = 50;

export function Board({ tickets, config, epics, projectKey, sprint, blockers }: { blockers: Record<string, string[]>; tickets: Row[]; config: Config; epics: Record<string, string>; projectKey: string; sprint?: number }) {
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const [hover, setHover] = useState("");
  const [items, move] = useOptimistic(tickets, (all, m: { id: string; status: string }) => all.map((t) => (t.id === m.id ? { ...t, status: m.status } : t)));
  const [, start] = useTransition();
  const [drag, setDrag] = useState<Row | null>(null);
  const [q, setQ] = useState("");
  const [epic, setEpic] = useState("");
  const [type, setType] = useState("");
  const [more, setMore] = useState<string[]>([]);
  const [lanes, setLanes] = useState(false);

  const shown = items.filter((t) => (!epic || t.epic === epic) && (!type || t.type === type) && `${t.id} ${t.title} ${t.tags}`.toLowerCase().includes(q.toLowerCase()));
  /** The status a drop on this column would move to, if the workflow allows one. */
  const target = (column: Config["board"]["columns"][number], t: Row | null) =>
    t ? column.statuses.find((s) => transitionsFrom(config, t.type, t.status).some((x) => x.to === s)) : undefined;

  function drop(column: Config["board"]["columns"][number]) {
    const t = drag;
    setDrag(null);
    setHover("");
    if (!t || column.statuses.includes(t.status)) return;
    const status = target(column, t);
    if (!status) return void toast({ text: `The workflow does not allow ${t.status} → ${column.name}`, error: true });
    const rule = transitionsFrom(config, t.type, t.status).find((x) => x.to === status);
    const comment = rule?.requires?.includes("comment") ? window.prompt(`Comment for "${rule.name}"`) ?? undefined : undefined;
    start(async () => {
      move({ id: t.id, status });
      const r = await patchTicket(t.id, { status, comment });
      if (r.error) return void toast({ text: r.error, error: true });
      // Undo is offered only when the workflow allows the way back.
      const back = transitionsFrom(config, t.type, status).some((x) => x.to === t.status);
      toast({
        text: `${t.id} moved to ${status}`,
        undo: back ? () => void patchTicket(t.id, { status: t.status }).then((u) => u.error && toast({ text: u.error, error: true })) : undefined,
      });
    });
  }

  const columns = config.board.columns.filter((c) => c.name !== "Backlog" || items.some((t) => c.statuses.includes(t.status)));
  const laneList: [string, string, Row[]][] = lanes
    ? [...Object.entries(epics).map(([id, title]): [string, string, Row[]] => [id, title, shown.filter((t) => t.epic === id)]),
      ["none", "No epic", shown.filter((t) => !t.epic || !epics[t.epic])] as [string, string, Row[]]].filter(([, , l]) => l.length)
    : [["all", "", shown]];

  const card = (t: Row) => (
    <Link key={t.id} data-flip={t.id} href={`/t/${t.id}`} prefetch={false} draggable
      className={cn("ticket relative rounded-xl motion-safe:animate-in motion-safe:fade-in fill-mode-backwards block cursor-grab transition-all duration-200 motion-safe:hover:-translate-y-0.5", drag?.id === t.id && "scale-[0.98] opacity-40")}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return; // still opens the full page in a new tab
        e.preventDefault();
        const query = new URLSearchParams(window.location.search);
        query.set("ticket", t.id);
        router.push(`?${query}`, { scroll: false });
      }}
      onDragStart={() => setDrag(t)} onDragEnd={() => { setDrag(null); setHover(""); }}>
      <Card size="sm" className="hover:ring-foreground/20 py-3">
        <CardContent className="flex flex-col gap-2 px-3 wrap-anywhere">
          <span className="leading-snug">{t.title}</span>
          {!lanes && t.epic && epics[t.epic] && <span className="text-muted-foreground truncate text-xs">{epics[t.epic]}</span>}
          {t.tags && (
            <span className="flex flex-wrap gap-1">
              {t.tags.split(", ").map((tag, i) => <Badge key={i} variant="outline" className="max-w-full" title={tag}><span className="truncate">{tag}</span></Badge>)}
            </span>
          )}
          <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1"><IssueType type={t.type} size={13} /> {t.type}</span>
            <span className="font-mono text-[11px]">{t.id}</span>
            {(t.status === "Blocked" || t.status === "Won't Do") && <Status name={t.status} category={categoryOf(config, t.status)} />}
            {blockers[t.id] && <Badge variant="destructive" title={`Waiting for ${blockers[t.id].join(", ")}`}><Lock /> Blocked by {blockers[t.id][0]}{blockers[t.id].length > 1 && ` +${blockers[t.id].length - 1}`}</Badge>}
            <span className="flex-1" />
            {t.type === "Bug" && <Severity value={t.severity} />}
            {t.story_points != null && <Badge variant="secondary">{t.story_points}</Badge>}
            {t.priority !== "Medium" && <Priority value={t.priority} size={14} />}
          </span>
        </CardContent>
      </Card>
    </Link>
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <InputGroup className="max-w-xs min-w-52 flex-1">
          <InputGroupAddon><MagnifyingGlass /></InputGroupAddon>
          <InputGroupInput type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this board" aria-label="Search this board" />
        </InputGroup>
        <Pick value={epic} onChange={(e) => setEpic(e.target.value)} aria-label="Epic" className="max-w-56" options={[["", "All epics"], ...Object.entries(epics)]} />
        <Pick value={type} onChange={(e) => setType(e.target.value)} aria-label="Type" options={[["", "All types"], ...[...new Set(tickets.map((t) => t.type))]]} />
        <Toggle pressed={lanes} onPressedChange={setLanes}>Group by epic</Toggle>
      </div>
      {laneList.map(([lane, title, inLane]) => (
        <div key={lane}>
          {lanes && <h2 className="font-heading mt-6 mb-2 flex items-center gap-2 text-sm font-semibold"><IssueType type="Epic" size={14} /> {title} <span className="text-muted-foreground text-xs">{inLane.length}</span></h2>}
          <div className="grid auto-cols-[minmax(16rem,1fr)] grid-flow-col gap-3 overflow-x-auto p-0.5 pb-3">
            {columns.map((c) => {
              const list = inLane.filter((t) => c.statuses.includes(t.status));
              const cell = `${lane}/${c.name}`;
              const limit = lanes ? 10 : PER_COLUMN;
              const over = !!c.limit && items.filter((t) => c.statuses.includes(t.status)).length > c.limit;
              const allowed = drag && !c.statuses.includes(drag.status) ? !!target(c, drag) : null;
              const category = categoryOf(config, c.statuses[0]);
              return (
                <section key={c.name} aria-label={c.name}
                  className={cn("bg-lane flex min-w-0 flex-col gap-3.5 rounded-xl p-2.5 transition-colors", !lanes && "min-h-60",
                    over && "bg-warning/10", allowed === false && "opacity-45", allowed && "ring-info/50 ring-1", drag && hover === cell && allowed && "bg-info/10")}
                  onDragOver={(e) => { e.preventDefault(); if (hover !== cell) setHover(cell); }} onDrop={() => drop(c)}>
                  <h2 className="text-muted-foreground flex items-center gap-2 px-1.5 py-1 text-xs font-medium">
                    <span className={cn("size-1.5 rounded-full", category === "done" ? "bg-success" : category === "in_progress" ? "bg-info" : "bg-muted-foreground")} />
                    {c.name}<span>{list.length}{c.limit ? ` / max ${c.limit}` : ""}</span>
                  </h2>
                  {(more.includes(cell) ? list : list.slice(0, limit)).map(card)}
                  {!lanes && c.statuses.includes(workflowFor(config, "Task").initial) && (adding ? (
                    <form onSubmit={(e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const title = String(new FormData(form).get("title")).trim();
                      if (!title) return;
                      form.reset();
                      start(async () => {
                        const r = await newTicket(projectKey, { title, type: "Task", sprint, epic: epic || undefined });
                        toast(r.error ? { text: r.error, error: true } : { text: `${r.id} created` });
                      });
                    }}>
                      <Input name="title" autoFocus placeholder="What needs to be done?" aria-label="New task summary" autoComplete="off"
                        onKeyDown={(e) => e.key === "Escape" && setAdding(false)} onBlur={(e) => !e.target.value && setAdding(false)} />
                    </form>
                  ) : <Button variant="ghost" size="sm" className="text-muted-foreground justify-start" onClick={() => setAdding(true)}><Plus data-icon="inline-start" /> Add task</Button>)}
                  {!more.includes(cell) && list.length > limit && <Button variant="ghost" size="sm" onClick={() => setMore([...more, cell])}>Show {list.length - limit} more</Button>}
                </section>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}
