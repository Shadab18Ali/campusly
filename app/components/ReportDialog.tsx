"use client";
import { useState } from "react";
import { isMissing } from "@/lib/db";
import type { Me, SB } from "./useCampus";

export type ReportTarget = "post" | "comment" | "profile" | "listing";
const REASONS: [string, string][] = [["spam", "Spam or scam"], ["harassment", "Harassment or bullying"], ["inappropriate", "Inappropriate content"], ["fake", "Fake or impersonation"], ["other", "Something else"]];

export default function ReportDialog({ sb, me, type, targetId, onClose, onDone }: { sb: SB; me: Me; type: ReportTarget; targetId: string; onClose: () => void; onDone: (message: string) => void }) {
  const [reason, setReason] = useState("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const { error } = await sb.from("reports").insert({ reporter_id: me.id, target_type: type, target_id: targetId, reason, details: details.trim() || null });
    setBusy(false);
    if (!error) { onDone("Thanks — we’ve sent your report to the Campusly team."); return; }
    if (error.code === "23505") { onDone("You’ve already reported this. The team will review it."); return; }
    setError(isMissing(error) ? "Reporting isn’t switched on yet." : "We couldn’t send your report. Please try again.");
  }

  return (
    <div className="modal-back" role="presentation" onClick={onClose}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="rep-h" onClick={(e) => e.stopPropagation()} onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2 id="rep-h">Report this {type}</h2>
        <p className="auth-intro" style={{ marginTop: 6 }}>Reports are private. Our team reviews them and can hide content or suspend accounts.</p>
        <fieldset className="fieldset" style={{ marginTop: 16 }}>
          <legend>Why are you reporting it?</legend>
          {REASONS.map(([v, label]) => <label key={v} className="radio-row"><input type="radio" name="reason" value={v} checked={reason === v} onChange={() => setReason(v)} /> {label}</label>)}
        </fieldset>
        <div className="field" style={{ marginTop: 14 }}>
          <label htmlFor="rep-details">More detail <span className="opt">(optional)</span></label>
          <textarea id="rep-details" className="input" rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
        </div>
        {error && <p role="alert" className="form-error" style={{ marginTop: 12 }}>{error}</p>}
        <div className="modal-actions"><button type="button" className="reply-link" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Sending…" : "Send report"}</button></div>
      </form>
    </div>
  );
}
