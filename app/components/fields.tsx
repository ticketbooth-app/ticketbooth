import { BookmarkSimple, Bug, CaretDoubleDown, CaretDoubleUp, CaretDown, CaretUp, CheckSquare, Equals, Flask, Lightning, TreeStructure } from "@phosphor-icons/react/ssr";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const TYPES = {
  Epic: [Lightning, "text-violet-500/80"], Story: [BookmarkSimple, "text-success"], Task: [CheckSquare, "text-info"],
  Bug: [Bug, "text-destructive"], Spike: [Flask, "text-warning"], "Sub-task": [TreeStructure, "text-muted-foreground"],
} as const;
const PRIORITIES = {
  Highest: [CaretDoubleUp, "text-destructive"], High: [CaretUp, "text-warning"], Medium: [Equals, "text-muted-foreground"],
  Low: [CaretDown, "text-info"], Lowest: [CaretDoubleDown, "text-muted-foreground"],
} as const;

export function IssueType({ type, size = 16 }: { type: string; size?: number }) {
  const [Icon, color] = TYPES[type as keyof typeof TYPES] ?? TYPES.Task;
  return <Icon size={size} weight="fill" className={cn("shrink-0", color)} role="img" aria-label={type}><title>{type}</title></Icon>;
}

export function Priority({ value, size = 16 }: { value: string; size?: number }) {
  const [Icon, color] = PRIORITIES[value as keyof typeof PRIORITIES] ?? PRIORITIES.Medium;
  return <Icon size={size} weight="bold" className={cn("shrink-0", color)} role="img" aria-label={`${value} priority`}><title>{`${value} priority`}</title></Icon>;
}

export const Severity = ({ value }: { value: string }) => (
  <span className={cn("text-muted-foreground text-xs whitespace-nowrap", value === "Critical" && "text-destructive", value === "Major" && "text-warning")}>{value}</span>
);

export const statusTone = (category: string) =>
  category === "done" ? "bg-success/12 text-success" : category === "in_progress" ? "bg-info/12 text-info" : "bg-muted text-muted-foreground";

export const Status = ({ name, category }: { name: string; category: string }) => <Badge variant="secondary" className={statusTone(category)}>{name}</Badge>;
