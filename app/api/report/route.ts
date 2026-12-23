import {randomUUID} from "node:crypto";
import {type NextRequest, NextResponse} from "next/server";
import {verifySession} from "../../../lib/browser-session";
import {gameOrigin, publicOrigin} from "../../../lib/game-origin";
import {readBoundedJson} from "../../../lib/game-submission";
import {reportWait, store} from "../../../lib/game-store";
import {parseReport} from "../../../lib/reports";
import {serviceFailure} from "../../../lib/service-failure";

export const runtime = "nodejs";

function reply(status: number, wait?: number) {
  return NextResponse.json({accepted: status === 202}, {status, headers: {
    "Cache-Control": "no-store", ...(wait && {"Retry-After": String(wait)}),
  }});
}

// Never disclose whether a team or a prior report exists.
export async function POST(request: NextRequest) {
  try {
    const origin = gameOrigin(request.headers, request.nextUrl.protocol, publicOrigin(process.env.CRICKET_ORIGIN),
      process.env.CRICKET_WIFI_ORIGIN);
    if (!origin || request.headers.get("origin") !== origin.origin) return reply(403);
    const input = await readBoundedJson(request);
    if ("status" in input) return reply(input.status);
    const report = parseReport(input.value);
    if (!report) return reply(400);
    const name = origin.protocol === "https:" ? "__Host-cricket_browser" : "cricket_browser";
    const token = request.cookies.get(name)?.value;
    const browser = token && verifySession(await store.sessionKey(), origin.hostname + "/" + name, token);
    const wait = await reportWait(browser || randomUUID());
    if (wait) return reply(429, wait);
    await store.saveReport(report, report.kind === "remove" && browser || "");
    return reply(202);
  } catch (error) {
    console.error(serviceFailure("report", error));
    return reply(503);
  }
}
