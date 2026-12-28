"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, PencilSimple, Trash } from "@phosphor-icons/react";
import { level, transitionsFrom, type Config } from "../../core/config";
import type { Patch, Sprint, Ticket } from "../../core/store";
import { destroyTicket, duplicateTicket, patchTicket } from "../actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Confirm } from "./confirm";
import { IssueType } from "./fields";
import { Pick } from "./pick";
import { toast } from "./toast";
import { StatusMenu } from "./status-menu";
import { Editor, Markdown } from "./markdown";

type Choice = { id: string; title: string };
type Props = { ticket: Ticket; config: Config; sprints: Sprint[]; epics: Choice[]; parents: Choice[]; section: "main" | "side" };

export function TicketView({ ticket: t, config, sprints, epics, parents, section }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [description, setDescription] = useState(t.description ?? "");
  const [base, setBase] = useState(t.description ?? "");
  const [comment, setComment] = useState("");
  const save = (patch: Patch, then?: () => void) =>
    start(async () => {
      const r = await patchTicket(t.id, patch);
      if (r.error) return void toast({ text: r.error, error: true });
      toast({ text: patch.status ? `Moved to ${patch.status}` : patch.comment ? "Comment added" : "Saved" });
      then?.();
    });

  const row = (label: string, control: React.ReactNode) => (
    <div key={label} className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2">
      <span className="text-muted-foreground text-xs">{label}</span>
      {control}
    </div>
  );
  const bare = "border-transparent bg-transparent shadow-none hover:border-input dark:bg-transparent";
  const select = (label: string, value: string, options: [string, string][], change: (v: string) => Patch) =>
    row(label, <Pick aria-label={label} size="sm" className="w-full [&>select]:border-transparent [&>select]:bg-transparent" value={value} disabled={busy} onChange={(e) => save(change(e.target.value))} options={options} />);
  const input = (label: string, value: string | number | undefined, change: (v: string) => Patch, type = "text", placeholder = "None") =>
    row(label, <Input key={String(value)} aria-label={label} className={`h-7 ${bare}`} type={type} defaultValue={value ?? ""} placeholder={placeholder} min={type === "number" ? 0 : undefined} step={type === "number" ? 0.5 : undefined}
      onBlur={(e) => e.target.value !== String(value ?? "") && save(change(e.target.value))} />);
  const same = (list: string[]): [string, string][] => list.map((x) => [x, x]);
  const csv = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
  const box = (title: string, children: React.ReactNode) => (
    <Card size="sm">
      <CardHeader><CardTitle className="text-muted-foreground text-xs font-medium">{title}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-1">{children}</CardContent>
    </Card>
  );

  if (section === "side") {
    const depth = level(config, t.type);
    return (
      <div className="flex flex-col gap-4">
        {box("Details", <>
          {select("Type", t.type, same(config.hierarchy[depth] ?? config.ticketTypes), (type) => ({ type }))}
          {select("Priority", t.priority, same(config.priorities), (priority) => ({ priority }))}
          {select("Severity", t.severity, same(config.severities), (severity) => ({ severity }))}
          {input("Assignee", t.assignee, (assignee) => ({ assignee }), "text", "Unassigned")}
          {input("Reporter", t.reporter, (reporter) => ({ reporter }))}
          {input("Labels", t.tags.join(", "), (v) => ({ tags: csv(v) }))}
          {input("Components", t.components?.join(", "), (v) => ({ components: csv(v) }))}
          {input("Fix versions", t.fixVersions?.join(", "), (v) => ({ fixVersions: csv(v) }))}
          {t.resolution && select("Resolution", t.resolution, same(config.resolutions), (resolution) => ({ resolution }))}
        </>)}
        {box("Planning", <>
          {select("Sprint", String(t.sprint ?? ""), [["", "Backlog"], ...sprints.filter((s) => s.state !== "closed" || s.id === t.sprint).map((s): [string, string] => [String(s.id), s.name])], (v) => ({ sprint: v ? Number(v) : null }))}
          {depth === 1 && select("Epic", t.epic ?? "", [["", "None"], ...epics.map((e): [string, string] => [e.id, e.title])], (epic) => ({ epic }))}
          {depth === 2 && select("Parent", t.parent ?? "", parents.map((e): [string, string] => [e.id, `${e.id} ${e.title}`]), (parent) => ({ parent }))}
          {input("Story points", t.storyPoints, (v) => ({ storyPoints: v ? Number(v) : null }), "number")}
          {input("Estimate", t.estimate, (estimate) => ({ estimate }), "text", "2d 4h")}
          {input("Start date", t.startDate, (startDate) => ({ startDate }), "date")}
          {input("Due date", t.dueDate, (dueDate) => ({ dueDate }), "date")}
          {input("Environment", t.environment, (environment) => ({ environment }))}
        </>)}
        <p className="text-muted-foreground text-xs">Created {t.created.slice(0, 10)} · Updated {t.updated.slice(0, 10)}{t.resolved && ` · Resolved ${t.resolved.slice(0, 10)}`}</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => start(async () => { const r = await duplicateTicket(t.id); if (r.error) toast({ text: r.error, error: true }); else router.push(`/t/${r.id}`); })}><Copy data-icon="inline-start" /> Clone</Button>
          <Confirm title={`Delete ${t.id}?`} text="Its file is removed." action="Delete" onConfirm={() => start(async () => { const r = await destroyTicket(t.id); if (r.error) toast({ text: r.error, error: true }); else router.push(`/p/${config.project.key}`); })}>
            <Button variant="ghost" size="sm" disabled={busy}><Trash data-icon="inline-start" /> Delete</Button>
          </Confirm>
        </div>
      </div>
    );
  }

  const person = (name: string) => <Avatar className="size-7"><AvatarFallback className="text-[10px]">{name.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>;
  const when = (at: string) => `${at.slice(0, 16).replace("T", " ")} UTC`;

  return (
    <>
      <div data-flip={`view-${t.id}`} className="flex flex-col gap-3 rounded-xl">
        <div className="flex items-start gap-2">
          <span className="mt-2"><IssueType type={t.type} size={20} /></span>
          <Textarea key={t.title} className="font-heading min-h-0 resize-none border-transparent bg-transparent px-2 py-1 text-xl font-semibold shadow-none hover:border-input md:text-xl dark:bg-transparent" rows={1} defaultValue={t.title} aria-label="Summary"
            onBlur={(e) => e.target.value !== t.title && save({ title: e.target.value.replace(/\s*\n\s*/g, " ") })}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())} />
        </div>
        <div className="flex items-center gap-2">
          <StatusMenu status={t.status} moves={transitionsFrom(config, t.type, t.status)} config={config} busy={busy} onPick={(m) => {
            const note = m.requires?.includes("comment") ? window.prompt(`Comment for "${m.name}"`) ?? undefined : undefined;
            save({ status: m.to, comment: note });
          }} />
          {t.resolution && <span className="text-muted-foreground text-xs">{t.resolution}</span>}
        </div>
      </div>
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-sm font-semibold">Description</h2>
          {!editing && <Button variant="ghost" size="sm" onClick={() => { setDescription(t.description ?? ""); setBase(t.description ?? ""); setEditing(true); }}><PencilSimple data-icon="inline-start" /> Edit</Button>}
        </div>
        {editing ? (
          <>
            <Editor value={description} onChange={setDescription} rows={12} label="Description" />
            {(t.description ?? "") !== base && <p role="alert" className="text-destructive text-xs">This description was changed elsewhere while you were editing. Saving replaces that change; Cancel keeps it.</p>}
            <div className="flex gap-2">
              <Button disabled={busy} onClick={() => save({ description }, () => setEditing(false))}>Save</Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </>
        ) : t.description ? <Markdown text={t.description} /> : <p className="text-muted-foreground">No description yet.</p>}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-sm font-semibold">Activity</h2>
        <Tabs defaultValue="comments" className="gap-4">
          <TabsList>
            <TabsTrigger value="comments">Comments ({t.comments?.length ?? 0})</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          <TabsContent value="comments" className="flex flex-col gap-4">
            {t.comments?.map((c, i) => (
              <article className="flex gap-3" key={i}>
                {person(c.author)}
                <div className="min-w-0"><p className="text-muted-foreground text-xs"><b className="text-foreground">{c.author}</b> · {when(c.at)}</p><Markdown text={c.body} /></div>
              </article>
            ))}
            <Editor value={comment} onChange={setComment} rows={3} label="Add a comment" />
            <Button className="self-start" disabled={busy || !comment.trim()} onClick={() => save({ comment }, () => setComment(""))}>Comment</Button>
          </TabsContent>
          <TabsContent value="history">
            <ul className="flex flex-col gap-3">
              {[...(t.history ?? [])].reverse().map((h, i) => (
                <li key={i} className="flex items-center gap-3">{person(h.author)}<span><b>{h.author}</b> changed {h.field}
                  {h.to !== undefined && <> <s className="text-muted-foreground">{h.from || "none"}</s> → <b>{h.to || "none"}</b></>}
                  <span className="text-muted-foreground text-xs"> · {when(h.at)}</span></span></li>
              ))}
              {!t.history?.length && <li className="text-muted-foreground">No changes recorded yet.</li>}
            </ul>
          </TabsContent>
        </Tabs>
      </section>
    </>
  );
}
