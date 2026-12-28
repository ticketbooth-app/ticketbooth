"use client";

import { ArrowRight, CaretDown } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { categoryOf, type Config, type Transition } from "../../core/config";
import { Status, statusTone } from "./fields";

/** The current status as a button; the menu lists the moves the workflow allows. */
export function StatusMenu({ status, moves, config, busy, onPick }: {
  status: string; moves: Transition[]; config: Config; busy: boolean; onPick: (move: Transition) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="sm" className={statusTone(categoryOf(config, status))} disabled={busy || !moves.length} aria-label={`Status: ${status}. Change status`}>
          {status} <CaretDown data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuGroup>
          {moves.map((m) => (
            <DropdownMenuItem key={m.name} onSelect={() => onPick(m)}>
              <span className="flex-1">{m.name}</span><ArrowRight className="text-muted-foreground" /><Status name={m.to} category={categoryOf(config, m.to)} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
