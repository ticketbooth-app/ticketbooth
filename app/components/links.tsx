"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Linked } from "../../core/db";
import { findLinkTargets, linkTicket, unlinkTicket } from "../actions";
import { IssueType, Status } from "./fields";
import { Pick } from "./pick";
import { toast } from "./toast";

type Hit = { id: string; title: string; type: string };

/** Jira's "linked work items": pick a relationship, find a ticket, link it. */
export function LinkedIssues({ ticketId, types, items }: { ticketId: string; types: string[]; items: Linked[] }) {
  const [type, setType] = useState(types.includes("is blocked by") ? "is blocked by" : types[0]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, start] = useTransition();

  useEffect(() => {
    let stale = false;
    const wait = setTimeout(async () => {
      const found = q.trim().length > 1 ? await findLinkTargets(ticketId, q.trim()) : [];
      if (!stale) setHits(found);
    }, 150);
    return () => { stale = true; clearTimeout(wait); };
  }, [q, ticketId]);

  const link = (target: string) => start(async () => {
    const r = await linkTicket(ticketId, type, target);
    if (r.error) return void toast({ text: r.error, error: true });
    setQ("");
    setHits([]);
  });
  const groups = [...new Set(items.map((i) => i.type))];

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-sm font-semibold">Linked issues</h2>
      {groups.map((group) => (
        <div key={group} className="flex flex-col gap-1">
          <h3 className="text-muted-foreground text-xs capitalize">{group}</h3>
          <ul className="divide-border divide-y rounded-lg border">
            {items.filter((i) => i.type === group).map((i) => (
              <li key={i.id} className="group hover:bg-muted/50 flex items-center gap-3 px-3 py-1.5">
                <IssueType type={i.kind} />
                <Link href={`/t/${i.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="text-muted-foreground font-mono text-xs whitespace-nowrap">{i.id}</span>
                  <span className="truncate">{i.title}</span>
                </Link>
                <Status name={i.status} category={i.category} />
                <Button variant="ghost" size="icon-xs" disabled={busy} aria-label={`Unlink ${i.id}`} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() => start(async () => { const r = await unlinkTicket(ticketId, i.type, i.id); if (r.error) toast({ text: r.error, error: true }); })}><X /></Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const target = hits[0]?.id ?? q.trim(); if (target) link(target); }}>
        <Pick value={type} onChange={(e) => setType(e.target.value)} aria-label="Relationship" options={types} className="shrink-0" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by summary or ID to link" aria-label="Ticket to link" autoComplete="off" />
        <Button variant="outline" disabled={busy || !q.trim()}>Link</Button>
      </form>
      {hits.length > 0 && (
        <ul className="bg-popover flex flex-col rounded-lg border p-1 shadow-md">
          {hits.map((h) => (
            <li key={h.id}>
              <Button variant="ghost" className="w-full justify-start gap-3" disabled={busy} onClick={() => link(h.id)}>
                <IssueType type={h.type} /><span className="text-muted-foreground font-mono text-xs">{h.id}</span><span className="truncate">{h.title}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
