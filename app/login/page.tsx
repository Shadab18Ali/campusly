"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell, Field, SubmitButton, emailError, focusFirstInvalid } from "../components/auth";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState({ email: false, password: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const eErr = touched.email ? emailError(email) : "";
  const pErr = touched.password && !password ? "Enter your password." : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setTouched({ email: true, password: true });
    if (emailError(email) || !password) { focusFirstInvalid(); return; }
    setBusy(true);
    try {
      const sb = createClient();
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
      router.refresh();
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(/not confirmed/i.test(m) ? "Please confirm your email first — check your inbox for the link we sent." : /invalid login/i.test(m) ? "That email and password don’t match. Check them or reset your password." : m || "We couldn’t log you in. Please try again.");
    } finally { setBusy(false); }
  }

  return (
    <AuthShell back={{ href: "/", label: "Home" }} title="Good to see you again." intro="Your campus people are one login away." footer={<>New here? <Link href="/signup">Create account</Link></>}>
      <form onSubmit={submit} className="auth-form" noValidate>
        <Field id="email" label="Email address" type="email" value={email} onChange={setEmail} onBlur={() => setTouched((t) => ({ ...t, email: true }))} error={eErr} autoComplete="email" inputMode="email" />
        <Field id="password" label="Password" type="password" value={password} onChange={setPassword} onBlur={() => setTouched((t) => ({ ...t, password: true }))} error={pErr} autoComplete="current-password" />
        <div style={{ textAlign: "right", marginTop: -8 }}><Link href="/forgot-password" className="text-link">Forgot password?</Link></div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <SubmitButton busy={busy} busyLabel="Signing in…">Log in to Campusly</SubmitButton>
      </form>
    </AuthShell>
  );
}
