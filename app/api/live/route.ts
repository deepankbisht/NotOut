export const dynamic = "force-dynamic";

// A temporary storage outage should remove traffic, without restarting a healthy process.
export function GET() {
  return Response.json({status: "alive"}, {headers: {"Cache-Control": "no-store"}});
}
