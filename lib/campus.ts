import type { createClient } from "@/lib/supabase/client";

export type CampusEvent = { id: string; title: string; starts_at: string; venue: string | null };
export type Club = { id: string; name: string; description: string | null };

export async function fetchUpcomingEvents(sb: ReturnType<typeof createClient>, limit = 20) {
  const { data } = await sb
    .from("campus_events")
    .select("id,title,starts_at,venue")
    .gte("starts_at", new Date().toISOString())
    .order("starts_at", { ascending: true })
    .limit(limit);
  return (data || []) as CampusEvent[];
}
