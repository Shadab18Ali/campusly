"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell, Field, SubmitButton, passwordError, focusFirstInvalid } from "../components/auth";

export default function ResetPassword() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState({ p: false, c: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const pErr = touched.p ? passwordError(password) : "";
  const cErr = touched.c && confirm !== password ? "Your passwords don’t match." : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setTouched({ p: true, c: true });
    if (passwordError(password) || confirm !== password) { focusFirstInvalid(); return; }
    setBusy(true);
    try {
      const sb = createClient();
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw error;
      setDone(true);
      setTimeout(() => router.push("/dashboard"), 1200);
    } catch (e) { setError(e instanceof Error && e.message ? e.message : "This reset link may have expired. Request a new one."); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell back={{ href: "/login", label: "Login" }} title="Choose a new password." intro="Make it at least 8 characters long.">
      {done
        ? <p role="status" className="verify-note" style={{ marginTop: 24 }}><b>Password updated</b>Taking you to your campus…</p>
        : <form onSubmit={submit} className="auth-form" noValidate>
            <Field id="password" label="New password" type="password" value={password} onChange={setPassword} onBlur={() => setTouched((t) => ({ ...t, p: true }))} error={pErr} autoComplete="new-password" />
            <Field id="confirm" label="Confirm password" type="password" value={confirm} onChange={setConfirm} onBlur={() => setTouched((t) => ({ ...t, c: true }))} error={cErr} autoComplete="new-password" />
            {error && <p role="alert" className="form-error">{error} {/expired|invalid/i.test(error) && <Link href="/forgot-password" className="text-link">Request a new link</Link>}</p>}
            <SubmitButton busy={busy} busyLabel="Updating…">Update password</SubmitButton>
          </form>}
    </AuthShell>
  );
}
