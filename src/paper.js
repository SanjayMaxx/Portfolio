// Education and certifications as a two-sided sheet, after the "paper.html" asset.
// It is real HTML, so the text stays sharp. Drag it, use the buttons or the arrow keys.
import { h } from './dom.js';

export function paperSheet(scene, ui, sound) {
  const [first, ...rest] = scene.items;
  if (!first) return '';
  const block = (it) => [h('h3', {}, it.title), h('p', {}, it.text)];
  const front = h('div', { class: 'face front' }, block(first), h('span', { class: 'page' }, '1 / 2'));
  const back = h('div', { class: 'face back' }, rest.flatMap(block), h('span', { class: 'page' }, '2 / 2'));
  const sheet = h('div', { class: 'paper', tabindex: '0', role: 'group', 'aria-label': ui.paper }, front, back);

  let angle = 0;
  let spinning = false;
  const showing = () => (Math.abs(Math.round(angle / 180)) % 2 ? back : front);
  // At rest there is no 3D transform at all, which keeps the text crisp.
  const rest_ = () => {
    spinning = false;
    sheet.classList.remove('spin', 'drag');
    sheet.style.transform = '';
    const up = showing();
    for (const face of [front, back]) {
      face.classList.toggle('away', face !== up);
      face.setAttribute('aria-hidden', String(face !== up));
    }
  };
  const set = (deg) => { sheet.style.transform = `perspective(1100px) rotateY(${deg}deg)`; };
  const start = () => {
    if (spinning) return;
    spinning = true;
    sheet.classList.add('spin', 'drag'); // 'drag' places it without animating
    set(angle);
    sheet.getBoundingClientRect();
  };
  const turnTo = (deg) => {
    start();
    sheet.classList.remove('drag');
    angle = deg;
    set(angle);
    sound();
    clearTimeout(sheet.timer);
    sheet.timer = setTimeout(rest_, 620);
  };
  const turn = (dir) => turnTo((Math.round(angle / 180) + dir) * 180);

  let from = null;
  sheet.addEventListener('pointerdown', (e) => {
    from = { x: e.clientX, angle };
    sheet.setPointerCapture(e.pointerId);
    clearTimeout(sheet.timer);
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!from) return;
    start();
    sheet.classList.add('drag');
    angle = from.angle + (e.clientX - from.x) * 0.8;
    set(angle);
  });
  const release = () => {
    if (!from) return;
    const moved = angle - from.angle;
    from = null;
    if (Math.abs(moved) > 4) turnTo(Math.round(angle / 180) * 180);
    else turn(1); // a plain click turns it over
  };
  sheet.addEventListener('pointerup', release);
  sheet.addEventListener('pointercancel', release);
  sheet.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: -1, ArrowRight: 1, Enter: 1, ' ': 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    turn(dir);
  });
  rest_();

  return h('div', { class: 'papers' },
    sheet,
    h('div', { class: 'turns' },
      h('button', { class: 'btn ghost glassy', onclick: () => turn(-1), 'aria-label': ui.turnLeft }, '←'),
      h('button', { class: 'btn ghost glassy', onclick: () => turn(1), 'aria-label': ui.turnRight }, '→'),
      h('span', { class: 'muted' }, ui.drag)));
}
