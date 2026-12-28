"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { newTicket } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "../ui";
import { IssueType, Status } from "./fields";
import { Pick } from "./pick";
import { toast } from "./toast";

type Item = { id: string; type: string; title: string; status: string; category: string };
type Props = { projectKey: string; parentId: string; depth: number; feature: string; types: string[]; items: Item[] };

/** Jira's "child issues" panel: an epic holds stories and tasks, those hold sub-tasks. */
export function ChildIssues({ projectKey, parentId, depth, feature, types, items }: Props) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState(types[0]);
  const [busy, start] = useTransition();
  const done = items.filter((i) => i.category === "done").length;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-heading text-sm font-semibold">{depth === 0 ? "Child issues" : "Sub-tasks"}</h2>
        {items.length > 0 && <Progress done={done} total={items.length} />}
      </div>
      {items.length > 0 && (
        <ul className="divide-border divide-y rounded-xl border">
          {items.map((c) => (
            <li key={c.id}>
              <Link href={`/t/${c.id}`} className="hover:bg-muted/50 flex items-center gap-3 px-3 py-2.5 transition-colors">
                <IssueType type={c.type} /><span className="text-muted-foreground font-mono text-xs">{c.id}</span>
                <span className="min-w-0 flex-1 truncate">{c.title}</span><Status name={c.status} category={c.category} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <form className="flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await newTicket(projectKey, { title, type, feature, ...(depth === 0 ? { epic: parentId } : { parent: parentId }) });
          if (r.error) return void toast({ text: r.error, error: true });
          setTitle("");
        });
      }}>
        <Pick value={type} onChange={(e) => setType(e.target.value)} aria-label="Child type" options={types} className="shrink-0" />
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={depth === 0 ? "Add a child issue" : "Add a sub-task"} aria-label="Child summary" required />
        <Button variant="outline" disabled={busy}>Add</Button>
      </form>
    </section>
  );
}
