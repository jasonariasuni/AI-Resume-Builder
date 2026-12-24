// scroll animations. this file only sets css variables and classes, style.css does the drawing.
// if it never runs, the page still shows everything in its finished state.

const root = document.documentElement;
const scene = document.getElementById('scene');
const scraps = [...scene.querySelectorAll('.scrap')];
const steps = [...scene.querySelectorAll('.steps li')];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (n) => Math.min(1, Math.max(0, n));

let queued = false;

function draw() {
  queued = false;
  if (reduceMotion.matches) return;

  // how far through the opening scene we are, from 0 to 1
  const progress = clamp(scrollY / (scene.offsetHeight - innerHeight));

  // each scrap starts moving a little after the one before it
  scraps.forEach((scrap, i) => {
    const t = clamp((progress - 0.03 - i * 0.025) / 0.28);
    scrap.style.setProperty('--g', (t * t * (3 - 2 * t)).toFixed(3)); // ease in and out
  });

  // 1 = notes gather, 2 = wording is rewritten, 3 = template changes
  const step = progress < 0.48 ? 1 : progress < 0.74 ? 2 : 3;
  scene.dataset.step = step;
  steps.forEach((li, i) => li.classList.toggle('on', i === step - 1));
}

// scroll fires very often, so draw at most once per frame
function queue() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(draw);
}

function setMotion() {
  root.classList.toggle('motion', !reduceMotion.matches);
  if (reduceMotion.matches) {
    scene.dataset.step = 3;
    scraps.forEach((scrap) => scrap.style.removeProperty('--g'));
  }
  draw();
}

// form groups slide in the first time they come into view
const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('in');
    seen.unobserve(entry.target);
  }
}, { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('.heading, .group, .preview').forEach((el) => seen.observe(el));

addEventListener('scroll', queue, { passive: true });
addEventListener('resize', queue);
reduceMotion.addEventListener('change', setMotion);
setMotion();
