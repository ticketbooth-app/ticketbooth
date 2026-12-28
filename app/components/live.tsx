"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { Change } from "../../core/watch";
import { toast } from "./toast";

type Spot = { rect: DOMRect; text: string };
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const items = () => [...document.querySelectorAll<HTMLElement>("[data-flip]")];
const snapshot = () => new Map(items().map((el) => [el.dataset.flip!, { rect: el.getBoundingClientRect(), text: el.textContent ?? "" }]));

/** Slides what moved, fades in what is new and marks what changed. True once anything did. */
function play(before: Map<string, Spot>, touched: Set<string>) {
  let played = false;
  for (const el of items()) {
    const old = before.get(el.dataset.flip!);
    const now = el.getBoundingClientRect();
    const [dx, dy] = old ? [old.rect.left - now.left, old.rect.top - now.top] : [0, 0];
    const moved = Math.abs(dx) > 1 || Math.abs(dy) > 1;
    // A card that changed column reads the same, so the event says which one it was.
    const edited = !!old && (old.text !== el.textContent || (moved && touched.has(el.dataset.flip!.replace("view-", ""))));
    if (old && !moved && !edited) continue;
    played = true;
    el.getAnimations().forEach((a) => a.cancel());
    if (!old) el.animate([{ opacity: 0, transform: "scale(0.92)" }, { opacity: 1, transform: "none" }], { duration: 350, easing: EASE });
    if (moved) el.animate([{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 20 }, { transform: "none", zIndex: 20 }], { duration: 550, easing: EASE });
    if (!old || edited) el.animate([{ outline: "2px solid var(--info)", outlineOffset: "1px" }, { outline: "2px solid transparent", outlineOffset: "1px" }], { duration: 1800, easing: "ease-in" });
  }
  return played;
}

function announce(changes: Change[]) {
  // Your own changes on this board already say so.
  const others = changes.filter((c) => c.by !== "me");
  if (others.length > 3) return toast({ text: `${others.length} tickets changed` });
  for (const c of others) {
    const who = c.by === "file" ? "A file edit" : c.by === "ai" ? "AI" : c.by;
    const status = c.fields.find((f) => f.field === "status");
    const what = c.kind !== "changed" ? `${c.kind} ${c.id}` : status ? `moved ${c.id} to ${status.to}` : c.comments.length ? `commented on ${c.id}` : `updated ${c.id}`;
    toast({ text: `${who} ${what}` });
  }
}

/** Keeps every page current as tickets change on disk. */
export function Live() {
  const router = useRouter();
  useEffect(() => {
    let source: EventSource | undefined;
    let before: Map<string, Spot> | null = null;
    const touched = new Set<string>();
    let forget: ReturnType<typeof setTimeout>;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");

    const refresh = (ids: string[] = []) => {
      ids.forEach((id) => touched.add(id));
      if (!still.matches) {
        before ??= snapshot();
        clearTimeout(forget);
        forget = setTimeout(() => { before = null; touched.clear(); }, 4000);
      }
      router.refresh();
    };
    const observer = new MutationObserver(() => {
      if (!before || !play(before, touched)) return;
      before = null;
      touched.clear();
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });

    // A browser allows only a few open streams per site, so hidden tabs let theirs go.
    const connect = () => {
      source?.close();
      source = undefined;
      if (document.hidden) return;
      source = new EventSource("/api/events");
      source.onmessage = (e) => {
        const { changes } = JSON.parse(e.data) as { changes: Change[] };
        announce(changes);
        refresh(changes.map((c) => c.id));
      };
    };
    const visible = () => { connect(); if (!document.hidden) refresh(); };
    connect();
    document.addEventListener("visibilitychange", visible);
    return () => { source?.close(); observer.disconnect(); clearTimeout(forget); document.removeEventListener("visibilitychange", visible); };
  }, [router]);
  return null;
}
