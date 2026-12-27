import * as THREE from 'three';
import type { CollisionWorld } from '../../shared/collision.ts';
import { COLORS } from '../../shared/game.ts';
import { CALL_RANGE, canReach, type Chat, KILL_RANGE, REPORT_RANGE, SKIP } from '../../shared/rules.ts';
import { lang, num, say, tr } from './lang.ts';
import type { Net } from './net.ts';
import { PlayerModel } from './player.ts';
import { sound } from './sound.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const css = (c = 14) => `#${COLORS[c].toString(16).padStart(6, '0')}`;
const el = (tag: string, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });

/** The impostor game on screen: role, kill and report buttons, bodies, meetings and the end. */
export class Match {
  private bodies = new Map<string, { model: PlayerModel; age: number }>();
  private target = '';
  private struck = '';     // whom we tried to kill last
  private found = '';
  private choice = '';     // picked in the vote, not sent yet
  private shown = '';
  private phase = '';
  private roleSeen = false;
  private roleTimer = 0;

  constructor(private net: Net, private scene: THREE.Scene, private world: CollisionWorld, private onMeeting: () => void) {
    $('kill').addEventListener('click', () => this.kill());
    $('report').addEventListener('click', () => this.report());
    $('call').addEventListener('click', () => this.call());
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.repeat) return;
      if (e.code === 'KeyQ') this.kill();
      if (e.code === 'KeyR') this.report();
      if (e.code === 'KeyF') this.call();
    });
    $('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $<HTMLInputElement>('chat-text'), text = input.value.trim();
      if (text) net.send('chat', text);
      input.value = '';
    });
    $('tour-chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $<HTMLInputElement>('tour-chat-text'), text = input.value.trim();
      if (text) net.send('chat', text);
      input.value = '';
      input.blur();
    });
    $('confirm').addEventListener('click', () => { if (this.choice) net.send('vote', this.choice); });
    $('skip').addEventListener('click', () => { this.choice = SKIP; this.draw(); });
    $('again').addEventListener('click', () => net.send('stop'));
    net.onChat = (c) => { this.say(c); sound.play('chat'); };
    net.onKilled = (by) => { sound.play('killed'); this.reveal(tr('তোমাকে মেরে ফেলেছে', 'You were killed'), tr(`খুনি: ${this.name(by)}। এখন তুমি ভূত: ঘুরতে পারবে, কিন্তু যারা বেঁচে আছে তারা তোমাকে দেখবে না।${this.net.role?.impostor ? '' : ' তোমার বাকি টাস্কগুলো শেষ করো, তাতে তোমার দল জিতবে।'}`, `Killer: ${this.name(by)}. You are a ghost now: you can walk around, but the living cannot see you.${this.net.role?.impostor ? '' : ' Finish your tasks to help your side win.'}`), 'bad'); };
  }

  private kill() { if (this.target && this.net.killIn <= 0) this.net.send('kill', this.struck = this.target); }
  private report() { if (this.found) this.net.send('report', this.found); }
  private get atTable() { const t = this.net.zone?.table; return t ? Math.hypot(this.net.me.x - t[0], this.net.me.z - t[1]) : Infinity; }
  private call() { if (this.phase === 'playing' && this.net.alive && this.net.role?.calls && this.net.callIn <= 0 && this.atTable <= CALL_RANGE) this.net.send('call'); }
  private name(id: string) { return this.net.players.get(id)?.name ?? tr('চলে যাওয়া খেলোয়াড়', 'A player who left'); }

  private say({ from, text, ghost }: Chat) {
    for (const logId of ['chat-log', 'tour-chat-log']) {
      const log = $(logId);
      if (!log) continue;
      const p = el('p', '', ghost ? 'ghost' : '');
      p.append(el('b', `${from}${ghost ? tr(' (ভূত)', ' (ghost)') : ''}: `), text);
      log.append(p);
      while (log.childElementCount > 80) log.firstElementChild!.remove();
      log.scrollTop = log.scrollHeight;
    }
  }

  private reveal(title: string, text: string, kind: 'good' | 'bad') {
    $('reveal').className = kind; $('reveal-title').textContent = title; $('reveal-text').textContent = text;
    $('reveal').hidden = false;
    clearTimeout(this.roleTimer);
    this.roleTimer = window.setTimeout(() => { $('reveal').hidden = true; }, 5000);
  }

  /** After every state from the server. */
  receive() {
    const { net } = this, s = net.state, phase = net.room && s?.players ? s.phase : '';
    if (phase !== this.phase) {
      const meeting = phase === 'talk' && this.phase !== 'talk';
      if (phase !== 'playing') $('reveal').hidden = true;
      if (meeting) { this.choice = ''; $('chat-log').replaceChildren(); this.onMeeting(); }
      if (phase === 'ended') this.onMeeting();
      if (!['playing', 'talk', 'vote', 'result', 'ended'].includes(phase)) this.roleSeen = false;
      this.phase = phase;
    }
    if (phase === 'playing' && net.role && !this.roleSeen) {
      this.roleSeen = true;
      if (net.role.impostor) {
        const mates = net.role.mates.map((id) => this.name(id)).join(', ');
        this.reveal(tr('তুমি ইমপোস্টর', 'You are the Impostor'), tr(`জোন: ${say(net.zone?.name)}। ${mates ? `তোমার সাথী: ${mates}। ` : ''}কেউ না দেখলে কাছে গিয়ে খুন করো।`, `Zone: ${say(net.zone?.name)}. ${mates ? `Your partner: ${mates}. ` : ''}Get close and kill when nobody is looking.`), 'bad');
      } else this.reveal(tr('তুমি শিক্ষার্থী', 'You are a Crewmate'), tr(`জোন: ${say(net.zone?.name)}। তোমার টাস্কগুলো শেষ করো, আর ইমপোস্টরকে খুঁজে বের করো। লাশ দেখলে রিপোর্ট করো।`, `Zone: ${say(net.zone?.name)}. Finish your tasks and find the impostor. Report any body you see.`), 'good');
    }
    // Bodies on the ground.
    const corpses = phase ? s!.corpses : undefined;
    corpses?.forEach((c, id) => {
      if (this.bodies.has(id)) return;
      if (id === this.struck) { this.struck = ''; sound.play('kill'); }
      const model = new PlayerModel(COLORS[c.color], c.look);
      model.root.position.set(c.x, c.y, c.z); model.root.rotation.y = c.heading;
      this.scene.add(model.root);
      this.bodies.set(id, { model, age: 0 });
    });
    for (const [id, b] of this.bodies) if (!corpses?.has(id)) { this.scene.remove(b.model.root); b.model.dispose(); this.bodies.delete(id); }
    this.draw();
  }

  /** Every frame: who is in reach right now. */
  update(dt: number) {
    const { net, world } = this, playing = this.phase === 'playing' && net.alive, impostor = playing && !!net.role?.impostor;
    for (const b of this.bodies.values()) b.model.lie(b.age = Math.min(1, b.age + dt * 2.5));
    this.target = this.found = '';
    if (playing) {
      const near = <T extends { x: number; y: number; z: number }>(list: Iterable<[string, T]>, range: number) => {
        let best = range, id = '';
        for (const [i, p] of list) {
          const d = Math.hypot(p.x - net.me.x, p.z - net.me.z);
          if (d <= best && canReach(world, net.me, p, range)) { best = d; id = i; }
        }
        return id;
      };
      this.found = near(net.state!.corpses.entries(), REPORT_RANGE);
      if (impostor) this.target = near([...net.players].filter(([id, p]) => id !== net.id && p.alive && !net.role!.mates.includes(id)), KILL_RANGE);
    }
    const kill = $<HTMLButtonElement>('kill'), wait = Math.ceil(net.killIn);
    kill.hidden = !impostor; kill.disabled = wait > 0 || !this.target;
    const label = wait > 0 ? num(wait) : tr('খুন', 'Kill');
    if (kill.firstElementChild!.textContent !== label) kill.firstElementChild!.textContent = label;
    // The meeting button only shows near the table.
    const calls = net.role?.calls ?? 0, callIn = Math.ceil(net.callIn), call = $<HTMLButtonElement>('call');
    call.hidden = !playing || this.atTable > 8; call.disabled = !calls || callIn > 0 || this.atTable > CALL_RANGE;
    const callText = !calls ? tr('মিটিং শেষ', 'No calls left') : callIn > 0 ? num(tr(`মিটিং ${callIn}`, `Meeting ${callIn}`)) : tr('মিটিং', 'Meeting');
    if (call.firstElementChild!.textContent !== callText) call.firstElementChild!.textContent = callText;
    $('report').hidden = !playing; $<HTMLButtonElement>('report').disabled = !this.found;
  }

  private draw() {
    const { net, phase } = this, s = net.state, all = phase ? [...net.players.entries()] : [];
    const now = JSON.stringify([lang, phase, net.id, net.role, net.isHost, this.choice, s?.countdown, s?.caller, s?.found, s?.winner, all.map(([id, p]) => [id, p.name, p.color, p.alive, p.voted, p.online])]);
    if (now === this.shown) return;
    this.shown = now;
    const meeting = phase === 'talk' || phase === 'vote' || phase === 'result', ended = phase === 'ended', alive = net.alive;
    $('role').hidden = phase !== 'playing' || !net.role;
    $('role').textContent = !alive ? tr('তুমি ভূত', 'Ghost') : net.role?.impostor ? tr('ইমপোস্টর', 'Impostor') : tr('শিক্ষার্থী', 'Crewmate');
    $('role').className = net.role?.impostor ? 'bad' : 'good';
    $('meeting').hidden = !meeting && !ended;
    if (!meeting && !ended) return;

    const me = net.players.get(net.id), votes = [...(s!.votes?.entries() ?? [])];
    $('meeting-title').textContent = ended ? (s!.winner === 'crew' ? tr('শিক্ষার্থীরা জিতেছে', 'Crewmates win') : tr('ইমপোস্টর জিতেছে', 'Impostors win'))
      : phase === 'result' ? (s!.out ? tr(`${this.name(s!.out)} বাদ পড়েছে`, `${this.name(s!.out)} was voted out`) : tr('কেউ বাদ পড়েনি', 'Nobody was voted out')) : !s!.found ? tr('ইমার্জেন্সি মিটিং', 'Emergency meeting') : tr(`${this.name(s!.found)} এর লাশ পাওয়া গেছে`, `${this.name(s!.found)} was found dead`);
    $('meeting-text').textContent = ended ? `${s!.tasksTotal && s!.tasksDone === s!.tasksTotal ? tr('সব টাস্ক শেষ হয়েছে। ', 'All tasks are done. ') : ''}${tr('ইমপোস্টর ছিল', 'Impostor')}: ${[...s!.impostors].map((id) => this.name(id)).join(', ')}`
      : phase === 'result' ? (s!.out ? (s!.outImpostor ? tr('সে ইমপোস্টর ছিল।', 'They were an impostor.') : tr('সে ইমপোস্টর ছিল না।', 'They were not an impostor.')) : tr('ভোট সমান, নয়তো বেশির ভাগ স্কিপ।', 'A tie, or most people skipped.'))
        : `${s!.found ? tr('রিপোর্ট করেছে', 'Reported by') : tr('বাটন চেপেছে', 'Called by')}: ${this.name(s!.caller)}${tr('।', '.')} ${phase === 'talk' ? tr(`আগে কথা বলো, ${num(s!.countdown)} সেকেন্ড পর ভোট।`, `Talk first, voting starts in ${s!.countdown} seconds.`) : tr(`ভোট দাও: ${num(s!.countdown)} সেকেন্ড বাকি।`, `Vote now: ${s!.countdown} seconds left.`)}`;
    const canVote = phase === 'vote' && alive && !me?.voted;
    $('voters').replaceChildren(...all.map(([id, p]) => {
      const b = el('button', '', p.alive ? '' : 'dead') as HTMLButtonElement, dot = el('i');
      dot.style.background = css(p.color);
      const mate = net.role?.impostor && (id === net.id || net.role.mates.includes(id));
      b.append(dot, el('span', p.name + (id === net.id ? tr(' (তুমি)', ' (you)') : ''), mate || (ended && [...s!.impostors].includes(id)) ? 'mate' : ''));
      const got = votes.filter(([, v]) => v === id), count = num(tr(`${got.length} ভোট`, `${got.length} vote${got.length === 1 ? '' : 's'}`));
      if (phase === 'result') for (const [voter] of got) { const d = el('i', '', 'mini'); d.style.background = css(net.players.get(voter)?.color); d.title = this.name(voter); b.append(d); }
      b.append(el('small', phase === 'result' && got.length ? count : !p.alive ? tr('মৃত', 'dead') : !p.online ? tr('অফলাইন', 'offline') : phase === 'vote' && p.voted ? tr('ভোট দিয়েছে', 'voted') : phase === 'result' ? count : ''));
      b.dataset.id = id; // voice chat marks who talks
      b.type = 'button'; b.disabled = !canVote || !p.alive;
      b.classList.toggle('picked', this.choice === id && phase === 'vote');
      b.addEventListener('click', () => { this.choice = id; this.draw(); });
      return b;
    }));
    $('vote-bar').hidden = phase !== 'vote' || !alive;
    $<HTMLButtonElement>('skip').disabled = !canVote;
    $('skip').classList.toggle('picked', this.choice === SKIP);
    $<HTMLButtonElement>('confirm').disabled = !canVote || !this.choice;
    $('confirm').textContent = me?.voted ? tr('ভোট দেওয়া হয়েছে', 'You have voted') : this.choice === SKIP ? tr('স্কিপ নিশ্চিত করো', 'Confirm skip') : this.choice ? tr(`${this.name(this.choice)} কে ভোট দাও`, `Vote for ${this.name(this.choice)}`) : tr('একজনকে বাছো', 'Choose someone');
    $('chat').hidden = phase === 'result';
    $<HTMLInputElement>('chat-text').placeholder = alive || ended ? tr('লেখো…', 'Write…') : tr('শুধু ভূতেরা দেখবে…', 'Only ghosts will see this…');
    $('again').hidden = !ended || !net.isHost;
    $('wait-host').hidden = !ended || net.isHost;
  }
}
