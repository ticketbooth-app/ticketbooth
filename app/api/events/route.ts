import { createFeed, watchFiles, type Change } from "../../../core/watch.ts";

export const dynamic = "force-dynamic";

type Listener = (changes: Change[]) => void;
// One watcher for every open tab, kept across module reloads.
const hub = ((globalThis as { ticketboothHub?: { listeners: Set<Listener>; stop?: () => void } }).ticketboothHub ??= { listeners: new Set() });

function subscribe(listener: Listener) {
  hub.listeners.add(listener);
  if (!hub.stop) {
    const feed = createFeed();
    feed.poll();
    hub.stop = watchFiles(() => {
      const { changes, dirty } = feed.poll();
      if (dirty || changes.length) for (const tell of hub.listeners) tell(changes.slice(0, 50));
    });
  }
  return () => {
    hub.listeners.delete(listener);
    if (!hub.listeners.size) { hub.stop?.(); hub.stop = undefined; }
  };
}

/** Server-sent events: one message each time tickets, sprints or projects change on disk. */
export function GET(request: Request) {
  const text = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (line: string) => { try { controller.enqueue(text.encode(line)); } catch { close(); } };
      const leave = subscribe((changes) => send(`data: ${JSON.stringify({ changes })}\n\n`));
      const beat = setInterval(() => send(": still here\n\n"), 25_000);
      close = () => { clearInterval(beat); leave(); close = () => {}; };
      request.signal.addEventListener("abort", () => close());
      send("retry: 2000\n\n: connected\n\n");
    },
    cancel: () => close(),
  });
  // no-transform stops compression from holding events back.
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" } });
}
