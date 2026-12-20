export const dynamic = "force-dynamic";

// A tab can stay open across sleep and DHCP renewals. Only advertise a bound listener.
export function GET() {
  const origin = process.env.CRICKET_WIFI_SHARE;
  const headers = {"Cache-Control": "no-store"};
  if (!origin) return new Response(null, {headers, status: origin === undefined ? 404 : 503});
  return Response.json({origin}, {headers});
}
