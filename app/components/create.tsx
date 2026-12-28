"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { newTicket } from "../actions";
import { Editor } from "./markdown";
import { Pick } from "./pick";
import { toast } from "./toast";

type Props = { projectKey: string; types: string[]; priorities: string[]; severities: string[]; epics: { id: string; title: string; feature: string }[]; sprints: { id: number; name: string }[] };

export function CreateTicket({ projectKey, types, priorities, severities, epics, sprints }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const get = (k: string) => String(data.get(k) ?? "").trim();
    const epic = epics.find((x) => x.id === get("epic"));
    if (get("type") === "Epic" && epic) return setError("An epic cannot have a parent epic.");
    start(async () => {
      const r = await newTicket(projectKey, {
        title: get("title"), type: get("type"), priority: get("priority"), severity: get("severity"),
        epic: epic?.id, feature: epic?.feature ?? (get("type") === "Epic" ? get("title") : undefined), description: description || undefined,
        sprint: get("sprint") ? Number(get("sprint")) : undefined,
        storyPoints: get("points") ? Number(get("points")) : undefined,
        tags: get("labels").split(",").map((s) => s.trim()).filter(Boolean),
      });
      if (r.error) return setError(r.error);
      setDescription(""); setError(""); setOpen(false);
      toast({ text: `${r.id} created` });
      router.push(`/t/${r.id}`);
    });
  }

  const field = (label: string, control: React.ReactNode) => <Field><FieldLabel>{label}</FieldLabel>{control}</Field>;
  const select = (name: string, label: string, value: string, options: (string | [string, string])[]) =>
    field(label, <Pick name={name} aria-label={label} defaultValue={value} options={options} className="w-full" />);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-create size="icon-lg" aria-label="Create ticket" title="Create ticket (c)"
          className="fixed right-6 bottom-6 z-30 size-14 rounded-full shadow-lg transition-transform motion-safe:hover:scale-105 [&_svg:not([class*='size-'])]:size-6">
          <Plus weight="bold" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Create ticket</DialogTitle></DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup className="gap-4">
            {error && <FieldError>{error}</FieldError>}
            {field("Summary", <Input name="title" aria-label="Summary" required />)}
            <div className="grid gap-3 sm:grid-cols-3">
              {select("type", "Type", "Task", types.filter((t) => t !== "Sub-task"))}
              {select("priority", "Priority", "Medium", priorities)}
              {select("severity", "Severity", "Moderate", severities)}
              {select("epic", "Epic", "", [["", "None"], ...epics.map((x): [string, string] => [x.id, x.title])])}
              {select("sprint", "Sprint", "", [["", "Backlog"], ...sprints.map((s): [string, string] => [String(s.id), s.name])])}
              {field("Story points", <Input name="points" aria-label="Story points" type="number" min="0" step="0.5" />)}
            </div>
            {field("Labels", <Input name="labels" aria-label="Labels" placeholder="ui, release" />)}
            {field("Description", <Editor value={description} onChange={setDescription} rows={6} label="Description" />)}
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
              <Button disabled={busy}>{busy ? "Creating…" : "Create"}</Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
