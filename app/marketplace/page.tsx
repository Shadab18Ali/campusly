"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import CampusShell from "../components/CampusShell";
import ReportDialog from "../components/ReportDialog";
import { useCampus } from "../components/useCampus";
import { isMissing, rupees } from "@/lib/db";
import { stamp } from "@/lib/format";

type L = { id: string; seller_id: string; title: string; description: string | null; price_inr: number | null; category: string; image_path: string | null; status: "active" | "sold"; created_at: string; profiles?: { full_name: string } | null };
const CATS = ["books", "electronics", "furniture", "clothing", "tickets", "other"];
const IMG_OK = ["image/jpeg", "image/png", "image/webp"];

export default function Marketplace() {
  const campus = useCampus("/marketplace");
  const { sb, me } = campus;
  const [items, setItems] = useState<L[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [cat, setCat] = useState("all");
  const [off, setOff] = useState(false);
  const [sell, setSell] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!sb || !me?.verified) return;
    const r = await sb.from("listings").select("id,seller_id,title,description,price_inr,category,image_path,status,created_at,profiles!listings_seller_id_fkey(full_name)").order("created_at", { ascending: false }).limit(60);
    if (r.error) { if (isMissing(r.error)) setOff(true); else setNote("Couldn’t load listings."); setItems([]); return; }
    const rows = (r.data || []) as unknown as L[];
    setItems(rows);
    const pairs = await Promise.all(rows.filter((x) => x.image_path).map(async (x) => [x.id, (await sb.storage.from("campus-media").createSignedUrl(x.image_path!, 3600)).data?.signedUrl || ""] as const));
    setUrls(Object.fromEntries(pairs));
  }, [sb, me]);
  useEffect(() => { void load(); }, [load]);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!sb || !me?.collegeId) { setNote("Add your college to your profile first."); return; }
    const f = e.currentTarget; const fd = new FormData(f);
    const file = fd.get("photo") as File;
    setBusy(true); setNote("");
    let image_path: string | null = null;
    if (file && file.size) {
      if (!IMG_OK.includes(file.type) || file.size > 8 * 1024 * 1024) { setNote("Photo must be a JPG, PNG or WebP under 8 MB."); setBusy(false); return; }
      const path = me.id + "/listing-" + crypto.randomUUID();
      const up = await sb.storage.from("campus-media").upload(path, file, { contentType: file.type });
      if (up.error) { setNote(up.error.message); setBusy(false); return; }
      image_path = path;
    }
    const { error } = await sb.from("listings").insert({ seller_id: me.id, college_id: me.collegeId, title: String(fd.get("title")).trim(), description: String(fd.get("description") || "").trim() || null, price_inr: Number(fd.get("price")), category: fd.get("category"), image_path });
    setBusy(false);
    if (error) { setNote(error.message); return; }
    f.reset(); setSell(false); await load();
  }
  async function setStatus(l: L, status: "active" | "sold") { if (!sb) return; const { error } = await sb.from("listings").update({ status, updated_at: new Date().toISOString() }).eq("id", l.id); if (error) setNote(error.message); else await load(); }
  async function remove(l: L) { if (!sb || !confirm("Delete this listing?")) return; const { error } = await sb.from("listings").delete().eq("id", l.id); if (error) { setNote(error.message); return; } if (l.image_path) await sb.storage.from("campus-media").remove([l.image_path]); await load(); }

  const shown = (items || []).filter((l) => cat === "all" || l.category === cat);
  return (
    <CampusShell active="marketplace" campus={campus}>
      <div className="feed-heading"><div><p className="section-kicker">CAMPUSLY / BUY &amp; SELL</p><h1>Marketplace</h1></div>{me?.verified && !off && <button className="primary-button create-btn" onClick={() => setSell(!sell)}><Plus size={16} /> Sell something</button>}</div>
      {note && <p role="alert" className="banner error">{note} <button onClick={() => setNote("")} aria-label="Dismiss">×</button></p>}
      {me && !me.verified && <p className="banner error">Verify your student status to use the marketplace. <Link className="text-link" href="/verify">Verify →</Link></p>}
      {off && <div className="empty-state"><h2>Marketplace is being set up</h2><p>It will be available shortly.</p></div>}
      {sell && <form className="composer" onSubmit={create}>
        <input name="title" required minLength={3} maxLength={100} placeholder="What are you selling?" aria-label="Title" className="input" />
        <textarea name="description" maxLength={1000} placeholder="Condition, edition, pickup spot…" aria-label="Description" />
        <div className="composer-actions"><input name="price" type="number" required min={0} max={10000000} placeholder="Price in ₹ (0 = free)" aria-label="Price" className="input" />
          <select name="category" className="input" aria-label="Category">{CATS.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div className="composer-actions"><input name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Photo" /><button className="primary-button" disabled={busy}>{busy ? "Listing…" : "List it"}</button></div>
        <p className="saved-note">Only verified students of your college can see your listing. Meet in public places on campus.</p>
      </form>}
      {!off && me?.verified && <>
        <div className="chip-row" role="group" aria-label="Category">{["all", ...CATS].map((c) => <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c === "all" ? "All" : c[0].toUpperCase() + c.slice(1)}</button>)}</div>
        {items === null ? <div className="skeleton card-sk" /> : shown.length === 0 ? <div className="empty-state"><h2>Nothing listed yet</h2><p>Textbooks, calculators, cycles — be the first to list something.</p></div> :
          <div className="listing-grid">{shown.map((l) => <article key={l.id} className={"listing" + (l.status === "sold" ? " sold" : "")}>
            {urls[l.id] && <img src={urls[l.id]} alt="" />}
            <div><span className="kind-tag">{l.category.toUpperCase()}{l.status === "sold" ? " · SOLD" : ""}</span><h3>{l.title}</h3><p className="price">{rupees(l.price_inr)}</p>{l.description && <p className="event-desc">{l.description}</p>}
              <small>{l.profiles?.full_name || "Student"} · {stamp(l.created_at)}</small>
              <div className="rsvp-row">
                {l.seller_id === me.id ? <><button className="chip small" onClick={() => void setStatus(l, l.status === "sold" ? "active" : "sold")}>{l.status === "sold" ? "Mark available" : "Mark sold"}</button><button className="chip small" onClick={() => void remove(l)}>Delete</button></>
                  : <>{l.status === "active" && <Link className="chip small" href={`/messages/${l.seller_id}?listing=${l.id}`}>Message seller</Link>}<button className="chip small" onClick={() => setReport(l.id)}>Report</button></>}
              </div></div></article>)}</div>}
      </>}
      {report && sb && me && <ReportDialog sb={sb} me={me} type="listing" targetId={report} onClose={() => setReport(null)} onDone={(m) => { setReport(null); setNote(m); }} />}
    </CampusShell>
  );
}
