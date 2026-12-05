"use client";
import { useState } from "react";
import { createRecoveryClient } from "@/lib/supabase/recovery";
import { AuthShell, Field, SubmitButton, emailError, focusFirstInvalid } from "../components/auth";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setTouched(true);
    if (emailError(email)) { focusFirstInvalid(); return; }
    setBusy(true);
    try {
      const sb = createRecoveryClient();
      const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + "/reset-password" });
      if (error) throw error;
      setSent(true);
    } catch (e) { setError(e instanceof Error ? e.message : "We couldn’t send the reset email. Please try again."); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell back={{ href: "/login", label: "Back to login" }} title="Forgot your password?" intro="Enter the email you used for Campusly and we’ll send you a secure reset link.">
      {sent
        ? <div role="status" className="verify-note" style={{ marginTop: 24 }}><b>Check your inbox</b>If an account exists for {email.trim()}, a reset link is on its way. It can take a minute to arrive — look in spam too.</div>
        : <form onSubmit={submit} className="auth-form" noValidate>
            <Field id="email" label="Email address" type="email" value={email} onChange={setEmail} onBlur={() => setTouched(true)} error={touched ? emailError(email) : ""} autoComplete="email" inputMode="email" placeholder="you@college.edu" />
            {error && <p role="alert" className="form-error">{error}</p>}
            <SubmitButton busy={busy} busyLabel="Sending…">Send reset link</SubmitButton>
          </form>}
    </AuthShell>
  );
}
