import { COLORS, type Text } from '../../shared/game.ts';
import { lang, num, say, tr } from './lang.ts';
import type { Net } from './net.ts';
import type { Others } from './others.ts';
import type { MicStatus, Voice, VoiceMode } from './voice.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const css = (c = 14) => `#${COLORS[c].toString(16).padStart(6, '0')}`;
const MIC: Record<MicStatus, Text> = {
  off: ['মাইক বন্ধ।', 'The mic is off.'], asking: ['ব্রাউজারের প্রশ্নে "Allow" চাপো।', 'Press "Allow" in the browser.'], ready: ['মাইক ঠিক আছে।', 'The mic works.'],
  denied: ['মাইকের অনুমতি নেই। ব্রাউজারের অ্যাড্রেস বার থেকে মাইক Allow করে আবার মাইক বাটন চাপো।', 'The mic is not allowed. Allow it in the address bar, then press the mic button again.'],
  missing: ['কোনো মাইক পাওয়া যায়নি। মাইক লাগিয়ে আবার বাটন চাপো।', 'No mic was found. Plug one in and press the button again.'], busy: ['অন্য অ্যাপ মাইক ব্যবহার করছে। সেটা বন্ধ করে আবার বাটন চাপো।', 'Another app is using the mic. Close it and press the button again.'],
  insecure: ['মাইকের জন্য https লাগে। এই লিংকে শুধু শোনা যাবে।', 'The mic needs https. With this link you can only listen.'], unsupported: ['এই ব্রাউজারে ভয়েস চ্যাট চলে না।', 'Voice chat does not work in this browser.'],
};

/** Voice buttons, the settings window, and the signs that show who is talking. */
export class VoiceUi {
  private shown = '';
  private held = false;
  private next = 0;
  private closed = $('voice').parentElement!;

