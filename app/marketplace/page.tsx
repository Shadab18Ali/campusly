"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, Plus } from "lucide-react";
import { CATEGORIES, CONDITIONS, conditionLabel, rupees, titleCase } from "@/lib/marketplace";

type Listing = { id: string; seller_id: string; title: string; price: number; category: string; condition: string; status: string; image_paths: string[] };

export default function MarketplacePage() {
  const router = useRouter();
  const [me, setMe] = useState("");
  const [listings, setListings] = useState<Listing[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [filters, setFilters] = useState({ term: "", category: "", condition: "", min: "", max: "" });
  const [mineOnly, setMineOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace("/login?next=/marketplace"); return; }
      setMe(user.id);
      let query = sb.from("listings").select("id,seller_id,title,price,category,condition,status,image_paths").order("created_at", { ascending: false }).limit(60);
      query = mineOnly ? query.eq("seller_id", user.id) : query.eq("status", "active");
      if (filters.category) query = query.eq("category", filters.category);
      if (filters.condition) query = query.eq("condition", filters.condition);
      if (filters.min) query = query.gte("price", Number(filters.min));
      if (filters.max) query = query.lte("price", Number(filters.max));
      if (filters.term.trim()) query = query.ilike("title", `%${filters.term.trim().replace(/[%_]/g, "")}%`);
      const { data, error: err } = await query;
      if (err) throw err;
      const rows = (data || []) as Listing[];
      setListings(rows);
      const firstPhotos = rows.map((r) => r.image_paths?.[0]).filter(Boolean) as string[];
      if (firstPhotos.length) {
        const { data: signed } = await sb.storage.from("marketplace-media").createSignedUrls(firstPhotos, 3600);
        setPhotos(Object.fromEntries((signed || []).filter((s) => s.path && s.signedUrl).map((s) => [s.path as string, s.signedUrl as string])));
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load listings."); } finally { setLoading(false); }
  }, [router, filters, mineOnly]);

  useEffect(() => { void load(); }, [load]);
  const set = (k: string, v: string) => setFilters((f) => ({ ...f, [k]: v }));

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        <div className="mt-4 flex items-center justify-between"><h1 className="text-3xl font-black">Marketplace</h1><Link href="/marketplace/new" className="btn inline-flex items-center gap-1"><Plus size={16} /> Sell something</Link></div>
        <p className="mt-2 text-sm text-slate-500">Buy and sell with students at your college. Payments are not handled here: message the seller and meet safely on campus.</p>
        <form onSubmit={(e) => { e.preventDefault(); void load(); }} className="card mt-5 grid gap-3 p-4 sm:grid-cols-2">
          <input className="input sm:col-span-2" placeholder="Search listings" value={filters.term} onChange={(e) => set("term", e.target.value)} aria-label="Search listings" />
          <select className="input" value={filters.category} onChange={(e) => set("category", e.target.value)} aria-label="Category"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</select>
          <select className="input" value={filters.condition} onChange={(e) => set("condition", e.target.value)} aria-label="Condition"><option value="">Any condition</option>{CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
          <input className="input" type="number" min={0} placeholder="Min ₹" value={filters.min} onChange={(e) => set("min", e.target.value)} aria-label="Minimum price" />
          <input className="input" type="number" min={0} placeholder="Max ₹" value={filters.max} onChange={(e) => set("max", e.target.value)} aria-label="Maximum price" />
          <button className="btn sm:col-span-2">Search</button>
        </form>
        <div className="mt-4 flex gap-2"><button className={"quiet-button " + (!mineOnly ? "font-black" : "")} onClick={() => setMineOnly(false)}>All listings</button><button className={"quiet-button " + (mineOnly ? "font-black" : "")} onClick={() => setMineOnly(true)}>My listings</button></div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {loading ? <p className="mt-6 text-sm text-slate-500">Loading…</p> : (
          <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
            {listings.map((l) => (
              <li key={l.id}><Link href={`/marketplace/${l.id}`} className="card block overflow-hidden">
                {l.image_paths?.[0] && photos[l.image_paths[0]] ? <img src={photos[l.image_paths[0]]} alt="" className="aspect-square w-full object-cover" /> : <div className="grid aspect-square place-items-center bg-slate-100 text-xs text-slate-400">No photo</div>}
                <div className="p-3"><b className="block truncate text-sm">{l.title}</b><span className="text-sm font-black">{rupees(l.price)}</span><small className="block text-xs text-slate-500">{conditionLabel(l.condition)} · {titleCase(l.category)}{l.status === "sold" ? " · SOLD" : ""}{l.seller_id === me ? " · yours" : ""}</small></div>
              </Link></li>
            ))}
            {listings.length === 0 && <li className="card col-span-full p-6 text-center text-sm text-slate-500">Nothing here yet. Be the first to list something.</li>}
          </ul>
        )}
      </div>
    </main>
  );
}
