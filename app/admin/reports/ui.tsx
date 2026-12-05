"use client";
import { useCallback, useEffect, useState } from "react";

type Item = { id: string; target_type: string; target_id: string; reason: string; details: string | null; created_at: string; preview: string; owner_id: string | null; already_hidden: boolean };

export default function ReportsUI() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    setError("");
    const r = await fetch("/api/admin/reports", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error || "Could not load reports."); setItems([]); return; }
    setItems(j.items);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function act(id: string, decision: "dismiss" | "hide" | "suspend") {
    if (decision === "suspend" && !confirm("Suspend this student? They will lose access until you restore them in the database.")) return;
    setBusy(id); setError("");
    const r = await fetch("/api/admin/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, decision }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) setError(j.error || "Action failed."); else await load();
  }
  return (
    <section className="mt-6">
      {error && <p role="alert" className="banner error">{error}</p>}
      {items === null ? <p className="text-sm text-slate-500">Loading…</p> : items.length === 0 ? <p className="text-sm text-slate-500">No open reports. 🎉</p> :
        items.map((i) => <article key={i.id} className="card mt-4 p-5">
          <p className="text-xs font-bold uppercase text-slate-500">{i.target_type} · {i.reason} · {new Date(i.created_at).toLocaleString()}</p>
          <p className="mt-2 text-sm leading-6">{i.preview}</p>
          {i.details && <p className="mt-2 text-xs text-slate-500">Reporter note: {i.details}</p>}
          {i.already_hidden && <p className="mt-2 text-xs font-bold text-amber-700">Already hidden / suspended</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn" disabled={busy === i.id} onClick={() => void act(i.id, "dismiss")}>Dismiss</button>
            {i.target_type !== "profile" && <button className="btn" disabled={busy === i.id} onClick={() => void act(i.id, "hide")}>Hide content</button>}
            <button className="btn" disabled={busy === i.id} onClick={() => void act(i.id, "suspend")}>Suspend account</button>
          </div>
        </article>)}
    </section>
  );
}
