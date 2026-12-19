import { NextResponse } from "next/server";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { pogoImage } from "@/lib/pogo";

// A POGO heatmap for one zone, fetched by the server so POGO's key never
// reaches the browser. ?zone=<zone name>&attr=M|E|S|T
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const me = await getMe();
  if (!me) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const access = await getCourseAccess(me, courseId);
  if (!access?.modules) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  const q = new URL(req.url).searchParams;
  const zone = q.get("zone");
  const attr = q.get("attr") ?? "M";
  if (!zone || !/^[MEST]$/.test(attr))
    return NextResponse.json({ error: "Say which zone and measure." }, { status: 400 });

  try {
    const img = await pogoImage(courseId, zone, attr);
    if (!img) return NextResponse.json({ error: "No heatmap for that zone." }, { status: 404 });
    return new NextResponse(img.body, {
      headers: { "Content-Type": img.type, "Cache-Control": "private, max-age=1800" },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
