"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell, Field, SubmitButton, passwordError, focusFirstInvalid } from "../components/auth";

export default function ResetPassword() {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "ready" | "invalid">("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState({ p: false, c: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const pErr = touched.p ? passwordError(password) : "";
  const cErr = touched.c && confirm !== password ? "Your passwords don’t match." : "";

  // The reset link carries a recovery session in the URL. Establish it before showing the form.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const sb = createClient();
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const at = hash.get("access_token");
        const rt = hash.get("refresh_token");
        if (hash.get("error")) { if (live) setState("invalid"); return; }
        if (at && rt) {
          const { error } = await sb.auth.setSession({ access_token: at, refresh_token: rt });
          history.replaceState(null, "", window.location.pathname);
          if (error) { if (live) setState("invalid"); return; }
        }
        const { data: { session } } = await sb.auth.getSession();
        if (live) setState(session ? "ready" : "invalid");
      } catch { if (live) setState("invalid"); }
    })();
    return () => { live = false; };
  }, []);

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
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      if (/session missing/i.test(m)) setState("invalid");
      else setError(m || "We couldn’t update your password. Please try again.");
    } finally { setBusy(false); }
  }

  if (state === "invalid") return (
    <AuthShell back={{ href: "/login", label: "Login" }} title="This link can’t be used." intro="Reset links work once and expire after a while. Request a fresh one and open it within an hour.">
      <div className="auth-form"><Link href="/forgot-password" className="btn">Request a new reset link</Link></div>
    </AuthShell>
  );

  return (
    <AuthShell back={{ href: "/login", label: "Login" }} title="Choose a new password." intro="Make it at least 8 characters long.">
      {state === "checking" ? <p className="auth-intro" aria-busy="true">Checking your reset link…</p>
        : done ? <p role="status" className="verify-note" style={{ marginTop: 24 }}><b>Password updated</b>Taking you to your campus…</p>
        : <form onSubmit={submit} className="auth-form" noValidate>
            <Field id="password" label="New password" type="password" value={password} onChange={setPassword} onBlur={() => setTouched((t) => ({ ...t, p: true }))} error={pErr} autoComplete="new-password" />
            <Field id="confirm" label="Confirm password" type="password" value={confirm} onChange={setConfirm} onBlur={() => setTouched((t) => ({ ...t, c: true }))} error={cErr} autoComplete="new-password" />
            {error && <p role="alert" className="form-error">{error}</p>}
            <SubmitButton busy={busy} busyLabel="Updating…">Update password</SubmitButton>
          </form>}
    </AuthShell>
  );
}
