"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { findTickets } from "../actions";
import { IssueType } from "./fields";

type Hit = { href: string; title: string; hint: string; type?: string };

/** ⌘K search over pages, projects and tickets, plus the app's keyboard shortcuts. */
export function Palette({ projects }: { projects: { key: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [tickets, setTickets] = useState<Hit[]>([]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      const busy = (e.target as HTMLElement).closest("input, textarea, select, [role=dialog], [role=menu]");
      if (busy || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); document.querySelector<HTMLInputElement>("main input[type=search]")?.focus(); }
      if (e.key === "c") { e.preventDefault(); document.querySelector<HTMLButtonElement>("[data-create]")?.click(); }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  useEffect(() => {
    let stale = false;
    const wait = setTimeout(async () => {
      const found = q.trim().length > 1 ? await findTickets(q.trim()) : [];
      if (!stale) setTickets(found.map((t) => ({ href: `/t/${t.id}`, title: String(t.title), hint: String(t.id), type: String(t.type) })));
    }, 150);
    return () => { stale = true; clearTimeout(wait); };
  }, [q]);

  const pages: Hit[] = [
    { href: "/", title: "All projects", hint: "Page" },
    { href: "/query", title: "Query", hint: "Page" },
    ...projects.map((p) => ({ href: `/p/${p.key}`, title: p.name, hint: "Board" })),
    ...projects.map((p) => ({ href: `/p/${p.key}/backlog`, title: `${p.name} backlog`, hint: "Backlog" })),
  ];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = pages.filter((p) => words.every((w) => p.title.toLowerCase().includes(w))).slice(0, 6);
  const group = (heading: string, hits: Hit[]) => hits.length > 0 && (
    <CommandGroup heading={heading}>
      {hits.map((h) => (
        <CommandItem key={h.href} value={h.href} onSelect={() => { setOpen(false); router.push(h.href); }}>
          {h.type && <IssueType type={h.type} />}<span className="truncate">{h.title}</span><CommandShortcut className="whitespace-nowrap">{h.hint}</CommandShortcut>
        </CommandItem>
      ))}
    </CommandGroup>
  );

  return (
    <>
      <Button variant="outline" className="text-muted-foreground w-full justify-start" onClick={() => { setQ(""); setOpen(true); }}>
        <MagnifyingGlass /> Search <kbd className="ml-auto font-mono text-[10px]">⌘K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Search projects and tickets">
        <Command shouldFilter={false}>
          <CommandInput value={q} onValueChange={setQ} placeholder="Search projects and tickets" />
          <CommandList>
            <CommandEmpty>Nothing matches.</CommandEmpty>
            {group("Go to", matches)}
            {group("Tickets", tickets)}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
