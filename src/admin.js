import { createClient } from '@supabase/supabase-js';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/600.css';
import './admin.css';
import { defaults, merge } from './content.js';
import { h } from './dom.js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const db = url && key ? createClient(url, key) : null;
const root = document.getElementById('admin');
const note = h('p', { class: 'note', role: 'status' });
const say = (text, bad = false) => { note.textContent = text; note.classList.toggle('bad', bad); };
const show = (...nodes) => root.replaceChildren(h('a', { href: '/' }, '← Portfolio'), ...nodes, note);
const explain = (e) => (/fetch|network/i.test(e.message)
  ? 'Cannot reach Supabase. Check that the project exists and is not paused (see SUPABASE_SETUP.md).'
  : e.message);
const field = (label, input) => h('label', {}, h('span', {}, label), input);
const pretty = (k) => (/^\d+$/.test(k) ? `Item ${+k + 1}` : k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()));

let draft = null;
let dirty = false;
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

// One input per text in the content; groups for objects and lists.
function form(obj, k, label) {
  const value = obj[k];
  if (typeof value === 'string') {
    const long = value.length > 60 || k === 'text';
    const input = h(long ? 'textarea' : 'input', { rows: long ? 3 : null });
    input.value = value;
    input.addEventListener('input', () => { obj[k] = input.value; dirty = true; });
    return field(pretty(String(k)), input);
  }
  const isTags = k === 'tags';
  if (isTags) {
    const input = h('textarea', { rows: 2 });
    input.value = value.join(', ');
    input.addEventListener('input', () => {
      obj[k] = input.value.split(',').map((t) => t.trim()).filter(Boolean);
      dirty = true;
    });
    return field('Tags (comma separated)', input);
  }
  const children = Object.keys(value).map((c) => form(value, c, pretty(c)));
  if (!children.length) return '';
  return h('details', {}, h('summary', {}, label), children);
}

function login() {
  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const password = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  show(h('h1', {}, 'Sign in'), h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      say('Checking…');
      const { error } = await db.auth.signInWithPassword({ email: email.value, password: password.value });
      if (error) say(explain(error), true);
      else editor();
    },
  }, field('Email', email), field('Password', password), h('button', {}, 'Sign in')));
}

async function editor() {
  say('Loading…');
  const { data: { user } } = await db.auth.getUser();
  if (!user) return login();
  const [admin, row] = await Promise.all([
    db.from('site_admins').select('user_id').eq('user_id', user.id).maybeSingle(),
    db.from('site_content').select('content').eq('id', 'main').maybeSingle(),
  ]);
  const signOut = h('button', { class: 'ghost', onclick: async () => { dirty = false; await db.auth.signOut(); say(''); login(); } }, 'Sign out');
  const failed = admin.error || row.error;
  if (failed || !admin.data) {
    show(h('h1', {}, 'No access'), signOut);
    return say(failed ? explain(failed) : 'This account is not listed as an admin.', true);
  }
  // Start from what is saved; if nothing is saved yet, from the built-in text.
  draft = structuredClone(row.data ? merge(defaults, row.data.content) : defaults);
  dirty = false;

  const save = async (e) => {
    e.preventDefault();
    say('Saving…');
    const { error } = await db.from('site_content').upsert({ id: 'main', content: draft, updated_at: new Date().toISOString() });
    if (error) return say(explain(error), true);
    dirty = false;
    say('Saved. Reload the portfolio to see it.');
  };
  const pw = (auto, min) => h('input', { type: 'password', autocomplete: auto, minlength: min, required: true });
  const next = pw('new-password', 10);
  const again = pw('new-password', 10);
  const current = pw('current-password');
  // Changes to sign-in details need the current password again. It is checked and not kept.
  const confirmed = async (input) => {
    const { error } = await db.auth.signInWithPassword({ email: user.email, password: input.value });
    if (error) say('Current password is wrong.', true);
    return !error;
  };
  const changePassword = async (e) => {
    e.preventDefault();
    if (next.value !== again.value) return say('The new passwords do not match.', true);
    if (!(await confirmed(current))) return;
    const { error } = await db.auth.updateUser({ password: next.value });
    if (error) return say(explain(error), true);
    e.target.reset();
    say('Password changed.');
  };
  const newEmail = h('input', { type: 'email', autocomplete: 'email', required: true });
  const emailPassword = pw('current-password');
  const changeEmail = async (e) => {
    e.preventDefault();
    const email = newEmail.value.trim().toLowerCase();
    if (email === user.email) return say('That is already your sign-in email.', true);
    if (!(await confirmed(emailPassword))) return;
    say('Sending…');
    const { data, error } = await db.auth.updateUser({ email }, { emailRedirectTo: `${location.origin}/admin.html` });
    if (error) return say(explain(error), true);
    e.target.reset();
    // With confirmation on, Supabase keeps the old email until the links are opened.
    say(data.user.email === email
      ? `Email changed. Sign in with ${email} next time.`
      : 'Check your inbox: open the confirmation link sent to the new address (and the old one, if asked).');
  };

  show(
    h('h1', {}, 'Edit portfolio text'),
    h('p', {}, `Signed in as ${user.email} `, signOut),
    h('form', { onsubmit: save }, Object.keys(draft).map((k) => form(draft, k, pretty(k))), h('button', { class: 'save' }, 'Save and publish')),
    h('details', {}, h('summary', {}, 'Change sign-in email'),
      h('form', { onsubmit: changeEmail }, field('New email', newEmail), field('Current password', emailPassword), h('button', {}, 'Change email'))),
    h('details', {}, h('summary', {}, 'Change password'),
      h('form', { onsubmit: changePassword }, field('Current password', current), field('New password (10+ characters)', next), field('Repeat new password', again), h('button', {}, 'Change password'))),
    h('p', {}, 'Changing the email or password here does not change the contact email shown on the portfolio.'),
  );
  say('');
}

if (!db) {
  show(h('h1', {}, 'Admin needs setup'), h('p', {}, 'Add the two VITE_SUPABASE values to site/.env.local, then follow SUPABASE_SETUP.md.'));
} else {
  // Confirmation links come back here with a message or an error in the address.
  const back = new URLSearchParams(location.hash.slice(1));
  // Only our own wording is shown, never the text carried by the link.
  const message = back.has('error') ? 'That link is invalid or has expired.'
    : back.has('message') && 'Link confirmed. If a second email was sent, open that link too.';
  db.auth.getSession().then(async ({ data }) => {
    await (data.session ? editor() : login());
    if (message) say(message, back.has('error'));
  });
}
