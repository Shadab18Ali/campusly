"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, Flag, MessageSquare } from "lucide-react";
import { CATEGORIES, CONDITIONS, conditionLabel, rupees, titleCase } from "@/lib/marketplace";

type Detail = {
  id: string; seller_id: string; title: string; description: string | null; price: number; category: string; condition: string;
  status: "active" | "sold" | "removed"; image_paths: string[]; created_at: string; profiles?: { full_name: string } | null;
};

export default function ListingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState("");
  const [listing, setListing] = useState<Detail | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", price: "", category: "books", condition: "good" });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace(`/login?next=/marketplace/${id}`); return; }
      setMe(user.id);
      const { data } = await sb.from("listings")
        .select("id,seller_id,title,description,price,category,condition,status,image_paths,created_at,profiles!listings_seller_id_fkey(full_name)").eq("id", id).maybeSingle();
      const row = data as unknown as Detail | null;
      setListing(row);
      if (row) {
        setForm({ title: row.title, description: row.description || "", price: String(row.price), category: row.category, condition: row.condition });
        if (row.image_paths?.length) {
          const { data: signed } = await sb.storage.from("marketplace-media").createSignedUrls(row.image_paths, 3600);
          setPhotos((signed || []).map((s) => s.signedUrl).filter(Boolean) as string[]);
        }
      }
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not load the listing."); } finally { setLoading(false); }
  }, [id, router]);

  useEffect(() => { void load(); }, [load]);

  const mine = listing?.seller_id === me;
  async function run(action: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await action;
    if (error) setMessage(error.message); else { setMessage(""); setEditing(false); await load(); }
  }
  async function contactSeller() {
    if (!listing) return;
    const { data, error } = await createClient().rpc("start_direct_conversation", { p_other: listing.seller_id });
    if (error) setMessage(error.message); else router.push(`/messages/${data}`);
  }
  async function remove() {
    if (!listing || !window.confirm("Delete this listing?")) return;
    const sb = createClient();
    const { error } = await sb.from("listings").delete().eq("id", id);
    if (error) { setMessage(error.message); return; }
    if (listing.image_paths?.length) await sb.storage.from("marketplace-media").remove(listing.image_paths);
    router.push("/marketplace");
  }
  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    return run(createClient().from("listings").update({
      title: form.title.trim(), description: form.description.trim() || null, price: Number(form.price), category: form.category, condition: form.condition,
    }).eq("id", id));
  };

  if (!loading && !listing) return <main className="px-5 py-10"><div className="mx-auto max-w-2xl"><Link href="/marketplace" className="text-sm font-bold text-violet-600">← Marketplace</Link><p className="card mt-6 p-6 text-sm text-slate-600">This listing was not found, or it is at another college.</p></div></main>;

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/marketplace" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Marketplace</Link>
        {listing && (
          <article className="card mt-4 overflow-hidden">
            {photos.length > 0 && <div className="flex gap-2 overflow-x-auto bg-slate-100 p-2">{photos.map((src, i) => <img key={i} src={src} alt={`Photo ${i + 1} of ${listing.title}`} className="h-64 rounded object-cover" />)}</div>}
            <div className="p-6">
              {listing.status === "sold" && <p className="mb-2 inline-block rounded bg-slate-900 px-2 py-1 text-xs font-bold text-white">SOLD</p>}
              {editing ? (
                <form onSubmit={saveEdit} className="space-y-3">
                  <input className="input" required minLength={3} maxLength={100} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label="Title" />
                  <textarea className="input" rows={4} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} aria-label="Description" />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input className="input" type="number" min={0} step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} aria-label="Price" />
                    <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} aria-label="Category">{CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</select>
                    <select className="input" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} aria-label="Condition">{CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
                  </div>
                  <div className="flex gap-2"><button className="btn">Save</button><button type="button" className="quiet-button" onClick={() => setEditing(false)}>Cancel</button></div>
                </form>
              ) : (
                <>
                  <h1 className="text-3xl font-black">{listing.title}</h1>
                  <p className="mt-2 text-2xl font-black">{rupees(listing.price)}</p>
                  <p className="mt-1 text-sm text-slate-500">{conditionLabel(listing.condition)} · {titleCase(listing.category)} · listed {new Date(listing.created_at).toLocaleDateString()}</p>
                  {listing.description && <p className="mt-4 whitespace-pre-wrap break-words text-sm">{listing.description}</p>}
                  <p className="mt-4 text-sm">Seller: <Link href={`/students/${listing.seller_id}`} className="font-bold text-violet-600">{listing.profiles?.full_name || "Student"}</Link></p>
                </>
              )}
              {!editing && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {!mine && listing.status === "active" && <button className="btn inline-flex items-center gap-2" onClick={() => void contactSeller()}><MessageSquare size={16} /> Message seller</button>}
                  {!mine && <Link href={`/report?type=listing&id=${listing.id}`} className="quiet-button inline-flex items-center gap-2"><Flag size={14} /> Report</Link>}
                  {mine && <button className="quiet-button" onClick={() => setEditing(true)}>Edit</button>}
                  {mine && <button className="quiet-button" onClick={() => void run(createClient().from("listings").update({ status: listing.status === "sold" ? "active" : "sold" }).eq("id", id))}>{listing.status === "sold" ? "Mark as available" : "Mark as sold"}</button>}
                  {mine && <button className="quiet-button text-rose-600" onClick={() => void remove()}>Delete</button>}
                </div>
              )}
              {!mine && <p className="mt-4 text-xs text-slate-500">Meet in a public place on campus. Never share OTPs, bank details or pay in advance for items you have not seen.</p>}
            </div>
          </article>
        )}
        {message && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{message}</p>}
      </div>
    </main>
  );
}
