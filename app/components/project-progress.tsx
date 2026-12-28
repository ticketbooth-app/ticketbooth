import { cn } from "@/lib/utils";

/** How far along the project is, split by the three status categories. */
export function ProjectProgress({ done, active, total }: { done: number; active: number; total: number }) {
  if (!total) return <span className="text-muted-foreground text-xs">No tickets yet</span>;
  const percent = Math.floor((100 * done) / total);
  const parts = [["Done", done, "bg-success"], ["In progress", active, "bg-info"], ["To do", total - done - active, "bg-muted-foreground/30"]] as const;
  return (
    <div className="flex w-full max-w-md flex-col gap-1.5 sm:w-80" role="group" aria-label={`${percent}% done, ${done} of ${total} tickets`}>
      <div className="flex items-baseline gap-2">
        <span className="font-heading text-2xl leading-none font-semibold tabular-nums">{percent}%</span>
        <span className="text-muted-foreground text-xs">{done} of {total} done</span>
      </div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {parts.map(([label, n, color]) => n > 0 && <span key={label} className={cn("h-full transition-all duration-500", color)} style={{ flexGrow: n, flexBasis: 0, minWidth: 4 }} title={`${label}: ${n}`} />)}
      </div>
      <div className="text-muted-foreground flex gap-4 text-xs">
        {parts.map(([label, n, color]) => <span key={label} className="inline-flex items-center gap-1.5"><span className={cn("size-2 rounded-full", color)} />{label} <b className="text-foreground tabular-nums">{n}</b></span>)}
      </div>
    </div>
  );
}
