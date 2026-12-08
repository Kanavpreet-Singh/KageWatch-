import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { CommandPreview } from "@/components/landing/command-preview";
import { HorizonStory } from "@/components/landing/horizon-story";
import { SiteHeader } from "@/components/landing/site-header";
import { Torii } from "@/components/landing/torii";
import { VerificationLab } from "@/components/landing/verification-lab";
import { Button } from "@/components/ui/button";

const SAFEGUARDS = [
  {
    title: "A scout crashes in the middle of a check",
    body: "Its lock on the job expires and another scout in that region picks the work up. If the region has none left, the round closes without it rather than guessing.",
  },
  {
    title: "Several workers notice the same outage",
    body: "State changes happen under a row lock, and the database itself refuses a second open incident for a monitor. One outage, one incident, one alert per channel.",
  },
  {
    title: "Your webhook receiver is having a bad day",
    body: "Alerts are written to an outbox with the incident, then delivered with exponential backoff. Every attempt is recorded, and monitoring carries on regardless.",
  },
  {
    title: "Someone points a monitor at a private network",
    body: "Addresses are checked after DNS resolution, the checked address is the one connected to, and every redirect is checked again. Cloud metadata stays out of reach.",
  },
];

const shell = "mx-auto max-w-7xl px-5 sm:px-8";

export default function LandingPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <HorizonStory />

        <section id="command-center" className={`${shell} scroll-mt-20 py-24 sm:py-36`}>
          <div className="mb-12 grid gap-6 md:grid-cols-2 md:items-end">
            <h2 className="font-display text-4xl leading-tight font-bold sm:text-5xl">The whole watch, at a glance</h2>
            <p className="max-w-lg leading-relaxed text-mist md:justify-self-end">
              Status, availability history and response times for every endpoint, with the evidence from each region one
              click away. Share the parts your customers need on a public status page.
            </p>
          </div>
          <CommandPreview />
        </section>

        <section id="verification" className="scroll-mt-16 border-y border-line bg-night/40 py-24 sm:py-32">
          <div className={shell}>
            <VerificationLab />
          </div>
        </section>

        <section id="reliability" className={`${shell} scroll-mt-20 py-24 sm:py-36`}>
          <h2 className="max-w-2xl font-display text-4xl leading-tight font-bold sm:text-5xl">
            The sentinel never sleeps, even when parts of it fail
          </h2>
          <dl className="mt-14 border-t border-line">
            {SAFEGUARDS.map((item) => (
              <div key={item.title} className="grid gap-3 border-b border-line py-8 md:grid-cols-2 md:gap-12">
                <dt className="font-display text-2xl leading-snug">{item.title}</dt>
                <dd className="max-w-xl leading-relaxed text-mist">{item.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="relative overflow-hidden bg-[linear-gradient(to_bottom,var(--color-sumi),#1b2745_45%,#6d4a56_66%,#c9785a_74%,#14192a_74.5%,var(--color-sumi))]">
          <div className={`${shell} flex flex-col items-center pt-24 text-center sm:pt-32`}>
            <h2 className="font-display text-5xl leading-tight font-bold sm:text-6xl">Light the first lantern</h2>
            <p className="mt-5 max-w-md leading-relaxed text-washi/85">
              Add a URL, choose your regions, and the watch begins within a minute.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg">
                <Link href="/sign-up">Create your workspace</Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="border-washi/40 bg-sumi/30">
                <Link href="/demo">Explore the live demo</Link>
              </Button>
            </div>
            <Torii className="mt-6 w-full max-w-xl" />
          </div>
        </section>
      </main>
      <footer className="border-t border-line py-10">
        <div className={`${shell} flex flex-wrap items-center justify-between gap-4 text-sm text-stone`}>
          <Logo className="text-washi" />
          <p>Distributed uptime monitoring.</p>
          <a href="https://github.com/Kanavpreet-Singh/KageWatch-" className="transition-colors hover:text-washi">
            Source on GitHub
          </a>
        </div>
      </footer>
    </>
  );
}
