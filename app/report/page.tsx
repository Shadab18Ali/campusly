"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft } from "lucide-react";

const TYPES = ["post", "comment", "listing", "user", "community"];

function ReportForm() {
  const params = useSearchParams();
  const type = params.get("type") || "";
  const target = params.get("id") || "";
  const valid = TYPES.includes(type) && /^[0-9a-f-]{36}$/i.test(target);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("Log in to report content.");
      const { error: err } = await sb.from("reports").insert({ reporter_id: user.id, target_type: type, target_id: target, reason: reason.trim() });
      if (err) throw new Error(err.code === "23505" ? "You have already reported this." : err.message);
      setDone(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not send the report."); } finally { setBusy(false); }
  }

  if (!valid) return <p className="card mt-6 p-6 text-sm text-slate-600">This report link is not valid.</p>;
  if (done) return <p role="status" className="card mt-6 bg-emerald-50 p-6 text-sm text-emerald-800">Thank you. Our team will review this report.</p>;
  return (
    <form onSubmit={submit} className="card mt-6 space-y-4 p-6">
      <p className="text-sm text-slate-600">Tell us what is wrong with this {type}. Reports are reviewed by administrators and are not shown to the person you report.</p>
      <textarea className="input" rows={4} required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What is the problem?" aria-label="Reason" />
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      <button className="btn w-full" disabled={busy || reason.trim().length < 3}>{busy ? "Sending…" : "Send report"}</button>
    </form>
  );
}

export default function ReportPage() {
  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-violet-600"><ArrowLeft size={16} /> Campus feed</Link>
        <h1 className="mt-4 text-3xl font-black">Report</h1>
        <Suspense fallback={<p className="mt-6 text-sm text-slate-500">Loading…</p>}><ReportForm /></Suspense>
      </div>
    </main>
  );
}
