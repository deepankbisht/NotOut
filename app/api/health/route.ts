import {readiness} from "../../../lib/game-store";
import {publicOrigin} from "../../../lib/game-origin";
import {serviceFailure} from "../../../lib/service-failure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {"Cache-Control": "no-store"};

export async function GET() {
  try {
    publicOrigin(process.env.CRICKET_ORIGIN);
    await readiness();
    return Response.json({status: "ready"}, {headers});
  } catch (error) {
    console.error(serviceFailure("readiness", error));
    return Response.json({status: "unavailable"}, {status: 503, headers});
  }
}
