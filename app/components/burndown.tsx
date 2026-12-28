"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Sprint } from "../../core/store";

export type Burn = { points: number | null; category: string; resolved: string | null };
const DAY = 86_400_000;
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Work left in the active sprint, against a straight line to zero. */
export function Burndown({ sprint, tickets }: { sprint: Sprint; tickets: Burn[] }) {
  if (!sprint.start || !sprint.end || !tickets.length) return <p className="text-muted-foreground text-xs">The sprint needs a start date, an end date and tickets.</p>;
  const byPoints = tickets.some((t) => t.points != null);
  const size = (t: Burn) => (byPoints ? (t.points ?? 0) : 1);
  const unit = byPoints ? "points" : "tickets";
  const total = tickets.reduce((n, t) => n + size(t), 0);
  const days = Math.max(1, Math.round((at(sprint.end) - at(sprint.start)) / DAY));
  const today = new Date().toLocaleDateString("en-CA");
  const series = Array.from({ length: days + 1 }, (_, i) => {
    const date = new Date(at(sprint.start!) + i * DAY).toISOString().slice(0, 10);
    // A done ticket with no resolve date was finished before the sprint.
    const done = tickets.filter((t) => t.category === "done" && (t.resolved ?? sprint.start!).slice(0, 10) <= date).reduce((n, t) => n + size(t), 0);
    return { date, ideal: total - (total * i) / days, left: date <= today ? total - done : null };
  });
  const config = { left: { label: `Left (${unit})`, color: "var(--info)" }, ideal: { label: "Ideal", color: "var(--muted-foreground)" } };
  const data = series.map((s) => ({ ...s, ideal: Math.round(s.ideal * 10) / 10 }));

  return (
    <figure className="max-w-3xl">
      <ChartContainer config={config} className="h-60 w-full">
        <LineChart data={data} margin={{ left: 0, right: 12, top: 8 }} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={32} tickFormatter={(d: string) => d.slice(5)} />
          <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Line dataKey="ideal" stroke="var(--color-ideal)" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
          <Line dataKey="left" stroke="var(--color-left)" strokeWidth={2} dot={{ r: 4 }} />
        </LineChart>
      </ChartContainer>
      <details className="mt-2">
        <summary className="text-muted-foreground cursor-pointer text-xs">Show as table</summary>
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Ideal</TableHead><TableHead>Left ({unit})</TableHead></TableRow></TableHeader>
          <TableBody>{data.map((s) => <TableRow key={s.date}><TableCell>{s.date}</TableCell><TableCell>{s.ideal}</TableCell><TableCell>{s.left ?? "–"}</TableCell></TableRow>)}</TableBody>
        </Table>
      </details>
    </figure>
  );
}
