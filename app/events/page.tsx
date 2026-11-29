"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, CalendarDays, MapPin, Plus } from "lucide-react";

type CampusEvent = { id: string; title: string; starts_at: string; ends_at: string | null; venue: string | null; event_rsvps: { count: number }[] };
const when = (d: string) => new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function EventsPage() {
  const router = useRouter();
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace("/login?next=/events"); return; }
      const { data, error: err } = await sb.from("campus_events")
        .select("id,title,starts_at,ends_at,venue,event_rsvps(count)").order("starts_at", { ascending: true }).limit(200);
      if (err) throw err;
      setEvents((data || []) as unknown as CampusEvent[]);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load events."); } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const now = Date.now();
  const isPast = (e: CampusEvent) => new Date(e.ends_at || e.starts_at).getTime() < now;
  const list = events.filter((e) => (tab === "past" ? isPast(e) : !isPast(e))).sort((a, b) => (tab === "past" ? -1 : 1) * (new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()));

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        <div className="mt-4 flex items-center justify-between"><h1 className="text-3xl font-black">Events</h1><Link href="/events/new" className="btn inline-flex items-center gap-1"><Plus size={16} /> New event</Link></div>
        <div className="mt-5 flex gap-2" role="tablist">
          {(["upcoming", "past"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={"quiet-button " + (tab === t ? "font-black" : "")}>{t === "upcoming" ? "Upcoming" : "Past"}</button>)}
        </div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {loading ? <p className="mt-6 text-sm text-slate-500">Loading…</p> : (
          <ul className="mt-5 space-y-3">
            {list.map((e) => (
              <li key={e.id}><Link href={`/events/${e.id}`} className="card block p-4">
                <b>{e.title}</b>
                <small className="mt-1 flex items-center gap-1 text-xs text-slate-500"><CalendarDays size={12} /> {when(e.starts_at)}</small>
                {e.venue && <small className="mt-1 flex items-center gap-1 text-xs text-slate-500"><MapPin size={12} /> {e.venue}</small>}
                <small className="mt-1 block text-xs text-violet-600">{e.event_rsvps?.[0]?.count ?? 0} going or interested</small>
              </Link></li>
            ))}
            {list.length === 0 && <li className="card p-6 text-center text-sm text-slate-500">{tab === "upcoming" ? "No upcoming events at your college yet. Create the first one." : "No past events."}</li>}
          </ul>
        )}
      </div>
    </main>
  );
}
