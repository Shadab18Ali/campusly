import InstallButton from "./components/InstallButton";
import Link from "next/link";
import { ArrowRight, Bookmark, CalendarDays, HelpCircle, Heart, MapPin, MessageCircle, ShieldCheck } from "lucide-react";
import FestArt from "./components/FestArt";

const steps = [
  ["Sign up", "Your name, college and course."],
  ["Confirm your email", "One link, one click."],
  ["Upload a student document", "A college ID or fee receipt. Kept private."],
  ["Get approved", "An administrator reviews it, then the campus opens up."],
];

const actions = [
  { n: "01", icon: CalendarDays, title: "Find an event", body: "See what’s on at your college this week — date, time and venue — and save the ones you don’t want to miss." },
  { n: "02", icon: HelpCircle, title: "Ask a course question", body: "Stuck on a topic before the midterm? Ask your own campus and get answers from people on the same course." },
  { n: "03", icon: Bookmark, title: "Save it for later", body: "Bookmark a post or an event and find it again in one tap, instead of scrolling back through a group chat." },
];

export default function Home() {
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="container flex h-20 items-center justify-between">
        <Link href="/" className="campus-wordmark !text-[24px] sm:!text-[28px]">campusly<span>.</span></Link>
        <nav aria-label="Account" className="flex items-center gap-3 text-sm font-bold sm:gap-4">
          <Link href="/login" className="whitespace-nowrap px-2 py-2">Log in</Link>
          <Link href="/signup" className="primary-button whitespace-nowrap !px-3 text-[13px] sm:!px-4 sm:text-sm">Join campus <ArrowRight size={16} aria-hidden="true" className="hidden min-[380px]:block" /></Link>
        </nav>
      </header>

      <main id="main">
        <section className="container grid items-start gap-10 pb-16 pt-6 md:grid-cols-[1.05fr_.95fr] md:gap-14 md:pb-24 md:pt-12">
          <div>
            <p className="section-kicker">A VERIFIED COMMUNITY FOR COLLEGE STUDENTS</p>
            <h1 className="mt-5 text-[3.4rem] font-black leading-[.94] tracking-[-.055em] sm:text-7xl lg:text-[5.6rem]">Campus life,<br /><span className="text-[var(--blue)]">in the frame.</span></h1>
            <p className="mt-6 max-w-md text-lg leading-8 text-[#4a4d44]">The noticeboard your campus actually checks — for plans this week, doubts before the exam, and people who’ve got something in common with you.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="primary-button px-6 py-4 text-base">Join campus <ArrowRight size={18} aria-hidden="true" /></Link>
              <Link href="/login" className="border border-[var(--ink)] px-6 py-4 text-base font-bold">Log in</Link>
            </div>
            <p className="mt-5 flex items-start gap-2 text-sm text-[#4a4d44]"><ShieldCheck size={18} className="mt-0.5 shrink-0 text-[var(--blue)]" aria-hidden="true" />Students only. Every member is verified, and your documents stay private.</p>
          </div>

          <div className="noticeboard-preview" aria-label="Sample noticeboard">
            <div className="np-head"><b>On the noticeboard</b><span className="sample-badge">SAMPLE CONTENT</span></div>

            <article className="np-card">
              <FestArt />
              <div className="np-body">
                <p className="np-by"><span className="avatar" aria-hidden="true">A</span><span><b>Aanya</b> · Dance Society<small>2h ago</small></span><span className="kind-tag">MOMENT</span></p>
                <p className="np-copy">Day 3 of fest rehearsals. The stage is ours till 7 and nobody’s leaving.</p>
                <p className="np-meta"><span><Heart size={15} aria-hidden="true" /> 128</span><span><MessageCircle size={15} aria-hidden="true" /> 14</span></p>
              </div>
            </article>

            <article className="np-card np-event">
              <div className="event-date" aria-hidden="true"><span>FRI</span><b>5PM</b></div>
              <div className="np-body">
                <span className="kind-tag">EVENT</span>
                <h2>Film Club screening</h2>
                <p>Friday · 5 PM</p>
                <p className="np-venue"><MapPin size={14} aria-hidden="true" /> Seminar Hall B</p>
              </div>
              <span className="save-btn" aria-hidden="true"><Bookmark size={19} /></span>
            </article>

            <article className="np-card np-question">
              <div className="np-body">
                <p className="np-by"><span className="avatar" aria-hidden="true">R</span><span><b>Rohan</b> · Stats 201<small>41m ago</small></span><span className="kind-tag q"><HelpCircle size={12} aria-hidden="true" /> QUESTION</span></p>
                <h2 className="np-q">Anyone revising for the stats midterm?</h2>
                <p className="np-meta"><span><MessageCircle size={15} aria-hidden="true" /> 6 answers</span></p>
              </div>
            </article>
            <p className="np-note">Sample posts show what Campusly looks like. Real student posts are only visible to verified students.</p>
          </div>
        </section>

        <section className="border-y border-[var(--line)] bg-[var(--white)]" aria-labelledby="do-h">
          <div className="container py-16 md:py-20">
            <p className="section-kicker">WHAT STUDENTS DO HERE</p>
            <h2 id="do-h" className="mt-3 max-w-xl text-4xl font-black leading-[1] tracking-[-.04em] sm:text-5xl">Three things worth opening it for.</h2>
            <div className="mt-12 grid gap-10 md:grid-cols-3">
              {actions.map(({ n, icon: Icon, title, body }) => (
                <div key={n} className="border-t-2 border-[var(--ink)] pt-5">
                  <div className="flex items-center justify-between"><span className="text-5xl font-black tracking-[-.05em] text-[var(--blue)]">{n}</span><Icon size={26} aria-hidden="true" /></div>
                  <h3 className="mt-5 text-2xl font-black tracking-[-.03em]">{title}</h3>
                  <p className="mt-2 text-base leading-7 text-[#4a4d44]">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="container py-16 md:py-20" aria-labelledby="how-h">
          <p className="section-kicker">HOW JOINING WORKS</p>
          <h2 id="how-h" className="mt-3 text-4xl font-black leading-[1] tracking-[-.04em] sm:text-5xl">Four steps, then you’re in.</h2>
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([t, d], i) => (
              <li key={t} className="flex gap-4 lg:block">
                <span className="grid h-10 w-10 shrink-0 place-items-center bg-[var(--ink)] text-base font-black text-white">{i + 1}</span>
                <div className="lg:mt-4"><b className="text-lg">{t}</b><p className="mt-1 text-sm leading-6 text-[#4a4d44]">{d}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-[var(--ink)] text-white">
          <div className="container grid items-center gap-8 py-14 md:grid-cols-[1.4fr_1fr] md:py-16">
            <div>
              <h2 className="text-3xl font-black leading-[1.05] tracking-[-.03em] sm:text-4xl">Only real students get in. <span className="text-[var(--lime)]">That’s the point.</span></h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-[#d6d8cf]">Your college name at signup is a claim; an administrator’s approval is the proof. Documents go to private storage and never appear on your profile.</p>
            </div>
            <div className="md:text-right"><Link href="/signup" className="inline-flex items-center justify-center gap-2 bg-white px-6 py-4 text-base font-black text-[var(--ink)]">Join campus <ArrowRight size={18} aria-hidden="true" /></Link></div>
          </div>
        </section>
      </main>

      <footer className="container border-t border-[var(--line)] py-10 text-sm text-[var(--muted)]">
        <div className="grid gap-8 sm:grid-cols-4">
          <div className="sm:col-span-1"><b className="text-[var(--ink)]">Campusly</b><p className="mt-2 text-xs leading-5">A verified community for college students.</p></div>
          <nav aria-label="Product"><b className="text-[var(--ink)]">Product</b><ul className="mt-2 space-y-2"><li><Link href="/signup">Join campus</Link></li><li><Link href="/login">Log in</Link></li><li><InstallButton className="footer-install" label="Install app" /></li></ul></nav>
          <nav aria-label="Support"><b className="text-[var(--ink)]">Support</b><ul className="mt-2 space-y-2"><li><Link href="/help">Help &amp; FAQ</Link></li><li><Link href="/help#guidelines">Community guidelines</Link></li><li><Link href="/help#verification">How verification works</Link></li></ul></nav>
          <nav aria-label="Legal"><b className="text-[var(--ink)]">Legal</b><ul className="mt-2 space-y-2"><li><Link href="/privacy">Privacy</Link></li><li><Link href="/terms">Terms</Link></li></ul></nav>
        </div>
        <p className="mt-8 text-xs">© {new Date().getFullYear()} Campusly</p>
      </footer>
    </>
  );
}
