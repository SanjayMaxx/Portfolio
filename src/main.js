import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/600.css';
import './style.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { loadContent } from './content.js';
import { h } from './dom.js';
import { play, setSound, ambience } from './sound.js';
import { paperSheet } from './paper.js';

gsap.registerPlugin(ScrollTrigger);

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const worldCode = import('./world.js'); // fetched alongside the text, not after it
worldCode.catch(() => {}); // a failure is handled where it is used
const content = await loadContent();
const { profile, contact, ui, scenes } = content;
// The opening heading is the profile, so the admin edits name and role in one place.
Object.assign(scenes.hero, { kicker: profile.role, title: profile.name });
const ids = Object.keys(scenes);
const safeUrl = (u) => (/^https:\/\//.test(u) ? u : '#');

let lenis = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
const goTo = (id) => {
  const el = document.getElementById(id);
  const y = id === 'hero' ? 0 : el.offsetTop + (el.offsetHeight - innerHeight) / 2;
  play('click');
  lenis ? lenis.scrollTo(y, { duration: 1.6 }) : scrollTo(0, y);
};

/* ---------- contact links ---------- */
const contactLinks = () => h('div', { class: 'links' },
  h('a', { class: 'btn', href: `mailto:${contact.email}` }, 'Email'),
  h('a', { class: 'btn ghost', href: safeUrl(contact.linkedin), target: '_blank', rel: 'noopener' }, 'LinkedIn'),
  h('a', { class: 'btn ghost', href: `tel:${contact.phone.replace(/[^\d+]/g, '')}` }, contact.phone),
  h('p', { class: 'mail' }, contact.email),
);

/* ---------- Quick View ---------- */
const quick = document.getElementById('quick');
quick.append(
  h('div', { class: 'sheet', 'data-lenis-prevent': true },
    h('button', { class: 'btn ghost close', onclick: () => quick.close() }, ui.close),
    h('h2', {}, profile.name),
    h('p', { class: 'sub' }, profile.role),
    h('p', {}, h('a', { href: `mailto:${contact.email}` }, contact.email), ' · ',
      h('a', { href: `tel:${contact.phone.replace(/[^\d+]/g, '')}` }, contact.phone), ' · ',
      h('a', { href: safeUrl(contact.linkedin), target: '_blank', rel: 'noopener' }, 'LinkedIn')),
    h('a', { class: 'btn', href: '/resume.pdf', download: 'Sanjay-Bhargav-Varma-Resume.pdf' }, ui.resume),
    ids.filter((id) => id !== 'hero' && id !== 'contact').map((id) => {
      const s = scenes[id];
      return h('section', { class: id === 'agents' ? 'featured' : null },
        h('p', { class: 'kicker' }, s.kicker), h('h3', {}, s.title), h('p', {}, s.text),
        h('ul', {}, s.items.map((it) => h('li', {}, h('strong', {}, it.title), ': ', it.text,
          it.tags.length ? h('span', { class: 'muted' }, ` (${it.tags.join(', ')})`) : '',
          it.points?.length ? h('ul', {}, it.points.map((t) => h('li', {}, t))) : ''))));
    }),
  ),
);
const openQuick = () => { play('click'); quick.showModal(); lenis?.stop(); };
quick.addEventListener('close', () => lenis?.start());
quick.addEventListener('click', (e) => { if (e.target === quick) quick.close(); }); // outside the sheet

/* ---------- header ---------- */
const navIds = ['tester', 'agents', 'field', 'workhub', 'testlab', 'journey'];
const pill = h('i', { class: 'pill', 'aria-hidden': 'true' });
const navLinks = navIds.map((id) => h('button', { class: `navlink${id === 'agents' ? ' star' : ''}`, 'data-id': id, onclick: () => goTo(id) }, scenes[id].label));
const nav = h('nav', { 'aria-label': 'Sections', class: 'glassy' },
  pill, navLinks,
  h('button', { class: 'navlink quick', onclick: openQuick }, ui.quickView),
  h('button', { class: 'btn', onclick: () => goTo('contact') }, ui.contact));
const movePill = (el) => {
  pill.style.opacity = el ? 1 : 0;
  if (!el) return;
  pill.style.width = `${el.offsetWidth}px`;
  pill.style.transform = `translateX(${el.offsetLeft}px)`;
};
const activeLink = () => nav.querySelector('[aria-current]');
nav.addEventListener('pointerover', (e) => { const el = e.target.closest('.navlink'); if (el) movePill(el); });
nav.addEventListener('pointerleave', () => movePill(activeLink()));
document.getElementById('top').append(
  h('button', { class: 'brand', onclick: () => goTo('hero') },
    h('b', {}, 'SBV'), h('span', {}, profile.name, h('small', {}, profile.role))),
  nav,
  h('i', { class: 'scrollline', 'aria-hidden': 'true' }),
);
const scrollLine = document.querySelector('.scrollline');

/* ---------- scenes ---------- */
function items(scene) {
  if (!scene.items.length) return '';
  const detail = h('div', { class: 'detail', 'aria-live': 'polite' });
  const buttons = scene.items.slice(0, 3).map((it, i) =>
    h('button', { class: 'item glassy', 'aria-expanded': 'false', onclick: () => { play('click'); show(open === i ? -1 : i); } }, it.title));
  let open = -1;
  function show(i) {
    open = i;
    buttons.forEach((b, j) => b.setAttribute('aria-expanded', String(j === open)));
    detail.replaceChildren();
    if (open < 0) return;
    // One click shows the whole story: what it was, what was done, and the tools.
    const it = scene.items[open];
    detail.append(h('div', { class: 'card glassy', 'data-lenis-prevent': true },
      h('p', {}, it.text),
      it.points?.length ? h('ul', {}, it.points.map((t) => h('li', {}, t))) : '',
      it.tags.length ? h('div', { class: 'fan' }, it.tags.map((t) => h('span', {}, t))) : ''));
  }
  // Wide screens open the first one already; a busy reader sees the work at once.
  if (matchMedia('(min-width: 801px) and (min-height: 640px)').matches) show(0);
  return h('div', { class: 'work' }, h('div', { class: 'items' }, buttons), detail);
}

// "250+ automated scenarios": the number counts up with the test tiles.
let count = null;
function title(id, text) {
  const found = id === 'wall' && /^(\d+)(.*)$/.exec(text);
  if (!found) return text;
  const node = h('span', { class: 'count' }, found[1]);
  count = { node, max: Number(found[1]) };
  return [node, found[2]];
}

const main = document.getElementById('scenes');
ids.forEach((id, i) => {
  const s = scenes[id];
  const hero = id === 'hero';
  main.append(h('section', { id, class: `scene ${hero ? 'hero' : i % 2 ? 'left' : 'right'} s-${id}` },
    h('div', { class: 'panel' },
      h('p', { class: id === 'agents' ? 'kicker badge' : 'kicker' }, s.kicker),
      h(hero ? 'h1' : 'h2', {}, title(id, s.title)),
      s.text && h('p', { class: 'lead' }, s.text),
      hero && h('div', { class: 'actions' },
        h('button', { class: 'btn big', onclick: () => goTo('tester') }, `${ui.start} →`),
        h('span', { class: 'hint glassy', 'aria-hidden': 'true' }, h('span', { class: 'mouse' }), ui.hint)),
      id === 'journey' ? paperSheet(s, ui, () => play('paper')) : items(s),
      id === 'contact' && h('p', { class: 'released-badge', role: 'status' }, h('b', {}, '✓'), ui.released),
      id === 'contact' && contactLinks(),
    )));
});

/* ---------- test run bar, bugs, switches ---------- */
const step = h('b', { class: 'step' }, '');
const passed = h('span', { class: 'passed' }, '');
const segments = ids.map((id) => h('button', { 'aria-label': scenes[id].label, title: scenes[id].label, onclick: () => goTo(id) }));
const bugCount = h('b', {}, '0');
let world = null;
const catchButton = h('button', { class: 'catch', disabled: true, onclick: () => world?.catchBug() }, ui.catchBug, ' ', h('kbd', {}, 'B'));
const toast = h('p', { class: 'toast', role: 'status' });

const toggle = (label, value, apply) => {
  const button = h('button', { class: 'switch', 'aria-pressed': String(value) }, label);
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(next));
    apply(next);
  });
  return button;
};
document.body.classList.add('glass');

