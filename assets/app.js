const { gsap, ScrollTrigger, SplitText } = window;
gsap.registerPlugin(ScrollTrigger, SplitText);
const root = document.documentElement;
const $ = (s, c = document) => c.querySelector(s), $$ = (s, c = document) => [...c.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;
const small = () => innerWidth < 900;

const slot = $('#holo-slot'), canvas = $('#holo');
let holo = null;

// ---------- hologram ----------
async function startHologram() {
  if (!canvas) return;
  try {
    const { createHologram } = await import('./holo.js');
    holo = await createHologram(canvas, { small: small() });
    root.classList.add('webgl');
  } catch (e) {
    console.warn('3D unavailable', e);
    root.classList.add('no-webgl');
  }
}

// where the brain sits: its slot in the hero, then a faint companion while scrolling
const dock = { t: 0 };
function home() {
  const r = slot.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2 - Math.min(scrollY, innerHeight) * .35, size: Math.min(r.width, r.height * 1.12) * .94 };
}
let introActive = false;
function place(time) {
  if (!holo) return;
  const s = holo.state;
  if (!introActive) {
    const a = home(), t = dock.t;
    const b = { x: innerWidth * (small() ? .5 : .8), y: innerHeight * .5, size: innerHeight * (small() ? .55 : .8) };
    s.x = a.x + (b.x - a.x) * t; s.y = a.y + (b.y - a.y) * t; s.size = a.size + (b.size - a.size) * t;
    s.alpha = 1 - t * .87; s.spin = t * 1.9;
  }
  holo.render(time);
}

// ---------- intro ----------
function intro() {
  const s = holo.state, curtain = $('#curtain'), flash = $('#flash'), skip = $('#skip'), line = $('#boot-line');
  introActive = true;
  root.classList.add('intro');
  const size = Math.min(innerWidth * .92, innerHeight * .95);
  Object.assign(s, { x: innerWidth / 2, y: innerHeight / 2, size, assemble: 0, shell: 0, rings: 0, alpha: 1 });
  const tl = gsap.timeline({ onComplete: end });
  tl.fromTo(line, { top: '0%', opacity: 1 }, { top: '100%', opacity: 0, duration: .65, ease: 'power2.in' }, 0)
    .to(s, { assemble: 1, duration: 1.9, ease: 'power1.inOut' }, .3)
    .to(s, { rings: 1, duration: .8 }, .7)
    .to(s, { shell: 1, duration: 1.1, ease: 'power2.in' }, 1.1)
    .to(s, { glitch: .5, duration: .06, yoyo: true, repeat: 7 }, 2.45)
    .to(s, { white: 1, duration: .09, yoyo: true, repeat: 3 }, 2.62)
    .to(s, { white: 1, size: size * 1.12, duration: .22, ease: 'power3.in' }, 2.98)
    .to(flash, { opacity: 1, duration: .14, ease: 'power3.in' }, 3.08)
    .add(() => {
      introActive = false;
      Object.assign(s, { white: 0, glitch: 0 });
      root.classList.remove('intro'); curtain.hidden = true; skip.hidden = true;
      reveal();
    }, 3.22)
    .to(flash, { opacity: 0, duration: .55, ease: 'power2.out' }, 3.24);

  function end() { introActive = false; try { sessionStorage.setItem('orankio_intro', '1'); } catch { /* private mode */ } }
  skip.onclick = () => tl.progress(1);
  addEventListener('keydown', e => { if (e.key === 'Escape') tl.progress(1); }, { once: true });
  window.__seek = (t) => { tl.pause(t, false); };
}

// ---------- page entrance ----------
let revealed = false;
function reveal() {
  if (revealed) return;
  revealed = true;
  root.classList.add('ready');
  if (reduce) return;
  const title = $('[data-split]');
  if (title) {
    const split = SplitText.create(title, { type: 'chars' });
    gsap.from(split.chars, { yPercent: 70, rotationX: -80, opacity: 0, duration: .9, stagger: .055, ease: 'back.out(1.6)' });
  }
  gsap.from('[data-enter]', { y: 26, opacity: 0, duration: .8, stagger: .09, delay: .2, ease: 'power3.out' });
  gsap.from('.topbar', { yPercent: -110, duration: .7, ease: 'power3.out' });
  ScrollTrigger.refresh();
}

// ---------- scrolling ----------
function scrollEffects() {
  const bar = $('#progress');
  if (bar) gsap.to(bar, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: .3 } });
  if (slot) gsap.to(dock, { t: 1, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 20%', scrub: .6 } });

  $$('.panel').forEach(el => ScrollTrigger.create({ trigger: el, start: 'top 88%', once: true, onEnter: () => el.classList.add('on') }));
  if (reduce) return;
  gsap.to('.grid-floor', { backgroundPositionY: '900px', ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 1 } });

  $$('h2').forEach(h => {
    const split = SplitText.create(h, { type: 'words,chars' });
    gsap.from(split.chars, { opacity: 0, x: -14, filter: 'blur(8px)', duration: .5, stagger: .03, ease: 'power2.out',
      scrollTrigger: { trigger: h, start: 'top 86%', once: true } });
  });
  $$('[data-rise]').forEach((el, i) => gsap.from(el, { y: 46, opacity: 0, duration: .85, delay: (i % 4) * .06, ease: 'power3.out',
    scrollTrigger: { trigger: el, start: 'top 90%', once: true } }));
}

