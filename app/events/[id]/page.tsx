"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, CalendarDays, MapPin } from "lucide-react";

type Detail = {
  id: string; title: string; description: string | null; venue: string | null; starts_at: string; ends_at: string | null;
  image_path: string | null; organizer_id: string | null; profiles?: { full_name: string } | null;
};
type Rsvp = { user_id: string; status: "going" | "interested" };
const when = (d: string) => new Date(d).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });

export default function EventPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState("");
  const [event, setEvent] = useState<Detail | null>(null);
  const [rsvps, setRsvps] = useState<Rsvp[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [image, setImage] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace(`/login?next=/events/${id}`); return; }
      setMe(user.id);
      const [{ data: ev }, { data: rows }] = await Promise.all([
        sb.from("campus_events").select("id,title,description,venue,starts_at,ends_at,image_path,organizer_id,profiles!campus_events_organizer_id_fkey(full_name)").eq("id", id).maybeSingle(),
        sb.from("event_rsvps").select("user_id,status").eq("event_id", id),
      ]);
      setEvent(ev as unknown as Detail | null);
      setRsvps((rows || []) as Rsvp[]);
      const ids = (rows || []).map((r) => r.user_id);
      if (ids.length) {
        const { data: people } = await sb.from("profiles").select("id,full_name").in("id", ids);
        setNames(Object.fromEntries((people || []).map((p) => [p.id, p.full_name])));
      }
      if (ev?.image_path) {
        const { data: signed } = await sb.storage.from("campus-media").createSignedUrl(ev.image_path, 3600);
        setImage(signed?.signedUrl || "");
      }
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not load the event."); } finally { setLoading(false); }
  }, [id, router]);

  useEffect(() => { void load(); }, [load]);

  const mine = rsvps.find((r) => r.user_id === me)?.status;
  async function setStatus(status: "going" | "interested" | null) {
    const sb = createClient();
    const result = status === null
      ? await sb.from("event_rsvps").delete().eq("event_id", id).eq("user_id", me)
      : mine ? await sb.from("event_rsvps").update({ status }).eq("event_id", id).eq("user_id", me)
             : await sb.from("event_rsvps").insert({ event_id: id, user_id: me, status });
    if (result.error) setMessage(result.error.message); else { setMessage(""); await load(); }
  }
  async function remove() {
    if (!window.confirm("Delete this event?")) return;
    const { error } = await createClient().from("campus_events").delete().eq("id", id);
    if (error) setMessage(error.message); else router.push("/events");
  }

  if (!loading && !event) return <main className="px-5 py-10"><div className="mx-auto max-w-2xl"><Link href="/events" className="text-sm font-bold text-violet-600">← Events</Link><p className="card mt-6 p-6 text-sm text-slate-600">This event was not found, or it is at another college.</p></div></main>;

  const going = rsvps.filter((r) => r.status === "going");
  const interested = rsvps.filter((r) => r.status === "interested");

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/events" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Events</Link>
        {event && (
          <article className="card mt-4 overflow-hidden">
            {image && <img src={image} alt="" className="max-h-72 w-full object-cover" />}
            <div className="p-6">
              <h1 className="text-3xl font-black">{event.title}</h1>
              <p className="mt-3 flex items-center gap-2 text-sm"><CalendarDays size={16} /> {when(event.starts_at)}{event.ends_at ? ` – ${new Date(event.ends_at).toLocaleTimeString(undefined, { timeStyle: "short" })}` : ""}</p>
              {event.venue && <p className="mt-1 flex items-center gap-2 text-sm"><MapPin size={16} /> {event.venue}</p>}
              <p className="mt-1 text-sm text-slate-500">Organised by {event.profiles?.full_name || "a student"}</p>
              {event.description && <p className="mt-4 whitespace-pre-wrap break-words text-sm">{event.description}</p>}
              <div className="mt-5 flex flex-wrap gap-2">
                <button className={mine === "going" ? "btn" : "quiet-button"} onClick={() => void setStatus("going")} aria-pressed={mine === "going"}>Going</button>
                <button className={mine === "interested" ? "btn" : "quiet-button"} onClick={() => void setStatus("interested")} aria-pressed={mine === "interested"}>Interested</button>
                {mine && <button className="quiet-button" onClick={() => void setStatus(null)}>Cancel RSVP</button>}
                {event.organizer_id === me && <button className="quiet-button text-rose-600" onClick={() => void remove()}>Delete event</button>}
              </div>
              <p className="mt-3 text-xs text-slate-500">You will get a reminder the day before if you are going.</p>
            </div>
          </article>
        )}
        {message && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{message}</p>}
        <section className="mt-6">
          <h2 className="font-black">Going ({going.length})</h2>
          <ul className="mt-2 space-y-1 text-sm">{going.map((r) => <li key={r.user_id}><Link href={`/students/${r.user_id}`}>{names[r.user_id] || "Student"}</Link></li>)}{going.length === 0 && <li className="text-slate-500">No one yet.</li>}</ul>
          <h2 className="mt-5 font-black">Interested ({interested.length})</h2>
          <ul className="mt-2 space-y-1 text-sm">{interested.map((r) => <li key={r.user_id}><Link href={`/students/${r.user_id}`}>{names[r.user_id] || "Student"}</Link></li>)}{interested.length === 0 && <li className="text-slate-500">No one yet.</li>}</ul>
        </section>
      </div>
    </main>
  );
}
