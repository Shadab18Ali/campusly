"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft } from "lucide-react";
import { CATEGORIES, CONDITIONS, titleCase } from "@/lib/marketplace";

export default function NewListingPage() {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", description: "", price: "", category: "books", condition: "good" });
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const uploaded: string[] = [];
    const sb = createClient();
    try {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace("/login?next=/marketplace/new"); return; }
      const { data: profile } = await sb.from("profiles").select("college_id").eq("id", user.id).maybeSingle();
      if (!profile?.college_id) throw new Error("Add your college to your profile before listing an item.");
      const price = Number(form.price);
      if (!Number.isFinite(price) || price < 0) throw new Error("Enter a valid price.");
      if (files.length > 5) throw new Error("You can add up to 5 photos.");
      for (const file of files) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error("Photos must be JPG, PNG or WebP under 5 MB each.");
        const path = `${user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "")}`;
        const up = await sb.storage.from("marketplace-media").upload(path, file, { contentType: file.type });
        if (up.error) throw up.error;
        uploaded.push(path);
      }
      const { data, error: err } = await sb.from("listings").insert({
        seller_id: user.id, college_id: profile.college_id, title: form.title.trim(), description: form.description.trim() || null,
        price, category: form.category, condition: form.condition, image_paths: uploaded,
      }).select("id").single();
      if (err) throw err;
      router.push(`/marketplace/${data.id}`);
    } catch (e) {
      if (uploaded.length) await sb.storage.from("marketplace-media").remove(uploaded);
      setError(e instanceof Error ? e.message : "Could not create the listing.");
    } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-xl">
        <Link href="/marketplace" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Marketplace</Link>
        <h1 className="mt-4 text-3xl font-black">Sell something</h1>
        <form onSubmit={submit} className="card mt-6 space-y-4 p-6">
          <label className="block text-sm font-bold">Title<input className="input mt-2" required minLength={3} maxLength={100} value={form.title} onChange={(e) => change("title", e.target.value)} /></label>
          <label className="block text-sm font-bold">Description<textarea className="input mt-2" rows={4} maxLength={2000} value={form.description} onChange={(e) => change("description", e.target.value)} /></label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-bold">Price (₹)<input className="input mt-2" type="number" min={0} step="0.01" required value={form.price} onChange={(e) => change("price", e.target.value)} /></label>
            <label className="block text-sm font-bold">Category<select className="input mt-2" value={form.category} onChange={(e) => change("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</select></label>
            <label className="block text-sm font-bold">Condition<select className="input mt-2" value={form.condition} onChange={(e) => change("condition", e.target.value)}>{CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          </div>
          <label className="block text-sm font-bold">Photos <span className="font-normal text-slate-400">(up to 5)</span><input type="file" multiple accept="image/jpeg,image/png,image/webp" className="mt-2 block w-full text-sm" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} /></label>
          <p className="text-xs text-slate-500">Payments are not handled on Campusly. Meet in a public place on campus, and never share OTPs or bank details.</p>
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          <button className="btn w-full" disabled={busy}>{busy ? "Publishing…" : "Publish listing"}</button>
        </form>
      </div>
    </main>
  );
}
