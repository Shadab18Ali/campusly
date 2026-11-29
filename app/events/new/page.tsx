"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft } from "lucide-react";

export default function NewEventPage() {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", description: "", venue: "", starts_at: "", ends_at: "" });
  const [image, setImage] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) { router.replace("/login?next=/events/new"); return; }
      const { data: profile } = await sb.from("profiles").select("college_id").eq("id", user.id).maybeSingle();
      if (!profile?.college_id) throw new Error("Add your college to your profile before creating an event.");
      if (ends(form) && new Date(form.ends_at) < new Date(form.starts_at)) throw new Error("The end time must be after the start time.");
      let imagePath: string | null = null;
      if (image) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(image.type) || image.size > 8 * 1024 * 1024) throw new Error("Choose a JPG, PNG or WebP image under 8 MB.");
        imagePath = `${user.id}/event-${crypto.randomUUID()}`;
        const up = await sb.storage.from("campus-media").upload(imagePath, image, { contentType: image.type });
        if (up.error) throw up.error;
      }
      const { data, error: err } = await sb.from("campus_events").insert({
        college_id: profile.college_id, organizer_id: user.id, title: form.title.trim(),
        description: form.description.trim() || null, venue: form.venue.trim() || null,
        starts_at: new Date(form.starts_at).toISOString(), ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null, image_path: imagePath,
      }).select("id").single();
      if (err) throw err;
      router.push(`/events/${data.id}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create the event."); } finally { setBusy(false); }
  }
  const ends = (f: typeof form) => Boolean(f.ends_at);

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-xl">
        <Link href="/events" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Events</Link>
        <h1 className="mt-4 text-3xl font-black">New event</h1>
        <form onSubmit={submit} className="card mt-6 space-y-4 p-6">
          <label className="block text-sm font-bold">Title<input className="input mt-2" required minLength={2} maxLength={120} value={form.title} onChange={(e) => change("title", e.target.value)} /></label>
          <label className="block text-sm font-bold">Description<textarea className="input mt-2" rows={4} maxLength={2000} value={form.description} onChange={(e) => change("description", e.target.value)} /></label>
          <label className="block text-sm font-bold">Location<input className="input mt-2" maxLength={120} value={form.venue} onChange={(e) => change("venue", e.target.value)} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-bold">Starts<input type="datetime-local" required className="input mt-2" value={form.starts_at} onChange={(e) => change("starts_at", e.target.value)} /></label>
            <label className="block text-sm font-bold">Ends <span className="font-normal text-slate-400">(optional)</span><input type="datetime-local" className="input mt-2" value={form.ends_at} onChange={(e) => change("ends_at", e.target.value)} /></label>
          </div>
          <label className="block text-sm font-bold">Image <span className="font-normal text-slate-400">(optional)</span><input type="file" accept="image/jpeg,image/png,image/webp" className="mt-2 block w-full text-sm" onChange={(e) => setImage(e.target.files?.[0] || null)} /></label>
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          <button className="btn w-full" disabled={busy}>{busy ? "Creating…" : "Create event"}</button>
        </form>
      </div>
    </main>
  );
}
