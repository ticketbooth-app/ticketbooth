"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowUp, Folder, FolderPlus, Trash } from "@phosphor-icons/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addProject, browse, removeProject, saveProject } from "../actions";
import { Confirm } from "./confirm";
import { Pick } from "./pick";
import { toast } from "./toast";

type Listing = Awaited<ReturnType<typeof browse>>;

export function AddProject() {
  const router = useRouter();
  const [shown, setShown] = useState(false);
  const [dir, setDir] = useState("");
  const [listing, setListing] = useState<Listing | null>(null);
  const [load, setLoad] = useState(true);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const open = (to: string) => start(async () => { const l = await browse(to); setListing(l); setDir(l.path); });

  return (
    <Dialog open={shown} onOpenChange={(v) => { setShown(v); if (v && !listing) open(""); }}>
      <DialogTrigger asChild><Button><FolderPlus data-icon="inline-start" /> Add project</Button></DialogTrigger>
      <DialogContent aria-describedby={undefined} className="sm:max-w-xl">
        <DialogHeader><DialogTitle>Add a project</DialogTitle></DialogHeader>
        <form onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addProject(dir.trim(), load);
            if (r.error) return setError(r.error);
            setShown(false);
            router.push(`/p/${r.id}`);
          });
        }}>
          <FieldGroup className="gap-3">
            {error && <FieldError>{error}</FieldError>}
            <Field><FieldLabel htmlFor="folder">Folder</FieldLabel><Input id="folder" value={dir} onChange={(e) => setDir(e.target.value)} required placeholder="/full/path/to/project" /></Field>
            <div className="flex max-h-60 flex-col overflow-y-auto rounded-xl border p-1">
              {listing && listing.parent !== listing.path && <Button type="button" variant="ghost" className="shrink-0 justify-start" onClick={() => open(listing.parent)}><ArrowUp /> Up</Button>}
              {listing?.folders.map((f) => (
                <Button type="button" variant="ghost" className="shrink-0 justify-start" key={f.path} onClick={() => open(f.path)}><Folder weight="fill" /> {f.name}{f.watched && <Badge variant="secondary">added</Badge>}</Button>
              ))}
            </div>
            <Field orientation="horizontal"><Checkbox id="load" checked={load} onCheckedChange={(v) => setLoad(v === true)} /><FieldLabel htmlFor="load" className="font-normal">Import markdown checklists as tickets</FieldLabel></Field>
            <DialogFooter><Button disabled={busy}>Add this folder</Button></DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveProject({ projectKey, name }: { projectKey: string; name: string }) {
  const [busy, start] = useTransition();
  return (
    <Confirm title={`Stop watching ${name}?`} text="Its ticket files are kept and you can add it again." action="Remove" onConfirm={() => start(async () => { await removeProject(projectKey); })}>
      <Button variant="ghost" size="icon-sm" disabled={busy} aria-label={`Remove ${name}`}><Trash /></Button>
    </Confirm>
  );
}

export function ProjectForm({ projectKey, stages, stage, next, notes, fixed }: { fixed: boolean; projectKey: string; stages: string[]; stage: string; next: string; notes: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <Card size="sm">
      <CardContent>
        <form key={`${stage}|${next}|${notes}`} onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          start(async () => {
            const r = await saveProject(projectKey, { stage: String(d.get("stage")), next: String(d.get("next")), notes: String(d.get("notes")) });
            toast(r.error ? { text: r.error, error: true } : { text: "Saved" });
          });
        }}>
          <FieldGroup className="gap-3">
            <Field><FieldLabel>Stage</FieldLabel><Pick name="stage" aria-label="Stage" defaultValue={stage} options={stages} className="w-full" /></Field>
            <Field><FieldLabel>Next step</FieldLabel><Input name="next" aria-label="Next step" defaultValue={next} /></Field>
            <Field><FieldLabel>Notes</FieldLabel><Textarea name="notes" aria-label="Notes" rows={3} defaultValue={notes} /></Field>
            <div className="flex gap-2">
              <Button disabled={busy}>Save</Button>
              {!fixed && (
                <Confirm title="Stop watching this project?" text="Its files are kept." action="Remove" onConfirm={() => start(async () => { await removeProject(projectKey); router.push("/"); })}>
                  <Button type="button" variant="ghost">Remove project</Button>
                </Confirm>
              )}
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
