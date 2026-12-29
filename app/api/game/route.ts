import type {NextRequest} from "next/server";
import {submitGame} from "./handler";

export {GET} from "./handler";
export const runtime = "nodejs";

export function POST(request: NextRequest) {
  // Next strips Content-Encoding from route responses and negotiates its own
  // compression. Give it JSON even when PostgreSQL stores a packed scorecard.
  return submitGame(request, null);
}