  constructor(private voice: Voice, private net: Net, private others: Others) {
    const mic = $('voice-mic');
    // In push-to-talk mode the button (and V) talks while held; in open mode it switches.
    mic.addEventListener('pointerdown', (e) => {
      if (voice.settings.mode !== 'push' || !this.ready()) return;
      mic.setPointerCapture(e.pointerId); this.held = true; voice.press(true);
    });
    for (const e of ['pointerup', 'pointercancel', 'lostpointercapture']) mic.addEventListener(e, () => { if (this.held) voice.press(false); });
    mic.addEventListener('contextmenu', (e) => e.preventDefault());
    mic.addEventListener('click', () => {
      if (this.held) { this.held = false; return; }
      if (voice.settings.mode === 'push' && this.ready()) return; // key press on the button: V is for talking
      voice.toggleMic();
    });
    $('voice-deaf').addEventListener('click', () => voice.toggleDeaf());
    $('voice-more').addEventListener('click', () => { $('voice-panel').hidden = !$('voice-panel').hidden; this.shown = ''; });
    $('voice-close').addEventListener('click', () => { $('voice-panel').hidden = true; });
    $('voice-on').addEventListener('click', () => voice.toggleMic());
    for (const m of ['open', 'push'] as VoiceMode[]) $(`voice-${m}`).addEventListener('click', () => voice.setMode(m));
    $<HTMLInputElement>('voice-volume').addEventListener('input', (e) => voice.setVolume(Number((e.target as HTMLInputElement).value) / 100));
    $<HTMLInputElement>('voice-clean').addEventListener('change', (e) => voice.setClean((e.target as HTMLInputElement).checked));
    $<HTMLSelectElement>('voice-device').addEventListener('change', (e) => voice.setDevice((e.target as HTMLSelectElement).value));
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement && e.target.type !== 'range';
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape') $('voice-panel').hidden = true;
      if (e.code !== 'KeyV' || e.repeat || typing(e) || !voice.active) return;
      if (voice.settings.mode === 'push' && this.ready()) voice.press(true); else voice.toggleMic();
    });
    addEventListener('keyup', (e) => { if (e.code === 'KeyV') voice.press(false); });
  }

  private ready() { return this.voice.settings.mic && this.voice.mic === 'ready'; }

  /** Every frame, but it only looks ten times a second. */
  update() {
    const now = performance.now();
    if (now < this.next) return;
    this.next = now + 100;
    const { voice, net } = this, bar = $('voice');
    bar.hidden = !net.room;
    if (!net.room) { $('voice-panel').hidden = true; $('talkers').hidden = true; return; }
    // During a meeting the window covers the screen, so the buttons move into it.
    const home = $('meeting').hidden ? this.closed : $('meeting-head');
    if (bar.parentElement !== home) home.append(bar);

    const talking = voice.talking(), all = [...net.players.entries()], list = all.filter(([id]) => id !== net.id);
    this.others.talking(talking);
    for (const b of $('voters').children) b.classList.toggle('talking', talking.has((b as HTMLElement).dataset.id ?? ''));
    $('voice-level').style.width = `${Math.min(100, voice.live ? voice.ownLevel * 600 : 0)}%`;

    const linked = [...voice.links.values()].filter((l) => l.connected).length, total = voice.links.size;
    const line = !voice.supported ? 'bad' : net.lost || (total && linked < total) || voice.blocked ? 'wait' : 'good';
    const { settings } = voice, trouble = ['denied', 'missing', 'busy', 'insecure', 'unsupported'].includes(voice.mic);
    const state = JSON.stringify([lang, voice.mic, settings, voice.deaf, voice.live, voice.blocked, line, linked, total, [...talking], [...voice.muted], voice.devices.map((d) => d.deviceId + d.label),
      list.map(([id, p]) => [id, p.name, p.color, p.alive, voice.links.get(id)?.connected]), $('voice-panel').hidden, $('meeting').hidden]);
    if (state === this.shown) return;
    this.shown = state;

    const mic = $('voice-mic'), push = settings.mode === 'push' && this.ready();
    mic.className = trouble && settings.mic ? 'bad' : voice.live ? (talking.has(net.id) ? 'live talking' : 'live') : push ? 'push' : 'off';
    $('voice-mic-text').textContent = voice.mic === 'asking' ? tr('Allow করো', 'Allow it') : trouble && settings.mic ? tr('মাইকে সমস্যা', 'Mic problem') : voice.live ? (push ? tr('বলো…', 'Talk…') : tr('মাইক চালু', 'Mic on')) : push ? tr('চেপে বলো', 'Hold to talk') : tr('মাইক বন্ধ', 'Mic off');
    mic.setAttribute('aria-pressed', String(voice.live)); mic.title = `${say(MIC[voice.mic])} (V)`;
    $('voice-deaf').className = voice.deaf ? 'bad' : ''; $('voice-deaf').setAttribute('aria-pressed', String(voice.deaf));
    $('voice-deaf').title = $('voice-deaf').ariaLabel = voice.deaf ? tr('সবার আওয়াজ চালু করো', 'Hear everyone again') : tr('সবার আওয়াজ বন্ধ করো', 'Mute everyone');
    $('voice-line').className = line;
    const told = voice.blocked ? tr('আওয়াজ চালু করতে স্ক্রিনে একবার চাপো।', 'Tap the screen once to turn on the sound.') : trouble && settings.mic ? say(MIC[voice.mic]) : '';
    $('voice-note').textContent = told; $('voice-note').hidden = !told || !$('voice-panel').hidden;

    const names = list.filter(([id]) => talking.has(id)).map(([, p]) => p);
    $('talkers').hidden = !names.length || !$('meeting').hidden;
    $('talkers').replaceChildren(...names.slice(0, 4).map((p) => {
      const s = document.createElement('span'), dot = document.createElement('i');
      dot.style.background = css(p.color); s.append(dot, p.name);
      return s;
    }));
    if ($('voice-panel').hidden) return;

    $('voice-status').textContent = `${net.lost ? tr('সংযোগ নেই, আবার চেষ্টা হচ্ছে। ', 'No connection, trying again. ') : total ? num(tr(`${linked} / ${total} জনের সাথে যুক্ত। `, `Connected to ${linked} of ${total}. `)) : tr('ভয়েসে আর কেউ নেই। ', 'Nobody else is on voice. ')}${say(MIC[voice.mic])}`;
    $('voice-on').textContent = settings.mic && (voice.mic === 'ready' || voice.mic === 'asking') ? tr('মাইক বন্ধ করো', 'Turn the mic off') : tr('মাইক চালু করো', 'Turn the mic on');
    $<HTMLButtonElement>('voice-on').disabled = !voice.supported;
    for (const m of ['open', 'push'] as VoiceMode[]) { $(`voice-${m}`).classList.toggle('picked', settings.mode === m); $(`voice-${m}`).setAttribute('aria-pressed', String(settings.mode === m)); }
    $<HTMLInputElement>('voice-volume').value = String(Math.round(settings.volume * 100));
    $<HTMLInputElement>('voice-clean').checked = settings.clean;
    const select = $<HTMLSelectElement>('voice-device');
    if (document.activeElement !== select) {
      const known = voice.devices.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications');
      select.replaceChildren(new Option(tr('সাধারণ মাইক', 'Default mic'), ''), ...known.map((d, i) => new Option(d.label || num(tr(`মাইক ${i + 1}`, `Mic ${i + 1}`)), d.deviceId)));
      select.value = known.some((d) => d.deviceId === settings.device) ? settings.device : '';
    }
    $('voice-list').replaceChildren(...list.map(([id, p]) => {
      const li = document.createElement('li'), dot = document.createElement('i'), name = document.createElement('span'), b = document.createElement('button');
      const link = voice.links.get(id), off = voice.muted.has(id);
      dot.style.background = css(p.color); name.textContent = p.name;
      const small = document.createElement('small');
      small.textContent = !link ? tr('ভয়েস নেই', 'no voice') : !link.connected ? tr('যুক্ত হচ্ছে…', 'connecting…') : talking.has(id) ? tr('কথা বলছে', 'talking') : '';
      li.classList.toggle('talking', talking.has(id));
      b.type = 'button'; b.className = off ? 'bad' : 'quiet'; b.textContent = off ? tr('আনমিউট', 'Unmute') : tr('মিউট', 'Mute'); b.disabled = !link;
      b.setAttribute('aria-label', `${p.name}: ${b.textContent}`);
      b.addEventListener('click', () => voice.toggleMute(id));
      li.append(dot, name, small, b);
      return li;
    }));
  }
}
