import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { systemMotion } from '../scene/motion';
import { mountStage } from '../scene/stage';

gsap.registerPlugin(ScrollTrigger);

// Share of the distance between two step centres over which a formation is held at each end.
const HOLD = 0.28;

const story = document.querySelector<HTMLElement>('[data-story-section]');
const visual = story?.querySelector<HTMLElement>('[data-story-visual]');
const host = visual?.querySelector<HTMLElement>('[data-scene="placard"]');

if (story && visual && host) {
  const stage = mountStage(host, () => import('../scene/scenes/placard'), systemMotion);
  const steps = [...story.querySelectorAll<HTMLElement>('[data-step]')];
  // Must match the stacked layout breakpoint in the page styles.
  const stacked = matchMedia('(max-width: 899px)');

  // 0 while the first step is centred in the free part of the viewport, 1 for the second, and so on.
  const measure = () => {
    const covered = stacked.matches ? visual.offsetHeight : 0;
    const focus = covered + (innerHeight - covered) / 2;
    const centres = steps.map((step) => {
      const box = step.getBoundingClientRect();
      return box.top + box.height / 2;
    });
    const next = centres.findIndex((centre) => centre > focus);
    if (next === 0) return 0;
    if (next === -1) return centres.length - 1;
    const travelled = (focus - centres[next - 1]) / (centres[next] - centres[next - 1]);
    return next - 1 + gsap.parseEase('power1.inOut')(gsap.utils.clamp(0, 1, (travelled - HOLD) / (1 - 2 * HOLD)));
  };

  const update = () => {
    const progress = measure();
    const active = Math.round(progress);
    stage.setProgress(systemMotion.allowed ? progress : active);
    steps.forEach((step, index) => step.toggleAttribute('data-inactive', index !== active));
  };

  ScrollTrigger.create({
    trigger: story,
    start: 'top bottom',
    end: 'bottom top',
    onUpdate: update,
    onRefresh: update,
  });
  systemMotion.subscribe(update);
  update();
}
