import { lang, onLang, tr } from './lang.ts';

// Phones keep a tab open for days and wake it up without loading anything again. So an open page asks by itself whether a
// newer version is online, and loads it as soon as that disturbs nobody.
declare const __BUILD__: { id: string; at: number }; // from vite.config.ts; the same is in /version.json
const EVERY = 3 * 60_000, TRIED = 'pstu-update';
const $ = (id: string) => document.getElementById(id)!;

/** Set by the lobby: 'free' = reload at once, 'walking' = offer a button, 'busy' = say nothing (in a room). */
let state: () => 'free' | 'walking' | 'busy' = () => 'free';
export const updatesWhen = (f: typeof state) => { state = f; };

let newest = __BUILD__.id, asked = -Infinity;

async function ask() {
  if (performance.now() - asked < 10_000) return;
  asked = performance.now();
  try {
    const r = await fetch(`/version.json?${Date.now()}`, { cache: 'no-store' });
    if (r.ok) newest = String((await r.json()).id);
  } catch { /* offline; the next time will do */ }
  act();
}

function act() {
  const old = newest !== __BUILD__.id, now = state();
  // Reloading twice for the same version would not help: then only the button is left.
  if (old && now === 'free' && sessionStorage.getItem(TRIED) !== newest) { sessionStorage.setItem(TRIED, newest); location.reload(); return; }
  $('update').hidden = !old || now === 'busy';
}

const label = () => {
  const at = new Date(__BUILD__.at).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  $('build').textContent = `${tr('ভার্সন', 'Version')}: ${at} · ${__BUILD__.id}`;
};
label(); onLang(label);

$('update').addEventListener('click', () => location.reload());
if (!import.meta.env.DEV) {
  void ask();
  setInterval(() => void ask(), EVERY);
  setInterval(() => { if (newest !== __BUILD__.id) act(); }, 1500); // the player may have come back to the first page
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void ask(); });
  for (const e of ['pageshow', 'online', 'focus']) addEventListener(e, () => void ask());
}
