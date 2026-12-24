import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { motion, systemMotion } from '../scene/motion';
import { mountStage } from '../scene/stage';
import { wireMotionToggles } from './motion-toggle';

gsap.registerPlugin(ScrollTrigger);
wireMotionToggles();

const hero = document.querySelector<HTMLElement>('[data-hero]');
const steppe = document.querySelector<HTMLElement>('[data-scene="steppe"]');
if (hero && steppe) {
  const stage = mountStage(steppe, () => import('../scene/scenes/steppe'), motion);
  // While motion is off the picture holds where it is instead of jumping back to the start.
  const report = (progress: number) => {
    if (motion.allowed) stage.setProgress(progress);
  };
  const trigger = ScrollTrigger.create({
    trigger: hero,
    start: 'top top',
    end: 'bottom top',
    onUpdate: (self) => report(self.progress),
    onRefresh: (self) => report(self.progress),
  });
  motion.subscribe(() => report(trigger.progress));
}

const placard = document.querySelector<HTMLElement>('[data-scene="placard"]');
if (placard) {
  const stage = mountStage(placard, () => import('../scene/scenes/placard'), systemMotion);
  // The placard turns to face the viewer as it arrives, and rests facing while motion is off.
  const report = (progress: number) => stage.setProgress(systemMotion.allowed ? progress : 1);
  const trigger = ScrollTrigger.create({
    trigger: placard,
    start: 'top bottom',
    end: 'center center',
    onUpdate: (self) => report(self.progress),
    onRefresh: (self) => report(self.progress),
  });
  systemMotion.subscribe(() => report(trigger.progress));
}

// The markup is the finished cloth. Scrubbing only exists while motion is allowed,
// and reverting the context puts the cloth back. Only transforms move, so scrolling repaints nothing.
function insertPicks(): () => void {
  const near = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) entry.target.toggleAttribute('data-near', entry.isIntersecting);
    },
    { rootMargin: '25% 0px' },
  );
  for (const swatch of document.querySelectorAll<HTMLElement>('[data-scrub] [data-weave]')) {
    near.observe(swatch);
    const timeline = gsap.timeline({
      scrollTrigger: { trigger: swatch, start: 'top 90%', end: 'center 45%', scrub: 0.5 },
    });
    swatch.querySelectorAll('[data-pick]').forEach((pick, index) => {
      const side = pick.hasAttribute('data-from-right') ? 100 : -100;
      const slide = { xPercent: 0, duration: 1, ease: 'power1.inOut' };
      // The strip slides in while its cloth slides the other way, so the cloth stands still.
      timeline
        .fromTo(pick, { xPercent: side }, slide, index * 0.6)
        .fromTo(pick.firstElementChild, { xPercent: -side }, slide, index * 0.6);
    });
  }
  return () => near.disconnect();
}

let weaving: gsap.Context | null = null;
function weave(allowed: boolean): void {
  weaving?.revert();
  weaving = allowed ? gsap.context(insertPicks) : null;
}
motion.subscribe(weave);
weave(motion.allowed);
