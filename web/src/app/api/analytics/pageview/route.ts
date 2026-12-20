import { trackVisit } from "@/lib/trackVisit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return trackVisit(request, "pv");
}
