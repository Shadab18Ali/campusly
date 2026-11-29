"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, BadgeCheck, Save } from "lucide-react";

type Profile = { full_name: string; department: string; course: string; graduation_year: number; bio: string; is_private: boolean };

export default function ProfilePage() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [verified, setVerified] = useState(false);
  const [college, setCollege] = useState("");
  const [profile, setProfile] = useState<Profile>({ full_name: "", department: "", course: "", graduation_year: 2027, bio: "", is_private: false });
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user }, error: authError } = await sb.auth.getUser();
      if (authError || !user) { router.replace("/login?next=/profile"); return; }
      setUserId(user.id); setEmail(user.email ?? "");
      const { data, error } = await sb.from("profiles")
        .select("full_name,department,course,graduation_year,bio,is_private,is_verified,avatar_path,cover_path,colleges(name)").eq("id", user.id).single();
      if (error) throw error;
      const row = data as unknown as { full_name: string; department: string | null; course: string | null; graduation_year: number | null; bio: string | null; is_private: boolean; is_verified: boolean; avatar_path: string | null; cover_path: string | null; colleges?: { name: string } | null };
      setProfile({ full_name: row.full_name ?? "", department: row.department ?? "", course: row.course ?? "", graduation_year: row.graduation_year ?? 2027, bio: row.bio ?? "", is_private: row.is_private });
      setVerified(row.is_verified); setCollege(row.colleges?.name ?? "");
      setAvatarPath(row.avatar_path); setCoverPath(row.cover_path);
      const paths = [row.avatar_path, row.cover_path].filter(Boolean) as string[];
      if (paths.length) {
        const { data: signed } = await sb.storage.from("profile-media").createSignedUrls(paths, 3600);
        setUrls(Object.fromEntries((signed || []).filter((s) => s.path && s.signedUrl).map((s) => [s.path as string, s.signedUrl as string])));
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load your profile."); } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);
  const change = <K extends keyof Profile>(key: K, value: Profile[K]) => setProfile((p) => ({ ...p, [key]: value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(""); setSuccess("");
    try {
      const sb = createClient();
      const { error } = await sb.from("profiles").update({
        full_name: profile.full_name.trim(), department: profile.department.trim() || null, course: profile.course.trim() || null,
        graduation_year: profile.graduation_year, bio: profile.bio.trim() || null, is_private: profile.is_private,
      }).eq("id", userId);
      if (error) throw error;
      setSuccess("Your profile has been saved.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your profile."); } finally { setSaving(false); }
  }

  async function upload(kind: "avatar" | "cover", file: File) {
    setError(""); setSuccess("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) { setError("Choose a JPG, PNG or WebP image under 5 MB."); return; }
    try {
      const sb = createClient();
      const path = `${userId}/${kind}-${crypto.randomUUID()}`;
      const up = await sb.storage.from("profile-media").upload(path, file, { contentType: file.type });
      if (up.error) throw up.error;
      const old = kind === "avatar" ? avatarPath : coverPath;
      const { error } = await sb.from("profiles").update(kind === "avatar" ? { avatar_path: path } : { cover_path: path }).eq("id", userId);
      if (error) throw error;
      if (old) await sb.storage.from("profile-media").remove([old]);
      setSuccess(kind === "avatar" ? "Profile photo updated." : "Cover photo updated.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not upload the image."); }
  }

  return (
    <main className="min-h-screen px-5 py-10">
      <div className="mx-auto max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Dashboard</Link>
        <section className="card mt-6 overflow-hidden">
          <div className="h-36 bg-slate-200">{coverPath && urls[coverPath] && <img src={urls[coverPath]} alt="Cover" className="h-full w-full object-cover" />}</div>
          <div className="p-7 sm:p-9">
            <div className="-mt-16 flex items-end gap-4">
              <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-white bg-violet-100 text-3xl font-black text-violet-600">
                {avatarPath && urls[avatarPath] ? <img src={urls[avatarPath]} alt="Profile" className="h-full w-full object-cover" /> : (profile.full_name || "S").slice(0, 1).toUpperCase()}
              </div>
              <div className="pb-1"><h1 className="flex items-center gap-2 text-2xl font-black">{profile.full_name || "Your profile"}{verified && <span title="Verified student" aria-label="Verified student"><BadgeCheck className="text-blue-600" size={22} /></span>}</h1>{college && <p className="text-sm text-slate-500">{college}</p>}</div>
            </div>
            {loading ? <p className="mt-8 text-sm text-slate-500">Loading your profile…</p> : (
              <>
                <div className="mt-5 flex flex-wrap gap-3 text-sm">
                  <label className="quiet-button cursor-pointer">Change photo<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload("avatar", f); e.currentTarget.value = ""; }} /></label>
                  <label className="quiet-button cursor-pointer">Change cover<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload("cover", f); e.currentTarget.value = ""; }} /></label>
                  <Link href={`/students/${userId}`} className="quiet-button">View public profile</Link>
                </div>
                <form onSubmit={save} className="mt-7 space-y-5">
                  <label className="block text-sm font-bold">Full name<input required maxLength={80} className="input mt-2" value={profile.full_name} onChange={(e) => change("full_name", e.target.value)} /></label>
                  <label className="block text-sm font-bold">Email<input disabled className="input mt-2 bg-slate-50 text-slate-500" value={email} /><span className="mt-1 block text-xs font-normal text-slate-400">Your email is private. Changes are managed through account settings.</span></label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-bold">Department<input maxLength={100} className="input mt-2" value={profile.department} onChange={(e) => change("department", e.target.value)} /></label>
                    <label className="block text-sm font-bold">Course<input maxLength={100} className="input mt-2" value={profile.course} onChange={(e) => change("course", e.target.value)} /></label>
                    <label className="block text-sm font-bold sm:col-span-2">Graduation year<input required type="number" min={2020} max={2045} className="input mt-2" value={profile.graduation_year} onChange={(e) => change("graduation_year", Number(e.target.value))} /></label>
                  </div>
                  <label className="block text-sm font-bold">About you <span className="font-normal text-slate-400">(max 280 characters)</span><textarea maxLength={280} rows={4} className="input mt-2 resize-y" value={profile.bio} onChange={(e) => change("bio", e.target.value)} /><span className="mt-1 block text-right text-xs font-normal text-slate-400">{profile.bio.length}/280</span></label>
                  <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-4 text-sm"><input type="checkbox" className="mt-1" checked={profile.is_private} onChange={(e) => change("is_private", e.target.checked)} /><span><b>Private account</b><span className="block text-slate-500">Only your friends can see your posts and stories. Your name, photo and college stay visible to verified students.</span></span></label>
                  {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
                  {success && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
                  <button disabled={saving} className="btn w-full gap-2"><Save size={16} />{saving ? "Saving…" : "Save profile"}</button>
                </form>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
