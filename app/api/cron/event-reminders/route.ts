import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Called daily by Vercel Cron. Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("send_event_reminders");
    if (error) throw error;
    return NextResponse.json({ reminders: data });
  } catch (error) {
    console.error("Event reminders failed:", error);
    return NextResponse.json({ error: "Could not send reminders." }, { status: 500 });
  }
}
