"use client";
import { useCallback, useEffect, useState } from "react";

type College = { id: string; name: string };
type Ev = { id: string; college_id: string; title: string; starts_at: string; venue: string | null };
type Cl = { id: string; college_id: string; name: string; description: string | null };

export default function EventsUI() {
  const [data, setData] = useState<{ colleges: College[]; events: Ev[]; clubs: Cl[] } | null>(null);
  const [error, setError] = useState(""); const [ok, setOk] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/events", { cache: "no-store" }); const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error || "Could not load."); return; } setData(j);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function send(body: Record<string, unknown>) {
    setError(""); setOk("");
    const r = await fetch("/api/admin/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error || "Failed."); return false; }
    setOk("Saved."); await load(); return true;
  }
  async function addEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f));
    if (await send({ action: "create_event", ...d })) f.reset();
  }
  async function addClub(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f));
    if (await send({ action: "create_club", ...d })) f.reset();
  }
  const name = (id: string) => data?.colleges.find((c) => c.id === id)?.name || "";
  const picker = <select name="college_id" required className="input mt-2"><option value="">Choose college…</option>{data?.colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>;
  return (
    <div className="mt-6">
      {error && <p role="alert" className="banner error">{error}</p>}{ok && <p role="status" className="banner">{ok}</p>}
      {!data ? <p className="text-sm text-slate-500">Loading…</p> : <>
        <form onSubmit={addEvent} className="card p-5 space-y-3"><h2 className="font-black">New event</h2>
          <label className="block text-sm font-bold">College{picker}</label>
          <input name="title" required minLength={3} maxLength={120} placeholder="Title" className="input" />
          <input name="starts_at" required type="datetime-local" className="input" />
          <input name="venue" maxLength={120} placeholder="Venue (optional)" className="input" />
          <input name="organizer" maxLength={120} placeholder="Organizer (optional)" className="input" />
          <textarea name="description" maxLength={600} placeholder="Description (optional)" className="input" rows={3} />
          <button className="btn">Add event</button></form>
        <h3 className="mt-6 text-sm font-black uppercase">Events</h3>
        {data.events.length === 0 ? <p className="text-sm text-slate-500 mt-2">None yet.</p> : data.events.map((x) => <div key={x.id} className="card mt-2 p-4 flex justify-between gap-3 items-center"><div><b>{x.title}</b><p className="text-xs text-slate-500">{new Date(x.starts_at).toLocaleString()} · {x.venue || "no venue"} · {name(x.college_id)}</p></div><button className="btn" onClick={() => confirm("Delete this event?") && void send({ action: "delete_event", id: x.id })}>Delete</button></div>)}
        <form onSubmit={addClub} className="card mt-8 p-5 space-y-3"><h2 className="font-black">New club</h2>
          <label className="block text-sm font-bold">College{picker}</label>
          <input name="name" required minLength={2} maxLength={80} placeholder="Club name" className="input" />
          <textarea name="description" maxLength={300} placeholder="Description (optional)" className="input" rows={2} />
          <button className="btn">Add club</button></form>
        <h3 className="mt-6 text-sm font-black uppercase">Clubs</h3>
        {data.clubs.length === 0 ? <p className="text-sm text-slate-500 mt-2">None yet.</p> : data.clubs.map((x) => <div key={x.id} className="card mt-2 p-4 flex justify-between gap-3 items-center"><div><b>{x.name}</b><p className="text-xs text-slate-500">{name(x.college_id)}</p></div><button className="btn" onClick={() => confirm("Delete this club?") && void send({ action: "delete_club", id: x.id })}>Delete</button></div>)}
      </>}
    </div>
  );
}
