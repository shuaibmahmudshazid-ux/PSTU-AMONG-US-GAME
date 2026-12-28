import { cleanCode, cleanName, COLORS, MAX_PLAYERS, MIN_PLAYERS } from '../../shared/game.ts';
import { CHOICES } from '../../shared/rules.ts';
import { ZONES } from '../../shared/zones.ts';
import { lang, num, onLang, say, tr } from './lang.ts';
import { Login } from './login.ts';
import type { Net } from './net.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const css = (c: number) => `#${COLORS[c].toString(16).padStart(6, '0')}`;

/** Start screen, waiting room and the small bar during a game. */
export class Lobby {
  solo = false;
  private shown = '';
  private inside = false; // in a room or walking alone: the back button leads to the first page
  private busy = true; // a reloaded page first tries to get back into its game
  private name = $<HTMLInputElement>('name');
  private code = $<HTMLInputElement>('code');
  private cardId = localStorage.getItem('pstu-card') ?? `26${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`; // only for show
  private login = new Login(() => this.signedIn());

  constructor(private net: Net, wardrobe: { look: number }, private onSolo: () => void) {
    localStorage.setItem('pstu-card', this.cardId);
    this.name.value = localStorage.getItem('pstu-name') ?? '';
    this.name.addEventListener('change', () => localStorage.setItem('pstu-name', cleanName(this.name.value)));
    net.token = () => this.login.token();
    net.onLogin = () => void this.login.out();
    $('google-out').addEventListener('click', () => { net.error = ''; void this.login.out(); });
    $('google-button').addEventListener('click', () => { net.error = ''; void this.login.in(); });
    this.code.value = cleanCode(new URLSearchParams(location.search).get('room') ?? '');
    this.code.addEventListener('input', () => { this.code.value = cleanCode(this.code.value); });
    $('create').addEventListener('click', () => this.go((name) => net.create(name, wardrobe.look)));
    $('tour-create').addEventListener('click', () => this.go((name) => net.createTour(name, wardrobe.look)));
    $('tour-copy').addEventListener('click', async () => {
      const link = `${location.origin}${location.pathname}?room=${net.room?.roomId}`;
      let text = tr('কপি হয়েছে', 'Copied');
      try { await navigator.clipboard.writeText(link); } catch { text = link; }
      $('tour-copy').textContent = text;
      setTimeout(() => { $('tour-copy').textContent = tr('লিংক কপি', 'Copy link'); }, 3500);
    });
    if (matchMedia('(pointer: coarse)').matches) { $('tour-chat-body').hidden = true; $('tour-chat-toggle').textContent = '+'; } // small screens start with the chat folded
    $('tour-chat-toggle').addEventListener('click', () => {
      const body = $('tour-chat-body');
      body.hidden = !body.hidden;
      $('tour-chat-toggle').textContent = body.hidden ? '+' : '–';
    });
    $('join-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.code.value.length !== 4) { net.error = tr('৪ অক্ষরের কোড দাও।', 'Enter the 4 letter code.'); this.draw(); this.code.focus(); return; }
      this.go((name) => net.join(this.code.value, name, wardrobe.look));
    });
    $('solo').addEventListener('click', () => { this.solo = true; this.onSolo(); this.draw(); });
    $('leave').addEventListener('click', () => this.home());
    addEventListener('popstate', () => { // the back button of the phone or the browser
      if (!this.inside) return;
      if (!this.home()) history.pushState({ pstu: true }, '');
    });
    $('start').addEventListener('click', () => net.send('start'));
    $('stop').addEventListener('click', () => net.send('stop'));
    $('copy').addEventListener('click', async () => {
      const link = `${location.origin}${location.pathname}?room=${net.room?.roomId}`;
      let text = tr('লিংক কপি হয়েছে', 'Link copied');
      try { await navigator.clipboard.writeText(link); } catch { text = link; } // copying needs https or localhost
      $('copy').textContent = text;
      setTimeout(() => { $('copy').textContent = tr('লিংক কপি করো', 'Copy link'); }, 4000);
    });
    // Settings: the host chooses, everybody sees.
    const pick = $<HTMLSelectElement>('set-zone'), vote = $<HTMLSelectElement>('set-vote'), kill = $<HTMLSelectElement>('set-kill');
    const seconds = (n: number) => new Option(num(tr(`${n} সেকেন্ড`, `${n} seconds`)), String(n));
    const fill = () => {
      pick.replaceChildren(new Option(tr('র‍্যান্ডম', 'Random'), ''), ...ZONES.map((z) => new Option(say(z.name), z.id)));
      vote.replaceChildren(...CHOICES.vote.map(seconds)); kill.replaceChildren(...CHOICES.kill.map(seconds));
    };
    fill(); onLang(() => { net.error = ''; fill(); this.draw(); });
    for (const s of [pick, vote, kill]) s.addEventListener('change', () => {
      net.send('set', { zone: pick.value, vote: Number(vote.value), kill: Number(kill.value) });
      s.blur(); // the keys walk again
    });
    COLORS.forEach((_, c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.style.background = css(c); b.setAttribute('aria-label', num(tr(`রং ${c + 1}`, `Colour ${c + 1}`)));
      b.addEventListener('click', () => net.send('color', c));
      $('colors').append(b);
    });
    this.draw();
    net.rejoin().then(() => { this.busy = false; this.draw(); });
  }

  /** Back to the first page. A press by mistake must not throw anybody out of a running game. */
  private home() {
    if (this.net.inGame && !confirm(tr('খেলা ছেড়ে হোমপেজে যাবে?', 'Leave the game and go to the homepage?'))) return false;
    if (this.solo) { this.solo = false; this.draw(); } else this.net.leave();
    return true;
  }

  /** One history entry while inside, so that "back" has somewhere to go. */
  private remember(inside: boolean) {
    if (inside === this.inside) return;
    this.inside = inside;
    if (inside) { if (!history.state?.pstu) history.pushState({ pstu: true }, ''); }
    else if (history.state?.pstu) history.back();
  }

  private signedIn() {
    if (this.login.signedIn) { this.net.error = ''; if (!this.name.value) this.name.value = cleanName(this.login.name); }
    this.draw();
  }

  private async go(enter: (name: string) => Promise<boolean>) {
    const name = cleanName(this.name.value);
    if (!name) { this.net.error = tr('আগে তোমার নাম লেখো।', 'Write your name first.'); this.draw(); this.name.focus(); return; }
    localStorage.setItem('pstu-name', name);
    this.busy = true; this.draw();
    await enter(name);
    this.busy = false; this.draw();
  }

  /** May the page be loaded again right now, for a newer version? */
  get leisure(): 'free' | 'walking' | 'busy' {
    if (this.net.room || this.busy || this.login.busy) return 'busy';
    if (this.solo) return 'walking';
    const typed = this.code.value !== cleanCode(new URLSearchParams(location.search).get('room') ?? '');
    return typed || document.activeElement instanceof HTMLInputElement ? 'busy' : 'free';
  }

  /** True while the player may walk around (paused while typing in tour text chat). */
  get walking() {
    if (document.activeElement === $('tour-chat-text')) return false;
    return this.solo || (!!this.net.room && !this.net.lost && !this.net.still);
  }

  draw() {
    const { net } = this, s = net.state, inRoom = !!net.room && !!s?.players, phase = inRoom ? s!.phase : '';
    const now = JSON.stringify([lang, phase, this.login.ready, this.login.known, this.login.busy, this.login.problem, this.login.name, this.solo, this.busy, net.waking, net.lost, net.error, net.id, s?.host, s?.countdown, s?.zone, s?.pick, s?.voteTime, s?.killTime,
      [...net.players.values()].map((p) => [p.name, p.color, p.online])]);
    if (now === this.shown) return; // positions change 20 times a second, this screen does not
    this.shown = now;
    this.remember(inRoom || this.solo);
    $('home').hidden = inRoom || this.solo;
    $('room').hidden = phase !== 'lobby';
    $('hud').hidden = !(this.solo || phase === 'playing' || phase === 'tour');
    $('tour-bar').hidden = phase !== 'tour';
    $('tour-chat').hidden = phase !== 'tour';
    if (phase === 'tour' && net.room) {
      const online = [...net.players.values()].filter((p) => p.online).length;
      $('tour-info').textContent = `${tr('একসাথে ঘুরছ', 'Exploring together')} · ${tr('কোড', 'Code')}: ${net.room.roomId} · ${num(tr(`${online} জন`, `${online} online`))}`;
    }
    $('count').hidden = phase !== 'countdown';
    $('lost').hidden = !net.lost;
    $('error').textContent = net.error;
    $('error').hidden = !net.error;
    for (const id of ['create', 'join', 'tour-create']) $<HTMLButtonElement>(id).disabled = this.busy;
    $('create').textContent = this.busy && net.waking ? tr('সার্ভার জাগছে, ১ মিনিট লাগতে পারে…', 'Waking the server, up to a minute…') : this.busy ? tr('অপেক্ষা করো…', 'Please wait…') : tr('নতুন গেম রুম', 'Create game room');
    $('create').hidden = $('join-form').hidden = $('tour-create').hidden = !this.login.ready;
    $('sec-game').hidden = !this.login.ready;
    $('login').hidden = this.login.ready;
    $('google-in').hidden = !this.login.signedIn;
    $('card-stamp').textContent = this.login.signedIn ? 'VERIFIED' : 'GUEST'; $('card-stamp').classList.toggle('good', this.login.signedIn);
    $('card-id').textContent = this.cardId;
    $('google-name').textContent = tr('Google এ লগইন করা আছে', 'Signed in with Google') + (this.login.name ? ` · ${this.login.name}` : '');
    const google = $<HTMLButtonElement>('google-button'), { problem } = this.login;
    google.hidden = this.login.inApp || problem === 'load';
    google.disabled = !this.login.known || this.login.busy;
    $('google-label').textContent = !this.login.known || this.login.busy ? tr('অপেক্ষা করো…', 'Please wait…') : tr('Google দিয়ে লগইন করো', 'Sign in with Google');
    $('google-text').textContent = this.login.inApp ? tr('Google এখানে লগইন করতে দেয় না। লিংকটা Chrome বা Safari তে খোলো।', 'Google does not allow sign-in here. Open this link in Chrome or Safari.')
      : problem === 'load' ? tr('লগইন লোড হয়নি। ইন্টারনেট দেখে পেজ আবার খোলো।', 'The login did not load. Check the internet and reload the page.')
      : problem === 'popup' ? tr('ব্রাউজার লগইনের জানালা আটকে দিয়েছে। পপ-আপ চালু করে আবার চাপো।', 'The browser blocked the login window. Allow pop-ups and press again.')
      : problem === 'domain' ? tr('এই ঠিকানা থেকে লগইন এখনো চালু হয়নি।', 'Sign-in is not enabled for this address yet.')
      : problem ? tr('লগইন হয়নি। আবার চেষ্টা করো।', 'The login did not work. Try again.')
      : tr('অনলাইনে খেলতে লগইন করো।', 'Sign in to play online.');
    $('sound-solo').hidden = $('options-solo').hidden = !(this.solo || phase === 'tour');
    if (inRoom && phase !== 'tour') $('sound-panel').hidden = $('options-panel').hidden = true;
    $('leave').hidden = !this.solo && !inRoom;
    const back = this.solo ? tr('হোমপেজ', 'Homepage') : tr('রুম ছাড়ো', 'Leave room');
    $('leave-text').textContent = back;
    $('leave').title = $('leave').ariaLabel = back;
    document.body.classList.toggle('inside', inRoom || this.solo);
    document.body.classList.toggle('in-lobby', phase === 'lobby');
    document.body.classList.toggle('in-game', phase === 'playing');
    if (this.solo) { $('hud-text').textContent = tr('একা ঘুরছ', 'Exploring alone'); $('stop').hidden = true; }
    if (!inRoom) return;

    const all = [...s!.players.entries()], online = all.filter(([, p]) => p.online).length, missing = MIN_PLAYERS - online;
    $('count-number').textContent = num(s!.countdown);
    $('count-zone').textContent = say(net.zone?.name);
    $('hud-text').textContent = phase === 'tour'
      ? `${tr('সম্পূর্ণ ক্যাম্পাস', 'Full Campus')} · ${num(online)} ${tr('জন', 'online')}`
      : `${say(net.zone?.name)} · ${num(online)} ${tr('জন', 'players')}`;
    $('stop').hidden = !net.isHost || phase === 'tour';
    if (phase !== 'lobby') return;
    $('room-code').textContent = net.room!.roomId;
    $('room-count').textContent = num(tr(`${online} জন আছে · কমপক্ষে ${MIN_PLAYERS}, সর্বোচ্চ ${MAX_PLAYERS}`, `${online} here · at least ${MIN_PLAYERS}, at most ${MAX_PLAYERS}`));
    $('room-bar').style.width = `${Math.min(1, online / MIN_PLAYERS) * 100}%`;
    $('room-list').replaceChildren(...all.map(([id, p]) => {
      const li = document.createElement('li'), dot = document.createElement('i'), text = document.createElement('span');
      dot.style.background = css(p.color);
      text.textContent = p.name + (id === net.id ? tr(' (তুমি)', ' (you)') : '') + (id === s!.host ? tr(' · হোস্ট', ' · host') : '') + (p.online ? '' : tr(' · অফলাইন', ' · offline'));
      li.classList.toggle('offline', !p.online);
      li.append(dot, text);
      return li;
    }));
    for (const [id, value] of [['set-zone', s!.pick], ['set-vote', s!.voteTime], ['set-kill', s!.killTime]] as const) {
      const e = $<HTMLSelectElement>(id);
      e.value = String(value); e.disabled = !net.isHost;
    }
    $('set-title').textContent = net.isHost ? tr('খেলার সেটিংস', 'Game settings') : tr('খেলার সেটিংস (হোস্ট বাছবে)', 'Game settings (the host chooses)');
    const used = new Set(all.map(([, p]) => p.color)), mine = s!.players.get(net.id)?.color;
    [...$('colors').children].forEach((b, c) => {
      (b as HTMLButtonElement).disabled = used.has(c) && c !== mine;
      b.classList.toggle('mine', c === mine);
    });
    const start = $<HTMLButtonElement>('start');
    start.disabled = missing > 0 || !net.isHost;
    start.textContent = missing > 0 ? num(tr(`আরও ${missing} জন লাগবে`, `${missing} more needed`)) : net.isHost ? tr('খেলা শুরু করো', 'Start the game') : tr('হোস্ট শুরু করবে', 'Waiting for the host');
  }
}