document.getElementById('hud').append(
  h('div', { class: 'switches glassy' },
    toggle(ui.sound, false, setSound),
    h('a', { class: 'switch admin', href: '/admin.html' }, 'Admin'),),
  h('div', { class: 'run glassy' },
    h('span', { class: 'runlabel' }, ui.progress), h('div', { class: 'segments' }, segments), step, passed),
  h('div', { class: 'bugs glassy only3d' }, h('span', {}, h('span', { class: 'word' }, `${ui.bugs} `), h('span', { class: 'icon', 'aria-hidden': 'true' }, '🐞 '), bugCount), catchButton),
  toast,
);

addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'b' || e.ctrlKey || e.metaKey || e.altKey || quick.open) return;
  world?.catchBug();
});

/* ---------- scroll position ---------- */
// f runs from 0 (hero) to ids.length - 1; each whole number is a resting stop.
const state = { f: 0 };
const sections = [...document.querySelectorAll('.scene')];
let active = -1;
// An empty aria-current means "false" to screen readers, so it needs a value.
const mark = (el, on) => (on ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current'));
// The middle of the screen when section i is at rest.
const rest = (i) => (i ? sections[i].offsetTop + sections[i].offsetHeight / 2 : innerHeight / 2);
// Share of each trip where the view holds still, so a small nudge does not move it.
const HOLD = 0.1;
function measure() {
  const y = scrollY + innerHeight * 0.5;
  let i = 0;
  while (i < ids.length - 2 && y > rest(i + 1)) i += 1;
  const p = (y - rest(i)) / (rest(i + 1) - rest(i));
  const hold = i ? HOLD : 0.03; // the first scroll answers at once
  state.f = i + Math.min(Math.max((p - hold) / (1 - hold - HOLD), 0), 1);
  scrollLine.style.transform = `scaleX(${scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)})`;
  const now = Math.round(state.f);
  if (now === active) return;
  active = now;
  sections.forEach((el, k) => el.classList.toggle('active', k === active));
  segments.forEach((el, k) => {
    el.classList.toggle('done', k <= active);
    mark(el, k === active);
  });
  step.textContent = scenes[ids[active]].label;
  passed.textContent = `${active + 1}/${ids.length}`;
  navLinks.forEach((el) => mark(el, el.dataset.id === ids[active]));
  movePill(activeLink());
}
ScrollTrigger.create({ start: 0, end: 'max', onUpdate: measure, onRefresh: measure });
// A link such as /#agents opens at that stop.
const asked = location.hash.slice(1);
if (ids.includes(asked)) {
  const el = document.getElementById(asked);
  const y = asked === 'hero' ? 0 : el.offsetTop + (el.offsetHeight - innerHeight) / 2;
  history.scrollRestoration = 'manual';
  lenis?.resize(); // the stops were added after it measured the page
  lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y);
}
measure();

