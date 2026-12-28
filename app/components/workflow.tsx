"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { saveWorkflow } from "../actions";
import { toast } from "./toast";

export function WorkflowEditor({ projectKey, text }: { projectKey: string; text: string }) {
  const [value, setValue] = useState(text);
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <Textarea className="h-[28rem] font-mono text-[13px]" value={value} spellCheck={false} aria-label="config.json" onChange={(e) => setValue(e.target.value)} />
      <div className="flex gap-2">
        <Button disabled={busy || value === text} onClick={() => start(async () => {
          const r = await saveWorkflow(projectKey, value);
          toast(r.error ? { text: r.error, error: true } : { text: "Saved" });
        })}>Save config</Button>
        <Button variant="ghost" disabled={value === text} onClick={() => setValue(text)}>Revert</Button>
      </div>
    </div>
  );
}
