import defaults from './content.json';

export { defaults };

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Saved data only replaces a default of the same type, so a bad save cannot break the page.
export function merge(base, data) {
  if (Array.isArray(base)) {
    if (!Array.isArray(data)) return base;
    const shape = base[0] ?? '';
    return data.map((v, i) => merge(base[i] ?? shape, v));
  }
  if (base && typeof base === 'object') {
    const src = data && typeof data === 'object' ? data : {};
    return Object.fromEntries(Object.keys(base).map((k) => [k, merge(base[k], src[k])]));
  }
  return typeof data === typeof base ? data : base;
}

// The last text seen is kept, so a slow database never holds the page back.
const CACHE = 'content';
function cached() {
  try {
    return merge(defaults, JSON.parse(localStorage.getItem(CACHE)));
  } catch {
    return defaults;
  }
}

// Plain REST call: the public page does not need the Supabase library.
export async function loadContent() {
  if (!URL_ || !KEY) return defaults;
  // `npm run dev` shows content.json, so edits to it are visible. ?saved shows the Admin text.
  if (import.meta.env.DEV && !new URLSearchParams(location.search).has('saved')) return defaults;
  const late = new Promise((resolve) => { setTimeout(resolve, 1200); }).then(cached);
  return Promise.race([fetchContent(), late]);
}

async function fetchContent() {
  try {
    const res = await fetch(`${URL_}/rest/v1/site_content?id=eq.main&select=content`, {
      headers: { apikey: KEY },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return cached();
    const [row] = await res.json();
    if (!row) return defaults;
    try { localStorage.setItem(CACHE, JSON.stringify(row.content)); } catch { /* storage is off or full */ }
    return merge(defaults, row.content);
  } catch {
    return cached();
  }
}
