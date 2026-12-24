import { motion } from '../scene/motion';

export function wireMotionToggles(): void {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-motion-toggle]');
  const render = () => {
    for (const button of buttons) {
      button.hidden = reducedMotion.matches;
      button.dataset.allowed = String(motion.allowed);
      const label = (motion.allowed ? button.dataset.pause : button.dataset.play) ?? '';
      button.setAttribute('aria-label', label);
      button.title = label;
    }
  };
  for (const button of buttons) button.addEventListener('click', () => motion.toggle());
  motion.subscribe(render);
  reducedMotion.addEventListener('change', render);
  render();
}