/* ---------- 3D world, loaded after the text is on screen ---------- */
const loader = document.getElementById('loader');
const done = () => loader.classList.add('gone');
const failed = () => { document.body.classList.add('no3d'); done(); };
setTimeout(done, 12000); // a slow connection still gets in; the rest follows
let toastTimer = 0;
worldCode
  .then(({ createWorld }) => createWorld({
    canvas: document.getElementById('world'),
    state,
    ids,
    spots: Object.fromEntries(ids.map((id) => [id, scenes[id].spot])),
    reduced,
    paused: () => quick.open,
    on: {
      bug: (n, total, kind) => {
        bugCount.textContent = `${n}/${total}`;
        if (!n) return;
        const all = n === total;
        play(all ? 'cheer' : 'catch');
        toast.textContent = all ? ui.allCaught : `${ui.bugCaught}: ${ui.bugNames[kind]} · ${n}/${total}`;
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), all ? 4200 : 2200);
      },
      lost: failed,
      swing: () => play('swing'),
      air: ambience,
      checkpoint: () => play('checkpoint'),
      poke: () => play('click'),
      finale: (on) => {
        document.getElementById('contact').classList.toggle('released', on);
        if (on) play('cheer');
      },
      bugHere: (here) => { catchButton.disabled = !here; },
      arrive: (i) => { if (i) play('arrive'); },
      onCount: (lit) => {
        if (!count) return;
        count.node.textContent = String(Math.round((count.max * lit) / 250));
        play('tick');
      },
      onLaunch: () => play('launch'),
    },
  }))
  .then((w) => { world = w; return w.ready; })
  .then(done)
  .catch((e) => { console.error(e); failed(); });