function counters() {
  $$('[data-count]').forEach(el => {
    const final = el.textContent;
    const parts = final.split(/(\d[\d.,\s ]*\d|\d)/);
    if (reduce) return;
    const o = { p: 0 };
    gsap.to(o, { p: 1, duration: 1.6, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%', once: true },
      onUpdate() {
        el.textContent = o.p >= 1 ? final : parts.map((s, i) => {
          if (i % 2 === 0) return s;
          const dec = s.match(/[.,](\d)$/), thousands = s.match(/^\d{1,3}[.,\s ]\d{3}$/);
          const n = parseFloat(thousands ? s.replace(/\D/g, '') : s.replace(',', '.')) * o.p;
          if (dec && !thousands) return n.toFixed(1).replace('.', s.includes(',') ? ',' : '.');
          return String(Math.round(n));
        }).join('');
      } });
  });
}

// ---------- pointer: tilt, glow, crosshair ----------
function pointerEffects() {
  if (holo) addEventListener('pointermove', e => {
    holo.pointer.x = e.clientX / innerWidth - .5; holo.pointer.y = e.clientY / innerHeight - .5;
  }, { passive: true });
  if (!fine || reduce) return;
  const cross = $('#cross');
  if (cross) {
    const x = gsap.quickTo(cross, 'x', { duration: .18, ease: 'power3' }), y = gsap.quickTo(cross, 'y', { duration: .18, ease: 'power3' });
    addEventListener('pointermove', e => { x(e.clientX); y(e.clientY); cross.classList.add('live'); }, { passive: true });
    document.addEventListener('pointerover', e => cross.classList.toggle('hot', !!e.target.closest('a,button,summary')));
  }
  $$('.panel').forEach(el => {
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      el.style.setProperty('--mx', px * 100 + '%'); el.style.setProperty('--my', py * 100 + '%');
      if (el.classList.contains('tilt')) gsap.to(el, { rotationY: (px - .5) * 4, rotationX: (.5 - py) * 4, transformPerspective: 1100, duration: .4 });
    });
    el.addEventListener('pointerleave', () => gsap.to(el, { rotationX: 0, rotationY: 0, duration: .6 }));
  });
}

// ---------- the recorded example ----------
function demo() {
  const box = $('#demo');
  if (!box) return;
  const out = $('.answer', box), buttons = $$('[data-answer]', box);
  let timer = 0;
  const play = (b) => {
    clearInterval(timer);
    buttons.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    box.dataset.mode = b.dataset.mode;
    const chars = [...b.dataset.answer];
    if (reduce) { out.textContent = b.dataset.answer; return; }
    let i = 0; out.textContent = '';
    timer = setInterval(() => { i += 2; out.textContent = chars.slice(0, i).join(''); if (i >= chars.length) clearInterval(timer); }, 22);
  };
  buttons.forEach(b => b.addEventListener('click', () => play(b)));
  ScrollTrigger.create({ trigger: box, start: 'top 70%', once: true, onEnter: () => play(buttons[0]) });
}

// ---------- page changes: a scan sweeps across ----------
function transitions() {
  if (reduce) return;
  const wipe = $('#wipe');
  if (!wipe) return;
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="/"]');
    if (!a || a.target || a.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || /\.(pdf|tex)$/.test(a.pathname) || a.pathname === location.pathname) return;
    e.preventDefault();
    gsap.fromTo(wipe, { scaleY: 0, opacity: 1 }, { scaleY: 1, duration: .32, ease: 'power3.in', onComplete: () => { location.href = a.href; } });
  });
  addEventListener('pageshow', () => gsap.set(wipe, { scaleY: 0 }));
}

// ---------- start ----------
(async () => {
  await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]);
  await startHologram();
  let seen = false;
  try { seen = !!sessionStorage.getItem('orankio_intro'); } catch { /* private mode */ }
  const forced = location.search.includes('intro');
  const playIntro = holo && slot && !reduce && (forced || (!seen && !location.hash && scrollY < 40));

  scrollEffects();
  counters();
  pointerEffects();
  demo();
  transitions();

  if (holo) {
    const full = () => Object.assign(holo.state, { assemble: 1, shell: 1, rings: 1 });
    if (playIntro) intro(); else full();
    const t0 = performance.now();
    let visible = true;
    document.addEventListener('visibilitychange', () => { visible = !document.hidden; });
    addEventListener('resize', () => { holo.resize(); if (reduce) place(2); });
    if (reduce) {
      full(); place(2);
      addEventListener('scroll', () => place(2), { passive: true });
    } else {
      gsap.ticker.add(() => { if (visible) place((performance.now() - t0) / 1000); });
    }
  }
  clearTimeout(window.__bootTimer);
  if (!playIntro) { const c = $('#curtain'); if (c) c.hidden = true; const k = $('#skip'); if (k) k.hidden = true; reveal(); }
  root.classList.remove('boot');
  const replay = $('#replay');
  if (replay) replay.onclick = () => { try { sessionStorage.removeItem('orankio_intro'); } catch { /* private mode */ } scrollTo(0, 0); location.search = '?intro'; };
})();
