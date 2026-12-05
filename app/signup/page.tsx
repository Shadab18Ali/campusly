"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell, Field, SubmitButton, emailError, passwordError, focusFirstInvalid } from "../components/auth";

const required = (msg: string) => (v: string) => (v.trim() ? "" : msg);
const rules: Record<string, (v: string) => string> = {
  name: required("Enter your full name."),
  username: (x) => (/^[a-z0-9_.]{3,20}$/.test(x) ? "" : "Use 3–20 letters, numbers, dots or underscores."),
  email: emailError,
  password: passwordError,
  college: required("Enter your college or university."),
  department: required("Enter your department."),
  course: required("Enter your course."),
};

export default function Signup() {
  const router = useRouter();
  const [v, setV] = useState({ name: "", username: "", email: "", password: "", college: "", department: "", course: "", year: "2027" });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [uname, setUname] = useState<{ state: "idle" | "checking" | "free" | "taken"; suggestions: string[] }>({ state: "idle", suggestions: [] });
  useEffect(() => {
    const u = v.username;
    if (!/^[a-z0-9_.]{3,20}$/.test(u)) { setUname({ state: "idle", suggestions: [] }); return; }
    setUname({ state: "checking", suggestions: [] });
    const t = setTimeout(async () => {
      try {
        const sb = createClient();
        const { data, error } = await sb.rpc("username_available", { p_username: u });
        if (error) { setUname({ state: "idle", suggestions: [] }); return; }
        if (data) { setUname({ state: "free", suggestions: [] }); return; }
        const s = await sb.rpc("suggest_usernames", { p_base: u });
        setUname({ state: "taken", suggestions: Array.isArray(s.data) ? s.data : [] });
      } catch { setUname({ state: "idle", suggestions: [] }); }
    }, 400);
    return () => clearTimeout(t);
  }, [v.username]);
  const change = (k: string) => (x: string) => setV((p) => ({ ...p, [k]: k === "username" ? x.toLowerCase().replace(/[^a-z0-9_.]/g, "") : x }));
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
    if (uname.state === "taken") { document.getElementById("username")?.focus(); return; }
    setBusy(true);
    try {
      const sb = createClient();
      const { data, error } = await sb.auth.signUp({ email: v.email.trim(), password: v.password, options: { emailRedirectTo: location.origin + "/verify", data: { full_name: v.name.trim(), username: v.username, college_name: v.college.trim(), department: v.department.trim(), course: v.course.trim(), graduation_year: Number(v.year) } } });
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
          {f("username", "Username", { autoComplete: "username", hint: "Your unique @handle. Other students find you with it, so two people with the same name never get mixed up.", placeholder: "e.g. asha_k" })}
          {uname.state === "checking" && <p className="field-hint">Checking…</p>}
          {uname.state === "free" && <p className="field-hint" role="status">@{v.username} is available ✓</p>}
          {uname.state === "taken" && <div role="alert" className="field-error">@{v.username} is already taken. Try one of these:<div className="rsvp-row">{uname.suggestions.map((x) => <button type="button" key={x} className="chip small" onClick={() => change("username")(x)}>@{x}</button>)}</div></div>}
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
