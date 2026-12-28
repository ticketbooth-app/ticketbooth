"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowsOutSimple } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** A ticket beside the board, so reading one does not lose your place. */
export function Drawer({ id, children }: { id: string; children: React.ReactNode }) {
  const router = useRouter();
  const close = () => {
    const query = new URLSearchParams(window.location.search);
    query.delete("ticket");
    router.push(query.size ? `?${query}` : window.location.pathname, { scroll: false });
  };
  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-2xl" aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()}>
        <SheetHeader className="flex-row items-center gap-2 pb-0">
          <SheetTitle className="font-mono text-xs">{id}</SheetTitle>
          <Button asChild variant="ghost" size="icon-sm"><Link href={`/t/${id}`} aria-label="Open full page"><ArrowsOutSimple /></Link></Button>
        </SheetHeader>
        <div className="px-6 pb-10">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
