import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, ArrowLeft } from "lucide-react";
import { getAdminSession } from "@/lib/supabase/admin-auth";
import AdminNav from "../AdminNav";
import ReportsUI from "./ui";

export const dynamic = "force-dynamic";
export default async function AdminReportsPage() {
  const { user, isAdmin } = await getAdminSession();
  if (!user) redirect("/login");
  if (!isAdmin) redirect("/dashboard");
  return (
    <main className="min-h-screen px-4 py-8 md:px-8"><div className="mx-auto max-w-4xl">
      <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-slate-600"><ArrowLeft size={16} /> Back to Campusly</Link>
      <header className="mt-8 border-b-2 border-slate-900 pb-5"><p className="eyebrow"><ShieldCheck size={14} className="mr-1 inline" /> CAMPUSLY / ADMIN</p><h1 className="mt-2 text-3xl font-black tracking-tight">Reports</h1><p className="mt-2 text-sm text-slate-500">Content students have flagged. Hide it, suspend the account, or dismiss the report.</p></header>
      <AdminNav active="/admin/reports" />
      <ReportsUI />
    </div></main>
  );
}
