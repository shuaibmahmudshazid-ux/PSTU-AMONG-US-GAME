import type { Text } from '../../shared/game.ts';
import { PLACES } from './places.ts';

// The game speaks Bangla; English is a choice. Texts in the page itself carry their English in data-en.
export type Lang = 'bn' | 'en';
const KEY = 'pstu-lang', heard: (() => void)[] = [];
export let lang: Lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'bn';

export const tr = (bn: string, en: string) => (lang === 'bn' ? bn : en);
export const say = (t: Text | undefined) => (t ? tr(t[0], t[1]) : '');
/** A number in the digits of the language. */
export const num = (n: number | string) => (lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]) : String(n));
/** Name of a place on the map; the map data knows most of them only in English. */
export const placeName = (name: string) => say(PLACES[name] ?? [name, name]);
export const onLang = (f: () => void) => { heard.push(f); };

const ATTRIBUTES = ['title', 'placeholder', 'aria-label'];
function page() {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>('[data-en]').forEach((e) => { e.dataset.bn ??= e.textContent!; e.textContent = e.dataset[lang]!; });
  for (const a of ATTRIBUTES) document.querySelectorAll<HTMLElement>(`[data-en-${a}]`).forEach((e) => {
    if (!e.hasAttribute(`data-bn-${a}`)) e.setAttribute(`data-bn-${a}`, e.getAttribute(a) ?? '');
    e.setAttribute(a, e.getAttribute(`data-${lang}-${a}`)!);
  });
  document.querySelectorAll<HTMLElement>('[data-lang]').forEach((e) => { const on = e.dataset.lang === lang; e.classList.toggle('picked', on); e.setAttribute('aria-pressed', String(on)); });
}
export function setLang(l: Lang) {
  if (l === lang) return;
  lang = l; localStorage.setItem(KEY, l);
  page(); heard.forEach((f) => f());
}
document.querySelectorAll<HTMLElement>('.lang').forEach((box) => {
  for (const [l, text] of [['bn', 'বাংলা'], ['en', 'English']] as const) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, lang: l });
    b.dataset.lang = l; b.addEventListener('click', () => setLang(l)); box.append(b);
  }
});
page();
