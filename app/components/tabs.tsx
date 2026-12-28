"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartBar, FlowArrow, Info, Kanban, ListDashes, Rows } from "@phosphor-icons/react";
import { Tabs as Root, TabsList, TabsTrigger } from "@/components/ui/tabs";

const VIEWS = [["", "Board", Kanban], ["/backlog", "Backlog", Rows], ["/list", "Tickets", ListDashes], ["/summary", "Summary", ChartBar], ["/info", "Info", Info], ["/workflow", "Workflow", FlowArrow]] as const;

export function Tabs({ base }: { base: string }) {
  const path = usePathname();
  return (
    <Root value={path} className="mb-5 overflow-x-auto overflow-y-hidden pb-1.5">
      <TabsList variant="line">
        {VIEWS.map(([suffix, label, Icon]) => (
          <TabsTrigger key={label} value={base + suffix} asChild>
            <Link href={base + suffix} prefetch={false}><Icon /> {label}</Link>
          </TabsTrigger>
        ))}
      </TabsList>
    </Root>
  );
}
