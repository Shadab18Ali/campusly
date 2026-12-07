import Link from "next/link";

export const metadata = { title: "Help & community guidelines · Campusly" };
const faq: [string, string][] = [
  ["Who can join Campusly?", "Current college students. You sign up with your email, then verify with one official student document."],
  ["Which document should I upload?", "A college ID card, a current semester fee receipt, or another official college document. JPG, PNG or PDF, up to 5 MB."],
  ["Who sees my document?", "Only you and a Campusly administrator reviewing your request. It is kept in private storage and never appears on your profile, in the feed or in search."],
  ["How long does verification take?", "Every request is reviewed by a person, so it can take a day or two. You can check the status any time on the Verification page."],
  ["What if my request is rejected?", "The Verification page shows the reason. Fix the issue and submit a new document."],
  ["Who can see my posts?", "Verified students of your own college, plus friends. People you block cannot see or message you."],
  ["How do I report something?", "Use the ⋯ menu on a post, the Report link on a comment, listing or profile. An administrator reviews every report."],
  ["How do I delete my posts?", "Open the ⋯ menu on your post and choose Delete post. Deleting a post also removes its photo."],
];
export default function Help() {
  return (
    <main className="container max-w-3xl py-12">
      <Link href="/" className="text-sm font-bold text-[var(--blue)]">← Campusly</Link>
      <p className="eyebrow mt-8">Support</p>
      <h1 className="mt-4 text-4xl font-black">Help &amp; FAQ</h1>
      <div className="mt-8 space-y-3">{faq.map(([q, a]) => <details key={q} className="card p-4"><summary className="cursor-pointer font-bold">{q}</summary><p className="mt-2 text-sm leading-6 text-slate-600">{a}</p></details>)}</div>
      <section id="verification" className="mt-12"><h2 className="text-2xl font-black">How verification works</h2>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-600"><li>Create your account and confirm your email.</li><li>Upload one official student document.</li><li>An administrator checks it against the college you named.</li><li>Once approved, you get the feed, events, clubs, messages and marketplace.</li></ol>
        <p className="mt-3 text-sm text-slate-600">Verification exists so everyone you talk to is a real student at a real college.</p></section>
      <section id="guidelines" className="mt-12"><h2 className="text-2xl font-black">Community guidelines</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-600"><li>Be respectful. No harassment, hate or bullying.</li><li>No spam, scams or fake accounts.</li><li>Do not share other people’s private information.</li><li>Keep marketplace deals honest, and meet in public places on campus.</li><li>Content that breaks these rules may be hidden and accounts may be suspended.</li></ul></section>
    </main>
  );
}
