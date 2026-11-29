"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, CheckCircle2, Clock3, LockKeyhole, ShieldCheck, UploadCloud, XCircle } from "lucide-react";

type Request = { id: string; status: "pending" | "approved" | "rejected" | "resubmission_required"; review_reason: string | null; submitted_at: string; reviewed_at: string | null };

export default function Verify() {
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState("college_id");
  const [latest, setLatest] = useState<Request | null>(null);
  const [verified, setVerified] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const [{ data: profile }, { data: rows }] = await Promise.all([
        sb.from("profiles").select("is_verified").eq("id", user.id).maybeSingle(),
        sb.from("student_verifications").select("id,status,review_reason,submitted_at,reviewed_at")
          .eq("user_id", user.id).order("submitted_at", { ascending: false }).limit(1),
      ]);
      setVerified(Boolean(profile?.is_verified));
      setLatest((rows && rows[0]) as Request | null);
    } catch { /* the form below still works */ } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("Log in before submitting.");
      if (file.size > 5242880) throw new Error("File must be smaller than 5 MB.");
      if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) throw new Error("Use JPG, PNG or PDF.");
      const path = user.id + "/" + crypto.randomUUID() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const up = await sb.storage.from("student-verification").upload(path, file, { contentType: file.type });
      if (up.error) throw up.error;
      const ins = await sb.from("student_verifications").insert({ user_id: user.id, document_path: path, document_type: kind, status: "pending" });
      if (ins.error) throw ins.error;
      setMessage("Submitted securely. Your status is pending review.");
      setFile(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit. Please try again.");
    } finally { setBusy(false); }
  }

  const pending = latest?.status === "pending";
  const rejected = latest && (latest.status === "rejected" || latest.status === "resubmission_required");

  return (
    <main className="grid min-h-screen place-items-center px-5 py-10">
      <div className="card w-full max-w-2xl p-8">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Dashboard</Link>
        <span className="eyebrow mt-6"><ShieldCheck size={14} className="inline" /> Student verification</span>
        <h1 className="mt-4 text-3xl font-black">Let us make this your campus.</h1>
        <p className="mt-3 leading-7 text-slate-500">Upload one current official student document. An administrator must approve it before a verified badge is shown.</p>

        {!loading && verified && (
          <div role="status" className="mt-6 flex items-start gap-3 rounded-xl bg-emerald-50 p-4 text-emerald-800"><CheckCircle2 className="mt-0.5 shrink-0" size={20} /><div><b>You are verified.</b><p className="mt-1 text-sm">You have full access to the campus network.</p></div></div>
        )}
        {!loading && !verified && pending && (
          <div role="status" className="mt-6 flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-amber-900"><Clock3 className="mt-0.5 shrink-0" size={20} /><div><b>Your request is waiting for review.</b><p className="mt-1 text-sm">Submitted {new Date(latest!.submitted_at).toLocaleString()}. You do not need to upload again.</p></div></div>
        )}
        {!loading && !verified && rejected && (
          <div role="alert" className="mt-6 flex items-start gap-3 rounded-xl bg-rose-50 p-4 text-rose-800"><XCircle className="mt-0.5 shrink-0" size={20} /><div><b>Your last document was not approved.</b><p className="mt-1 text-sm">{latest!.review_reason ? `Reason: ${latest!.review_reason}` : "Please upload a clearer, current document."} You can submit a new one below.</p></div></div>
        )}

        {!verified && !pending && (
          <form onSubmit={submit} className="mt-7 space-y-5">
            <label className="block text-sm font-bold">Document type
              <select className="input mt-2" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="college_id">College ID card</option>
                <option value="fee_receipt">Current semester fee receipt</option>
                <option value="other">Other official college document</option>
              </select>
            </label>
            <label className="block rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50 p-7 text-center">
              <UploadCloud className="mx-auto text-violet-600" size={30} /><b className="mt-3 block">Choose your document</b>
              <span className="mt-1 block text-xs text-slate-500">JPG, PNG or PDF · Max 5 MB</span>
              <input required type="file" accept=".jpg,.jpeg,.png,.pdf" className="mt-4 block w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              {file && <span className="mt-2 block text-sm font-bold text-violet-700">{file.name}</span>}
            </label>
            <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600"><LockKeyhole className="mr-2 inline text-violet-600" size={16} /> Documents are kept in private storage and are never shown on profiles. Use your own document only. GPS is not identity proof; manual review remains necessary.</div>
            {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
            {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
            <button disabled={!file || busy} className="btn w-full">{busy ? "Submitting…" : "Submit for verification"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
