import { Suspense } from "react";
import { redirect } from "next/navigation";
import { STAGES } from "../core/config.ts";
import { scope } from "../core/store.ts";
import { cards } from "@/lib/data";
import { Browser } from "./browser";
import { CountUp } from "./components/count";
import { AddProject } from "./components/project-forms";

export const dynamic = "force-dynamic";

export default async function Home() {
  const projects = await cards();
  const fixed = scope().length > 0;
  if (fixed && projects.length === 1) redirect(`/p/${projects[0].key}`);
  const week = new Date();
  week.setDate(week.getDate() - 7);
  const since = week.toLocaleDateString("en-CA");
  const stats: [string, number][] = [
    ["Projects", projects.length],
    ["Launch prep", projects.filter((p) => p.stage === "Launch prep").length],
    ["Committed this week", projects.filter((p) => p.last >= since).length],
    ["Open tickets", projects.reduce((n, p) => n + p.total - p.done, 0)],
  ];
  return (
    <>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Projects</h1>
        {!fixed && <AddProject />}
      </header>
      <dl className="mb-8 flex flex-wrap gap-x-12 gap-y-4">
        {stats.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse gap-0.5">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="font-heading text-2xl font-medium tabular-nums"><CountUp value={value} /></dd>
          </div>
        ))}
      </dl>
      <Suspense>
        <Browser projects={projects} stages={STAGES} fixed={fixed} />
      </Suspense>
    </>
  );
}
