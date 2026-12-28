import { AppWindow, Cloud, DeviceMobile, GameController, Globe, ShieldCheck } from "@phosphor-icons/react/ssr";
import { Progress as Bar } from "@/components/ui/progress";

const TYPE_ICONS = { App: DeviceMobile, "Quit app": ShieldCheck, Game: GameController, Website: Globe, SaaS: Cloud };

export function TypeIcon({ type, size = 16 }: { type: string; size?: number }) {
  const Icon = TYPE_ICONS[type as keyof typeof TYPE_ICONS] ?? AppWindow;
  return <Icon size={size} />;
}

export function AppIcon({ id, type, icon, size = 48 }: { id: string; type: string; icon: boolean; size?: number }) {
  return (
    <span className="bg-muted text-muted-foreground grid shrink-0 place-items-center overflow-hidden rounded-[23%]" style={{ width: size, height: size }}>
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element -- local files, nothing to optimise
        <img src={`/icon/${encodeURIComponent(id)}`} alt="" width={size} height={size} loading="lazy" className="size-full object-cover" />
      ) : (
        <TypeIcon type={type} size={size / 2} />
      )}
    </span>
  );
}

export function Progress({ done, total }: { done: number; total: number }) {
  if (!total) return <span className="text-muted-foreground text-xs">No tickets</span>;
  const percent = Math.floor((100 * done) / total);
  return (
    <span className="flex min-w-32 flex-col gap-1.5">
      <Bar value={percent} className="h-1" aria-label={`${percent}% done`} />
      <span className="text-muted-foreground text-xs tabular-nums">{percent}% · {done}/{total}</span>
    </span>
  );
}
