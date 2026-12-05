import Link from "next/link";
const tabs = [["/admin/verifications", "Verifications"], ["/admin/reports", "Reports"], ["/admin/events", "Events & clubs"]] as const;
export default function AdminNav({ active }: { active: string }) {
  return <nav className="admin-nav" aria-label="Admin sections">{tabs.map(([href, label]) => <Link key={href} href={href} aria-current={active === href ? "page" : undefined}>{label}</Link>)}</nav>;
}
