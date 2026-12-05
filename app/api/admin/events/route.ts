import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/supabase/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/http";

export const dynamic = "force-dynamic";
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function GET() {
  const { user, isAdmin } = await getAdminSession();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const a = createAdminClient();
    const [colleges, events, clubs] = await Promise.all([
      a.from("colleges").select("id,name").order("name").limit(500),
      a.from("campus_events").select("id,college_id,title,starts_at,venue").order("starts_at", { ascending: false }).limit(100),
      a.from("clubs").select("id,college_id,name,description").order("name").limit(100),
    ]);
    if (colleges.error || events.error || clubs.error) throw colleges.error || events.error || clubs.error;
    return NextResponse.json({ colleges: colleges.data, events: events.data, clubs: clubs.data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { console.error("Admin events list failed:", e); return NextResponse.json({ error: "Could not load events and clubs." }, { status: 500 }); }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Cross-site request blocked." }, { status: 403 });
  const { user, isAdmin } = await getAdminSession();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const p = await request.json().catch(() => null);
  const action = p?.action;
  try {
    const a = createAdminClient();
    let target = "", id: string | null = null, note = "";
    if (action === "create_event") {
      const title = str(p.title, 120), when = new Date(p.starts_at);
      if (title.length < 3 || !p.college_id || isNaN(+when)) return NextResponse.json({ error: "Enter a title, college and valid date." }, { status: 400 });
      const row: Record<string, unknown> = { college_id: p.college_id, title, starts_at: when.toISOString(), venue: str(p.venue, 120) || null };
      let r = await a.from("campus_events").insert({ ...row, organizer: str(p.organizer, 120) || null, description: str(p.description, 600) || null }).select("id").single();
      if (r.error && /organizer|description/.test(r.error.message)) r = await a.from("campus_events").insert(row).select("id").single();
      if (r.error) throw r.error;
      target = "event"; id = r.data.id; note = title;
    } else if (action === "delete_event" || action === "delete_club") {
      const table = action === "delete_event" ? "campus_events" : "clubs";
      if (!p.id) return NextResponse.json({ error: "Missing id." }, { status: 400 });
      const r = await a.from(table).delete().eq("id", p.id);
      if (r.error) throw r.error;
      target = table === "clubs" ? "club" : "event"; id = p.id;
    } else if (action === "create_club") {
      const name = str(p.name, 80);
      if (name.length < 2 || !p.college_id) return NextResponse.json({ error: "Enter a club name and college." }, { status: 400 });
      const r = await a.from("clubs").insert({ college_id: p.college_id, name, description: str(p.description, 300) || null }).select("id").single();
      if (r.error) throw r.error;
      target = "club"; id = r.data.id; note = name;
    } else return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    await a.from("admin_actions").insert({ admin_email: user.email || "", action, target_type: target, target_id: id, note });
    return NextResponse.json({ success: true });
  } catch (e) { console.error("Admin events action failed:", e); return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save." }, { status: 400 }); }
}
