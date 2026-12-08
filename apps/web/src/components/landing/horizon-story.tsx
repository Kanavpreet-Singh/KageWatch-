"use client";

import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { drawNetwork } from "./scene/globe";
import { createLandscape, type Landscape } from "./scene/landscape";
import { span } from "./scene/palette";

function useScene(canvasRef: React.RefObject<HTMLCanvasElement | null>, progress: MotionValue<number>, still: boolean) {
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    // Canvas cannot read CSS variables, so take the resolved font family once.
    const font = getComputedStyle(document.body).fontFamily;
    let landscape: Landscape;
    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = true;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      landscape = createLandscape(width, height, dpr);
    };

    const paint = (now: number) => {
      const p = progress.get();
      const time = still ? 4 : now / 1000;
      const sink = span(p, 0.32, 0.58);
      ctx.clearRect(0, 0, width, height);
      landscape.draw(ctx, time, sink, 1 - span(p, 0.44, 0.6));
      drawNetwork(ctx, {
        width,
        height,
        progress: p,
        time,
        beacons: landscape.beacons,
        lift: sink * height * 0.5 * (1 - span(p, 0.34, 0.5)),
        font,
      });
    };

    const loop = (now: number) => {
      if (visible) paint(now);
      frame = requestAnimationFrame(loop);
    };

    resize();
    const resizeObserver = new ResizeObserver(() => {
      if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
        resize();
        paint(performance.now());
      }
    });
    resizeObserver.observe(canvas);

    const intersection = new IntersectionObserver(([entry]) => (visible = entry!.isIntersecting));
    intersection.observe(canvas);

    // With reduced motion, redraw only when the reader scrolls.
    const unsubscribe = still ? progress.on("change", () => paint(0)) : undefined;
    if (still) paint(0);
    else frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      unsubscribe?.();
    };
  }, [canvasRef, progress, still]);
}

function Chapter({
  progress,
  range,
  holds = false,
  children,
}: {
  progress: MotionValue<number>;
  range: [number, number, number, number];
  /** The final chapter stays on screen instead of fading out. */
  holds?: boolean;
  children: ReactNode;
}) {
  const opacity = useTransform(progress, range, [0, 1, 1, holds ? 1 : 0]);
  const y = useTransform(progress, range, [28, 0, 0, holds ? 0 : -28]);
  return (
    <motion.div
      style={{ opacity, y }}
      className="pointer-events-none absolute inset-x-0 bottom-0 px-6 pb-10 sm:px-10 md:top-0 md:flex md:items-center md:pb-0 lg:px-16"
    >
      <div className="mx-auto w-full max-w-7xl">
        <div className="max-w-md">{children}</div>
      </div>
    </motion.div>
  );
}

const heading = "font-display text-4xl leading-[1.1] font-bold tracking-tight sm:text-5xl lg:text-6xl";
const body = "mt-5 text-base leading-relaxed text-mist sm:text-lg";

export function HorizonStory() {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  useScene(canvasRef, scrollYProgress, still);

  const heroOpacity = useTransform(scrollYProgress, [0, 0.09], [1, 0]);
  const heroY = useTransform(scrollYProgress, [0, 0.09], [0, -48]);
  const heroEvents = useTransform(scrollYProgress, (p) => (p < 0.06 ? "auto" : "none"));

  return (
    <section ref={sectionRef} className="relative h-[520vh]" aria-label="How KageWatch watches">
      <div className="sticky top-0 h-svh overflow-hidden">
        <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-hidden />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-sumi via-sumi/20 to-transparent md:bg-linear-to-r md:from-sumi/85 md:via-sumi/25" />

        <motion.div
          style={{ opacity: heroOpacity, y: heroY, pointerEvents: heroEvents }}
          className="absolute inset-x-0 bottom-0 px-6 pb-14 sm:px-10 md:top-0 md:flex md:items-center md:pb-0 lg:px-16"
        >
          <div className="mx-auto w-full max-w-7xl">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1.1, ease: [0.2, 0.7, 0.2, 1], delay: 0.15 }}
              className="max-w-xl"
            >
              <h1 className="font-display text-6xl leading-[0.95] font-bold tracking-tight sm:text-7xl lg:text-[6.5rem]">
                KageWatch
              </h1>
              <p className="mt-6 font-display text-xl leading-snug text-washi sm:text-2xl">
                Watch from every horizon. Verify every signal. Let no failure go unnoticed.
              </p>
              <p className={body}>
                Uptime monitoring that checks your sites and APIs from several regions, and wakes you only when they
                agree something is wrong.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild variant="accent" size="lg">
                  <Link href="/demo">Explore the live demo</Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="bg-sumi/40 backdrop-blur-sm">
                  <Link href="/sign-up">Create your workspace</Link>
                </Button>
              </div>
            </motion.div>
          </div>
        </motion.div>

        <Chapter progress={scrollYProgress} range={[0.1, 0.17, 0.3, 0.37]}>
          <h2 className={heading}>Watch from every horizon</h2>
          <p className={body}>
            Sentinels once lit beacons from peak to peak, so that no single tower had to see everything. Your monitors
            are watched the same way: by scouts that stand far apart.
          </p>
        </Chapter>
        <Chapter progress={scrollYProgress} range={[0.46, 0.55, 0.69, 0.75]}>
          <h2 className={heading}>Verify every signal</h2>
          <p className={body}>
            Each check is a round. Every region sends its own request and reports what it saw: status, latency and, when
            it fails, the reason.
          </p>
        </Chapter>
        <Chapter progress={scrollYProgress} range={[0.78, 0.85, 0.99, 1]} holds>
          <h2 className={heading}>Let no failure go unnoticed</h2>
          <p className={body}>
            One scout failing could be a bad route. When most of them fail, twice in a row, KageWatch opens a single
            incident and sends word by email, Slack or webhook.
          </p>
        </Chapter>
      </div>
    </section>
  );
}
