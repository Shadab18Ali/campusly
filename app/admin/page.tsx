import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { getAdminSession } from "@/lib/supabase/admin-auth";
import AdminConsole from "./console";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const { user, isAdmin } = await getAdminSession();
  if (!user) redirect("/login?next=/admin");
  if (!isAdmin) redirect("/dashboard");
  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-blue-700"><ArrowLeft size={16} /> Back to Campusly</Link>
        <header className="mt-6 flex flex-wrap items-end justify-between gap-4 border-b-2 border-slate-900 pb-5">
          <div>
            <p className="eyebrow"><ShieldCheck size={14} className="mr-1 inline" /> CAMPUSLY / ADMIN</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">Administration</h1>
          </div>
          <span className="border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600">{user.email}</span>
        </header>
        <AdminConsole />
      </div>
    </main>
  );
}
