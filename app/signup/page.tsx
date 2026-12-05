"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell, Field, SubmitButton, emailError, passwordError, focusFirstInvalid } from "../components/auth";

const required = (msg: string) => (v: string) => (v.trim() ? "" : msg);
const rules: Record<string, (v: string) => string> = {
  name: required("Enter your full name."),
  email: emailError,
  password: passwordError,
  college: required("Enter your college or university."),
  department: required("Enter your department."),
  course: required("Enter your course."),
};

export default function Signup() {
  const router = useRouter();
  const [v, setV] = useState({ name: "", email: "", password: "", college: "", department: "", course: "", year: "2027" });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const change = (k: string) => (x: string) => setV((p) => ({ ...p, [k]: x }));
  const touch = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));
  const err = (k: string) => (touched[k] ? rules[k](v[k as keyof typeof v]) : "");
  const f = (k: string, label: string, extra: Partial<React.ComponentProps<typeof Field>> = {}) => (
    <Field id={k} label={label} value={v[k as keyof typeof v]} onChange={change(k)} onBlur={touch(k)} error={err(k)} {...extra} />
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const all = Object.fromEntries(Object.keys(rules).map((k) => [k, true]));
    setTouched(all);
    if (Object.keys(rules).some((k) => rules[k](v[k as keyof typeof v]))) { focusFirstInvalid(); return; }
    setBusy(true);
    try {
      const sb = createClient();
      const { data, error } = await sb.auth.signUp({ email: v.email.trim(), password: v.password, options: { emailRedirectTo: location.origin + "/verify", data: { full_name: v.name.trim(), college_name: v.college.trim(), department: v.department.trim(), course: v.course.trim(), graduation_year: Number(v.year) } } });
      if (error) throw error;
      if (data.session) router.push("/verify"); else setSent(true);
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(/already registered/i.test(m) ? "An account with this email already exists. Try logging in instead." : m || "We couldn’t create your account. Please try again.");
    } finally { setBusy(false); }
  }

  if (sent) return (
    <AuthShell back={{ href: "/", label: "Home" }} title="Check your inbox." intro={"We sent a confirmation link to " + v.email.trim() + ". Open it on this device to continue."} footer={<>Wrong address? <Link href="/signup" onClick={() => setSent(false)}>Start again</Link></>}>
      <ol className="steps" aria-label="What happens next">
        <li className="now"><span className="n">1</span><span><b>Confirm your email</b><br />Click the link we just sent.</span></li>
        <li><span className="n">2</span><span><b>Upload one student document</b><br />A college ID card or current fee receipt (JPG, PNG or PDF, up to 5 MB). It stays private.</span></li>
        <li><span className="n">3</span><span><b>A Campusly administrator reviews it</b><br />You’ll see your status as pending until it’s decided.</span></li>
        <li><span className="n">4</span><span><b>You’re in</b><br />Approved students get the campus feed, events and clubs.</span></li>
      </ol>
    </AuthShell>
  );

  return (
    <AuthShell wide back={{ href: "/", label: "Home" }} title="Find your campus people." intro="Create your account, then verify you’re a student. Only verified students can see campus posts." footer={<>Already here? <Link href="/login">Log in</Link></>}>
      <form onSubmit={submit} className="auth-form" noValidate>
        <fieldset className="fieldset">
          <legend>Your account</legend>
          {f("name", "Full name", { autoComplete: "name" })}
          {f("email", "Email address", { type: "email", autoComplete: "email", inputMode: "email", hint: "Use an address you can open now — we’ll send a confirmation link." })}
          {f("password", "Password", { type: "password", autoComplete: "new-password", hint: "At least 8 characters." })}
        </fieldset>
        <fieldset className="fieldset">
          <legend>Your campus</legend>
          {f("college", "College / university", { autoComplete: "organization" })}
          <div className="row2">{f("department", "Department")}{f("course", "Course")}</div>
          <div className="field">
            <label htmlFor="year">Graduation year</label>
            <select id="year" className="input" value={v.year} onChange={(e) => change("year")(e.target.value)}>{Array.from({ length: 9 }, (_, i) => 2026 + i).map((y) => <option key={y}>{y}</option>)}</select>
          </div>
        </fieldset>
        <div className="verify-note">
          <b>Before you can join the campus</b>
          After you sign up we’ll email a confirmation link. Then you’ll upload one student document — a college ID or current fee receipt — which only a Campusly administrator can see. Once it’s approved, your campus feed opens up.
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <SubmitButton busy={busy} busyLabel="Creating your account…">Create my account</SubmitButton>
      </form>
    </AuthShell>
  );
}
