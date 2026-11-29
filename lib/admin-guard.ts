import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/supabase/admin-auth";

// Browser-sent Origin must match this host (blocks cross-site form posts).
export function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.get("host"); } catch { return false; }
}

// Returns the signed-in administrator, or a ready-made error response.
export async function requireAdmin(request: NextRequest, options: { write?: boolean } = {}) {
  if (options.write && !isSameOrigin(request)) {
    return { response: NextResponse.json({ error: "Cross-site request blocked." }, { status: 403 }) } as const;
  }
  const { user, isAdmin } = await getAdminSession();
  if (!user) return { response: NextResponse.json({ error: "Please log in." }, { status: 401 }) } as const;
  if (!isAdmin) return { response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) } as const;
  return { user } as const;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
