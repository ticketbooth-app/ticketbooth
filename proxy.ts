import { NextResponse, type NextRequest } from "next/server";
import { instanceId } from "./core/store";
import { isLocalHost } from "./lib/host";

/**
 * The server has no login because only this machine can reach it. Checking the Host header keeps
 * a web page from getting in by pointing its own domain name at 127.0.0.1 (DNS rebinding).
 */
export function proxy(request: NextRequest) {
  if (!isLocalHost(request.headers.get("host"))) return new NextResponse("Ticketbooth only answers on localhost", { status: 403 });
  // Another site may link to a page, but not call the data routes or run SQL.
  const data = /^\/(api|query)(\/|$)/.test(request.nextUrl.pathname);
  if (data && request.headers.get("sec-fetch-site") === "cross-site") return new NextResponse("Cross-site requests are refused", { status: 403 });
  const response = NextResponse.next();
  response.headers.set("x-ticketbooth", instanceId());
  return response;
}
