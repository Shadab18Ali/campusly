import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/supabase/admin-auth";

export const dynamic = "force-dynamic";

// Lets the UI show the Admin link to admins. The real checks stay on every admin page and API route.
export async function GET() {
  try {
    const { isAdmin } = await getAdminSession();
    return NextResponse.json({ admin: isAdmin }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ admin: false });
  }
}
