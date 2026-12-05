import type { createClient } from "@/lib/supabase/client";
import { isMissing } from "@/lib/db";

export type CampusEvent = { id: string; title: string; starts_at: string; venue: string | null; organizer?: string | null; description?: string | null };
export type Club = { id: string; name: string; description: string | null };

const BASE = "id,title,starts_at,venue";
type SB = ReturnType<typeof createClient>;

// Newer columns (organizer, description) come from migration 0016; fall back if it has not run.
export async function fetchEvents(sb: SB, opts: { limit?: number; ids?: string[]; upcoming?: boolean; search?: string } = {}) {
  const run = async (cols: string) => {
    let q = sb.from("campus_events").select(cols).order("starts_at", { ascending: true }).limit(opts.limit ?? 30);
    if (opts.upcoming !== false) q = q.gte("starts_at", new Date().toISOString());
    if (opts.ids) q = q.in("id", opts.ids);
    if (opts.search) q = q.ilike("title", opts.search);
    return q;
  };
  let res = await run(BASE + ",organizer,description");
  if (res.error && isMissing(res.error)) res = await run(BASE);
  return ((res.data || []) as unknown as CampusEvent[]);
}
export const fetchUpcomingEvents = (sb: SB, limit = 20) => fetchEvents(sb, { limit });
