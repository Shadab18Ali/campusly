import type { NextRequest } from "next/server";

// Reject cross-site form posts: a browser-sent Origin must match this host.
export function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.get("host"); } catch { return false; }
}
