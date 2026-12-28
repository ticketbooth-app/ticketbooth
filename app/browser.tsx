"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ListBullets, MagnifyingGlass, SquaresFour } from "@phosphor-icons/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Card as Project } from "@/lib/data";
import { Pick } from "./components/pick";
import { RemoveProject } from "./components/project-forms";
import { TechRow } from "./components/tech";
import { AppIcon, TypeIcon } from "./ui";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const ratio = (p: Project) => (p.total ? p.done / p.total : -1);
const SORTS = {
  Recent: (a: Project, b: Project) => b.last.localeCompare(a.last),
  Name: (a: Project, b: Project) => a.name.localeCompare(b.name),
  Progress: (a: Project, b: Project) => ratio(b) - ratio(a),
};

const PLATFORM_GROUPS = ["Mobile", "Mobile, web and desktop", "iOS only", "Android only", "Web", "Desktop", "Other"];
function platformGroup(p: Project) {
  const has = (x: string) => p.platforms.includes(x);
  const mobile = has("iOS") || has("Android");
  const other = has("Web") || has("macOS") || has("Windows") || has("Linux");
  if (mobile && other) return "Mobile, web and desktop";
  if (has("iOS") && has("Android")) return "Mobile";
  if (has("iOS")) return "iOS only";
  if (has("Android")) return "Android only";
  if (has("Web")) return "Web";
  return other ? "Desktop" : "Other";
}
const GROUPS: Record<string, (p: Project) => string> = {
  platform: platformGroup, type: (p) => p.type, stage: (p) => p.stage, tech: (p) => p.stack[0] ?? "Unknown", none: () => "",
};

export function Browser({ projects, stages, fixed }: { projects: Project[]; stages: string[]; fixed: boolean }) {
  // Filters live in the address, so Back returns to the same view and a view can be bookmarked.
  const query = useSearchParams();
  const get = (k: string, fallback = "") => query.get(k) ?? fallback;
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(query);
    if (v) next.set(k, v); else next.delete(k);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  };
  const [type, stage, tech, platform] = [get("type"), get("stage"), get("tech"), get("platform")];
  const group = get("group", "platform");
  const sort = get("sort", "Recent") as keyof typeof SORTS;
  const list = get("view") === "list";
  const [q, setQ] = useState("");

  const types = [...new Set(projects.map((p) => p.type))];
  const shown = projects
    .filter((p) => (!type || p.type === type) && (!stage || p.stage === stage) && (!tech || p.stack.includes(tech)) && (!platform || p.platforms.includes(platform)))
    .filter((p) => `${p.name} ${p.key} ${p.next} ${p.notes} ${p.platforms.join(" ")} ${p.stack.join(" ")}`.toLowerCase().includes(q.toLowerCase()))
    .sort(SORTS[sort] ?? SORTS.Recent);

  const groupOf = GROUPS[group] ?? platformGroup;
  const groups = [...new Set(shown.map(groupOf))].sort((a, b) => (group === "platform" ? PLATFORM_GROUPS.indexOf(a) - PLATFORM_GROUPS.indexOf(b) : a.localeCompare(b)));

  const pick = (k: string, label: string, value: string, options: (string | [string, string])[], fallback = "") => (
    <Pick aria-label={label} value={value} onChange={(e) => set(k, e.target.value === fallback ? "" : e.target.value)} options={options} />
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <InputGroup className="max-w-sm min-w-52 flex-1">
          <InputGroupAddon><MagnifyingGlass /></InputGroupAddon>
          <InputGroupInput type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects" aria-label="Search projects" />
        </InputGroup>
        {pick("stage", "Stage", stage, [["", "All stages"], ...stages])}
        {pick("tech", "Technology", tech, [["", "All tech"], ...[...new Set(projects.flatMap((p) => p.stack))].sort()])}
        {pick("platform", "Platform", platform, [["", "All platforms"], "iOS", "Android", "Web", "macOS", "Windows", "Linux"])}
        {pick("group", "Group by", group, Object.keys(GROUPS).map((g): [string, string] => [g, `Group: ${g}`]), "platform")}
        {pick("sort", "Sort by", sort, Object.keys(SORTS).map((x): [string, string] => [x, `Sort: ${x.toLowerCase()}`]), "Recent")}
        <Button variant="ghost" size="icon" onClick={() => set("view", list ? "" : "list")} aria-label={list ? "Show as grid" : "Show as list"}>
          {list ? <SquaresFour /> : <ListBullets />}
        </Button>
      </div>
      <ToggleGroup type="single" size="sm" spacing={1} className="flex-wrap" value={type || "all"} onValueChange={(v) => v && set("type", v === "all" ? "" : v)} aria-label="Project type">
        {["all", ...types].map((t) => (
          <ToggleGroupItem key={t} value={t} className="rounded-full">
            {t !== "all" && <TypeIcon type={t} />} {t === "all" ? "All" : t}
            <span className="text-muted-foreground text-xs">{t === "all" ? projects.length : projects.filter((p) => p.type === t).length}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {shown.length === 0 && <Empty><EmptyHeader><EmptyTitle>Nothing matches</EmptyTitle><EmptyDescription>Try a different search or filter.</EmptyDescription></EmptyHeader></Empty>}
      {groups.map((name) => {
        const members = shown.filter((p) => groupOf(p) === name);
        return (
          <section key={name} aria-label={name || "Projects"} className="mt-8">
            {name && <h2 className="text-muted-foreground font-heading mb-3 text-sm font-medium">{name} <span className="ml-1 text-xs">{members.length}</span></h2>}
            <div className={list ? "grid gap-2" : "grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4"}>
              {members.map((p, i) => (
                <div key={p.key} className="group motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 fill-mode-backwards relative min-w-0 duration-300" style={{ animationDelay: `${Math.min(i, 20) * 22}ms` }}>
                  <Link href={`/p/${p.key}`} prefetch={false} className="block h-full">
                    <Card size="sm" className="h-full transition-all duration-200 motion-safe:group-hover:-translate-y-0.5 group-hover:shadow-md">
                      <CardContent className="flex items-center gap-3.5">
                        <AppIcon id={p.key} type={p.type} icon={p.icon} size={44} />
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <strong className="truncate font-semibold">{p.name}</strong>
                            {p.stage !== "Building" && <Badge variant="secondary">{p.stage}</Badge>}
                          </div>
                          <div className="text-muted-foreground flex items-center gap-2 text-xs whitespace-nowrap">
                            <TechRow stack={p.stack} platforms={p.platforms} />
                            <span className="ml-auto">{p.last ? day(p.last) : "no git"}</span>
                          </div>
                          {p.total > 0 && (
                            <div className="flex items-center gap-2">
                              <Progress value={Math.floor((100 * p.done) / p.total)} className="h-1" aria-label={`${p.done} of ${p.total} done`} />
                              <span className="text-muted-foreground w-8 text-right text-xs tabular-nums">{Math.floor((100 * p.done) / p.total)}%</span>
                            </div>
                          )}
                          {p.next && <span className="text-muted-foreground truncate text-xs">{p.next}</span>}
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                  {!fixed && <div className="absolute top-1.5 right-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"><RemoveProject projectKey={p.key} name={p.name} /></div>}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
