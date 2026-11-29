"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Row = Record<string, any>;
const TABS = ["overview", "users", "reports", "posts", "listings", "communities", "colleges", "audit"] as const;
type Tab = (typeof TABS)[number];
const when = (v?: string) => (v ? new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "");

export default function AdminConsole() {
  const [tab, setTab] = useState<Tab>("overview");
  const [data, setData] = useState<Row>({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [college, setCollege] = useState({ id: "", name: "", city: "", state: "" });

  const load = useCallback(async () => {
    setLoading(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/data?section=${tab}&q=${encodeURIComponent(query)}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load.");
      setData(body);
    } catch (e) { setData({}); setMessage(e instanceof Error ? e.message : "Could not load."); } finally { setLoading(false); }
  }, [tab, query]);

  useEffect(() => { void load(); }, [load]);

  async function act(action: string, targetId: string, askFor?: string, extra: Row = {}): Promise<boolean> {
    let note = "";
    if (askFor) {
      const answer = window.prompt(askFor);
      if (answer === null) return false;
      note = answer.trim();
    }
    const response = await fetch("/api/admin/action", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, targetId, note, ...extra }),
    });
    const body = await response.json();
    if (!response.ok) { setMessage(body.error || "The action failed."); return false; }
    setMessage("Done."); await load();
    return true;
  }

  const btn = "border px-2 py-1 text-xs font-bold hover:bg-slate-50";
  const danger = btn + " border-rose-300 text-rose-700";
  const table = "w-full min-w-[640px] border-collapse text-left text-sm";
  const th = "border-b border-slate-300 px-2 py-2 text-xs uppercase text-slate-500";
  const td = "border-b border-slate-100 px-2 py-2 align-top";

  return (
    <section className="mt-6">
      <nav className="flex flex-wrap gap-2" aria-label="Admin sections">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} aria-current={tab === t} className={"border px-3 py-2 text-sm font-bold capitalize " + (tab === t ? "bg-slate-900 text-white" : "bg-white")}>{t}</button>)}
        <Link href="/admin/verifications" className="border bg-white px-3 py-2 text-sm font-bold">Verification requests →</Link>
      </nav>
      {message && <p role="status" className="mt-4 border border-slate-200 bg-white p-3 text-sm">{message}</p>}
      {loading ? <p className="mt-6 text-sm text-slate-500">Loading…</p> : (
        <div className="mt-6 overflow-x-auto">
          {tab === "overview" && data.overview && (
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {Object.entries(data.overview as Row).map(([k, v]) => <div key={k} className="border border-slate-200 bg-white p-4"><dt className="text-xs uppercase text-slate-500">{k.replace(/([A-Z])/g, " $1")}</dt><dd className="mt-1 text-3xl font-black">{String(v)}</dd></div>)}
            </dl>
          )}

          {tab === "users" && (
            <>
              <form onSubmit={(e) => { e.preventDefault(); void load(); }} className="mb-3 flex gap-2"><input className="input max-w-xs" placeholder="Search by name" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search users" /><button className={btn}>Search</button></form>
              <table className={table}><thead><tr><th className={th}>Name</th><th className={th}>Email</th><th className={th}>College</th><th className={th}>Status</th><th className={th}>Actions</th></tr></thead><tbody>
                {(data.users || []).map((u: Row) => (
                  <tr key={u.id}><td className={td}><b>{u.full_name}</b>{u.role === "admin" && <span className="ml-2 text-xs text-blue-600">admin</span>}</td><td className={td}>{u.email}</td><td className={td}>{u.colleges?.name || "—"}</td>
                    <td className={td}>{u.suspended_at ? <span className="text-rose-700">Suspended: {u.suspended_reason}</span> : u.is_verified ? "Verified" : "Not verified"}</td>
                    <td className={td + " space-x-1"}>
                      {u.role !== "admin" && (u.suspended_at ? <button className={btn} onClick={() => void act("unsuspend_user", u.id)}>Unsuspend</button> : <button className={danger} onClick={() => void act("suspend_user", u.id, "Reason for suspending this account?")}>Suspend</button>)}
                      {u.role !== "admin" && u.is_verified && <button className={btn} onClick={() => void act("revoke_verification", u.id, "Why is verification being revoked?")}>Revoke verification</button>}
                    </td></tr>
                ))}
              </tbody></table>
            </>
          )}

          {tab === "reports" && (
            <table className={table}><thead><tr><th className={th}>Reported</th><th className={th}>Reason</th><th className={th}>By</th><th className={th}>Status</th><th className={th}>Actions</th></tr></thead><tbody>
              {(data.reports || []).map((r: Row) => (
                <tr key={r.id}><td className={td}><b className="uppercase text-xs text-slate-500">{r.target_type}</b><p>{r.snippet}</p><small className="text-slate-400">{when(r.created_at)}</small></td><td className={td}>{r.reason}</td><td className={td}>{r.profiles?.full_name || "—"}</td><td className={td}>{r.status}</td>
                  <td className={td + " space-x-1"}>{r.status === "open" && <>
                    {r.target_type === "post" && <button className={danger} onClick={() => void act("remove_post", r.target_id, "Reason for removing this post?").then((ok) => ok && act("resolve_report", r.id))}>Remove post</button>}
                    {r.target_type === "comment" && <button className={danger} onClick={() => void act("remove_comment", r.target_id, "Reason for removing this comment?").then((ok) => ok && act("resolve_report", r.id))}>Remove comment</button>}
                    {r.target_type === "listing" && <button className={danger} onClick={() => void act("remove_listing", r.target_id, "Reason for removing this listing?").then((ok) => ok && act("resolve_report", r.id))}>Remove listing</button>}
                    {r.target_type === "user" && <button className={danger} onClick={() => void act("suspend_user", r.target_id, "Reason for suspending this account?").then((ok) => ok && act("resolve_report", r.id))}>Suspend user</button>}
                    {r.target_type === "community" && <button className={danger} onClick={() => void act("delete_community", r.target_id, "Reason for deleting this community?").then((ok) => ok && act("resolve_report", r.id))}>Delete community</button>}
                    <button className={btn} onClick={() => void act("resolve_report", r.id, "Note (what was done)?")}>Mark resolved</button>
                    <button className={btn} onClick={() => void act("dismiss_report", r.id, "Why is this report dismissed?")}>Dismiss</button></>}</td></tr>
              ))}
              {(data.reports || []).length === 0 && <tr><td className={td} colSpan={5}>No open reports.</td></tr>}
            </tbody></table>
          )}

          {tab === "posts" && (
            <table className={table}><thead><tr><th className={th}>Author</th><th className={th}>Post</th><th className={th}>When</th><th className={th}>Actions</th></tr></thead><tbody>
              {(data.posts || []).map((p: Row) => <tr key={p.id}><td className={td}>{p.profiles?.full_name}</td><td className={td}>{String(p.content || "(photo post)").slice(0, 160)}{p.community_id ? " · community" : ""}</td><td className={td}>{when(p.created_at)}</td><td className={td}><button className={danger} onClick={() => void act("remove_post", p.id, "Reason for removing this post?")}>Remove</button></td></tr>)}
            </tbody></table>
          )}

          {tab === "listings" && (
            <table className={table}><thead><tr><th className={th}>Title</th><th className={th}>Seller</th><th className={th}>Price</th><th className={th}>Status</th><th className={th}>Actions</th></tr></thead><tbody>
              {(data.listings || []).map((l: Row) => <tr key={l.id}><td className={td}>{l.title}</td><td className={td}>{l.profiles?.full_name}</td><td className={td}>₹{l.price}</td><td className={td}>{l.status}</td><td className={td}>{l.status === "removed" ? <button className={btn} onClick={() => void act("restore_listing", l.id)}>Restore</button> : <button className={danger} onClick={() => void act("remove_listing", l.id, "Reason for removing this listing?")}>Remove</button>}</td></tr>)}
            </tbody></table>
          )}

          {tab === "communities" && (
            <table className={table}><thead><tr><th className={th}>Name</th><th className={th}>Type</th><th className={th}>College</th><th className={th}>Members</th><th className={th}>Actions</th></tr></thead><tbody>
              {(data.communities || []).map((c: Row) => <tr key={c.id}><td className={td}>{c.name}</td><td className={td}>{c.kind}</td><td className={td}>{c.colleges?.name}</td><td className={td}>{c.community_members?.[0]?.count ?? 0}</td><td className={td}><button className={danger} onClick={() => { if (window.confirm("Delete this community and all of its posts?")) void act("delete_community", c.id, "Reason for deleting this community?"); }}>Delete</button></td></tr>)}
            </tbody></table>
          )}

          {tab === "colleges" && (
            <>
              <form onSubmit={(e) => { e.preventDefault(); void act("save_college", college.id, undefined, { name: college.name, city: college.city, state: college.state }).then(() => setCollege({ id: "", name: "", city: "", state: "" })); }} className="mb-4 grid gap-2 border border-slate-200 bg-white p-3 md:grid-cols-4">
                <input className="input" required placeholder="College name" value={college.name} onChange={(e) => setCollege({ ...college, name: e.target.value })} aria-label="College name" />
                <input className="input" placeholder="City" value={college.city} onChange={(e) => setCollege({ ...college, city: e.target.value })} aria-label="City" />
                <input className="input" placeholder="State" value={college.state} onChange={(e) => setCollege({ ...college, state: e.target.value })} aria-label="State" />
                <button className="btn">{college.id ? "Save changes" : "Add college"}</button>
              </form>
              <table className={table}><thead><tr><th className={th}>Name</th><th className={th}>City</th><th className={th}>State</th><th className={th}>Students</th><th className={th}>Actions</th></tr></thead><tbody>
                {(data.colleges || []).map((c: Row) => <tr key={c.id}><td className={td}>{c.name}</td><td className={td}>{c.city}</td><td className={td}>{c.state}</td><td className={td}>{c.students}</td><td className={td + " space-x-1"}><button className={btn} onClick={() => setCollege({ id: c.id, name: c.name, city: c.city || "", state: c.state || "" })}>Edit</button>{c.students === 0 && <button className={danger} onClick={() => { if (window.confirm("Delete this college?")) void act("delete_college", c.id); }}>Delete</button>}</td></tr>)}
              </tbody></table>
            </>
          )}

          {tab === "audit" && (
            <>
              <h2 className="mb-2 font-black">Admin actions</h2>
              <table className={table}><thead><tr><th className={th}>When</th><th className={th}>Admin</th><th className={th}>Action</th><th className={th}>Target</th><th className={th}>Note</th></tr></thead><tbody>
                {(data.actions || []).map((a: Row) => <tr key={a.id}><td className={td}>{when(a.created_at)}</td><td className={td}>{a.admin_email}</td><td className={td}>{a.action}</td><td className={td}>{a.target_type}</td><td className={td}>{a.note}</td></tr>)}
                {(data.actions || []).length === 0 && <tr><td className={td} colSpan={5}>No actions recorded yet.</td></tr>}
              </tbody></table>
              <h2 className="mb-2 mt-8 font-black">Verification decisions</h2>
              <table className={table}><thead><tr><th className={th}>When</th><th className={th}>Decision</th><th className={th}>Reason</th></tr></thead><tbody>
                {(data.reviews || []).map((r: Row) => <tr key={r.id}><td className={td}>{when(r.created_at)}</td><td className={td}>{r.previous_status} → {r.new_status}</td><td className={td}>{r.reason}</td></tr>)}
                {(data.reviews || []).length === 0 && <tr><td className={td} colSpan={3}>No decisions recorded yet.</td></tr>}
              </tbody></table>
            </>
          )}
        </div>
      )}
    </section>
  );
}
