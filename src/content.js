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

// Plain REST call: the public page does not need the Supabase library.
export async function loadContent() {
  if (!URL_ || !KEY) return defaults;
  try {
    const res = await fetch(`${URL_}/rest/v1/site_content?id=eq.main&select=content`, {
      headers: { apikey: KEY },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return defaults;
    const [row] = await res.json();
    return row ? merge(defaults, row.content) : defaults;
  } catch {
    return defaults;
  }
}
