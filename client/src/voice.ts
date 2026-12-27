import type { CollisionWorld } from '../../shared/collision.ts';
import { type Letter, loudness, type Signal, VOICE, type VoicePeer, type VoiceState } from '../../shared/voice.ts';
import { CleanVoice } from './clean-voice.ts';
import type { Net } from './net.ts';

const TALKING = 0.012;                 // level that counts as speech
const SAVED = 'pstu-voice';
const MESSAGE = 12000;                 // characters in one message to the server

/** ready = the microphone works; the others say why not. */
export type MicStatus = 'off' | 'asking' | 'ready' | 'denied' | 'missing' | 'busy' | 'insecure' | 'unsupported';
export type VoiceMode = 'open' | 'push';
interface Settings { mode: VoiceMode; mic: boolean; volume: number; device: string; clean: boolean }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Asks browsers to send speech frugally: pauses cost almost nothing, lost packets are repaired. */
const frugal = (sdp: string) => {
  const id = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  return id ? sdp.replace(new RegExp(`(a=fmtp:${id} )(.*)`), (_, head: string, rest: string) => {
    const keep = rest.trim().split(';').filter((p) => !/^(usedtx|useinbandfec|maxaveragebitrate|stereo|sprop-stereo)=/.test(p.trim()));
    return head + [...keep, 'useinbandfec=1', 'usedtx=1', `maxaveragebitrate=${VOICE.bitrate}`, 'stereo=0'].join(';');
  }) : sdp;
};

class Level {
  readonly node: AnalyserNode;
  value = 0;
  private data: Float32Array<ArrayBuffer>;
  private until = 0;
  constructor(ctx: AudioContext) { this.node = ctx.createAnalyser(); this.node.fftSize = 1024; this.data = new Float32Array(1024); }
  read(now: number) {
    this.node.getFloatTimeDomainData(this.data);
    let sum = 0;
    for (const v of this.data) sum += v * v;
    this.value = Math.sqrt(sum / this.data.length);
    if (this.value > TALKING) this.until = now + 350;
  }
  talking(now: number) { return now < this.until; }
}

/** The connection to one other player. It stays open for the whole time in the room; only the sound goes on and off. */
class Link {
  readonly pc: RTCPeerConnection;
  readonly level: Level;
  readonly gain: GainNode;
  private tone: BiquadFilterNode;
  private pan: StereoPannerNode;
  private source?: MediaStreamAudioSourceNode;
  private pump = new Audio();          // Chrome only decodes a remote stream that some element plays
  private sender?: RTCRtpSender;
  private queue: Promise<void> = Promise.resolve();
  private offer = 0;                   // number of the last offer
  private asked = performance.now();   // when we last tried to connect
  private tries = 0;
  private track: MediaStreamTrack | null = null;
  private closed = false;
  wall = 1;
  loud = 0;                            // wanted volume

  constructor(public info: VoicePeer, private leads: boolean, ctx: AudioContext, out: AudioNode, ice: RTCConfiguration, private send: (s: Signal) => void) {
    this.pc = new RTCPeerConnection(ice);
    this.level = new Level(ctx);
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 16000;
    this.pan = ctx.createStereoPanner();
    this.tone.connect(this.gain).connect(this.pan).connect(out);
    this.pump.muted = true;
    this.pc.ontrack = ({ track }) => {
      const stream = new MediaStream([track]);
      this.source?.disconnect();
      this.pump.srcObject = stream; this.pump.play().catch(() => {});
      this.source = ctx.createMediaStreamSource(stream);
      this.source.connect(this.level.node); this.source.connect(this.tone);
    };
    if (leads) { this.sender = this.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender; this.call(false); }
  }

  get connected() { return this.pc.connectionState === 'connected'; }

  /** One step after the other; an error in one (a closed or confused connection) is mended by `check`. */
  private then(step: () => Promise<void>) { this.queue = this.queue.then(() => (this.closed ? undefined : step())).catch((e) => { if (!this.closed) console.warn('voice:', e); }); }

  /** Waits for the addresses, so that one message holds everything. */
  private async gathered() {
    const { pc } = this, done = new Promise<void>((ok) => {
      const look = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', look); ok(); } };
      pc.addEventListener('icegatheringstatechange', look); look();
    });
    await Promise.race([done, wait(Math.min(8000, 2000 + this.tries * 2000))]);
    return frugal(pc.localDescription!.sdp);
  }

  private call(again: boolean) {
    this.asked = performance.now();
    this.then(async () => {
      const n = ++this.offer;
      await this.pc.setLocalDescription(await this.pc.createOffer({ iceRestart: again }));
      const sdp = await this.gathered();
      if (!this.closed) this.send({ type: 'offer', n, sdp });
    });
  }

  receive(s: Signal) {
    if (s.type === 'restart') { if (this.leads && !this.connected && performance.now() - this.asked > 5000) { this.tries++; this.call(true); } return; }
    this.then(async () => {
      if (s.type === 'answer') {
        if (this.leads && s.n === this.offer && this.pc.signalingState === 'have-local-offer') await this.pc.setRemoteDescription({ type: 'answer', sdp: s.sdp });
        return;
      }
      if (this.leads) return;
      this.asked = performance.now();
      await this.pc.setRemoteDescription({ type: 'offer', sdp: s.sdp });
      const t = this.pc.getTransceivers()[0];
      if (!t) return;
      t.direction = 'sendrecv'; this.sender = t.sender;
      await this.sender.replaceTrack(this.track);
      await this.pc.setLocalDescription(await this.pc.createAnswer());
      const sdp = await this.gathered();
      if (!this.closed) this.send({ type: 'answer', n: s.n, sdp });
    });
  }

  /** The microphone while the other may hear us, otherwise nothing leaves this computer. */
  feed(track: MediaStreamTrack | null) {
    if (track === this.track) return;
    this.track = track;
    this.then(async () => { await this.sender?.replaceTrack(this.track); });
  }

  /** Once a second: tries again when the line is dead. */
  check(now: number) {
    const state = this.pc.connectionState;
    if (state === 'connected') { this.tries = 0; this.asked = now; return; } // a loss is noticed a few seconds later
    const patience = (state === 'failed' ? 1500 : state === 'disconnected' ? 5000 : 12000) + this.tries * 4000 + (this.leads ? 0 : 6000);
    if (now - this.asked < Math.min(30000, patience)) return;
    this.tries++;
    if (this.leads) this.call(true); else { this.asked = now; this.send({ type: 'restart' }); }
  }

  tune(ctx: AudioContext, volume: number, side: number) {
    const t = ctx.currentTime;
    this.loud = volume;
    this.gain.gain.setTargetAtTime(volume, t, 0.07);
    this.pan.pan.setTargetAtTime(side, t, 0.07);
    this.tone.frequency.setTargetAtTime(this.wall < 1 ? 900 : 16000, t, 0.12);
  }

  close() {
    this.closed = true;
    this.pc.ontrack = null; this.pc.close();
    this.source?.disconnect(); this.tone.disconnect(); this.gain.disconnect(); this.pan.disconnect();
    this.pump.srcObject = null;
  }
}

/** Voice chat of this player. Works by itself once `update` runs every frame. */
export class Voice {
  readonly settings: Settings = { mode: 'open', mic: false, volume: 1, device: '', clean: true };
  readonly muted = new Set<string>();  // players this one does not want to hear
  deaf = false;                        // hear nobody
  pressed = false;                     // push-to-talk
  mic: MicStatus = 'off';
  devices: MediaDeviceInfo[] = [];
  links = new Map<string, Link>();
  readonly supported = typeof RTCPeerConnection !== 'undefined' && typeof AudioContext !== 'undefined';
  onChange = () => {};
  private ctx?: AudioContext;
  private master?: GainNode;
  private room: unknown = null;
  private session = 0;
  private state: VoiceState | null = null;
  private lost = false;
  private stream: MediaStream | null = null;
  private micSource?: MediaStreamAudioSourceNode;
  private own?: Level;
  private clean: CleanVoice | null = null; // the microphone without noise
  private request = 0;                 // number of the last getUserMedia call
  private letters: Letter[] = [];
  private release = 0;
  private times = { fast: 0, slow: 0, second: 0, post: 0 };

  constructor(private net: Net, private world: CollisionWorld) {
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem(SAVED) ?? '{}')); } catch { /* broken entry: defaults */ }
    if (!this.supported) this.mic = 'unsupported';
    net.onVoice = (s) => this.receive(s);
    net.onSignal = (l) => { const p = this.links.get(l.id); if (p?.info.key === l.key) p.receive(l.signal); };
    // Browsers only play sound after the first click or key.
    for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, () => { this.clean?.resume(); if (this.room && this.ctx?.state !== 'running') this.ctx?.resume().then(() => this.onChange(), () => {}); }, { passive: true });
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this.listDevices());
    addEventListener('blur', () => this.press(false));
  }

  private save() { localStorage.setItem(SAVED, JSON.stringify(this.settings)); this.onChange(); }

  // ---- What the buttons do ------------------------------------------------------------------------------
  /** Is sound from the microphone going out right now (if someone may hear it)? */
  get live() { return this.mic === 'ready' && this.settings.mic && !this.lost && (this.settings.mode === 'open' || this.pressed); }
  get active() { return !!this.room && this.supported; }
  get blocked() { return !!this.ctx && this.ctx.state !== 'running'; }

  toggleMic(on = !(this.settings.mic && this.mic === 'ready')) {
    this.settings.mic = on;
    clearTimeout(this.release);
    if (on) { if (this.mic !== 'ready') this.openMic(); } else {
      this.request++; // forgets a question that is still open
      if (this.mic === 'asking') this.mic = 'off';
      // Kept a moment for a quick change of mind, then really given back: the browser's recording sign goes out.
      this.release = window.setTimeout(() => this.closeMic(), 20000);
    }
    this.apply(); this.save();
  }
  press(on: boolean) { if (this.pressed !== on) { this.pressed = on; this.apply(); this.onChange(); } }
  setMode(mode: VoiceMode) { this.settings.mode = mode; this.pressed = false; this.apply(); this.save(); }
  setVolume(v: number) { this.settings.volume = v; this.save(); }
  setDevice(id: string) { this.settings.device = id; this.save(); if (this.settings.mic) this.openMic(); }
  setClean(on: boolean) { this.settings.clean = on; this.save(); if (this.settings.mic && this.mic === 'ready') this.openMic(); }
  toggleDeaf() { this.deaf = !this.deaf; this.onChange(); }
  toggleMute(id: string) { if (!this.muted.delete(id)) this.muted.add(id); this.onChange(); }

  // ---- Microphone ---------------------------------------------------------------------------------------
  private async openMic() {
    if (!this.supported) return;
    const n = ++this.request, media = navigator.mediaDevices;
    if (!media?.getUserMedia) { this.mic = isSecureContext ? 'unsupported' : 'insecure'; this.onChange(); return; }
    this.mic = 'asking'; this.onChange();
    const clean = this.settings.clean && await CleanVoice.possible();
    if (n !== this.request) return;
    const audio = { echoCancellation: true, noiseSuppression: !clean, autoGainControl: true, channelCount: 1 };
    const ask = (device: string) => media.getUserMedia({ audio: device ? { ...audio, deviceId: { exact: device } } : audio });
    let stream: MediaStream;
    try {
      stream = await ask(this.settings.device).catch((e: DOMException) => { // the chosen one is unplugged: take the usual one
        if (!this.settings.device || !['OverconstrainedError', 'NotFoundError'].includes(e.name)) throw e;
        this.settings.device = '';
        return ask('');
      });
    } catch (e) {
      if (n !== this.request) return;
      const { name } = e as DOMException;
      this.closeMic();
      this.mic = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'busy';
      this.apply(); this.onChange();
      return;
    }
    if (n !== this.request || !this.settings.mic) { stream.getTracks().forEach((t) => t.stop()); return; }
    const cleaned = clean ? await CleanVoice.of(stream) : null;
    if (n !== this.request || !this.settings.mic) { cleaned?.close(); stream.getTracks().forEach((t) => t.stop()); return; }
    this.closeMic();
    this.clean = cleaned; cleaned?.resume();
    if (cleaned) cleaned.context.onstatechange = () => this.apply();
    this.stream = stream; this.mic = 'ready';
    const [track] = stream.getAudioTracks();
    track.contentHint = 'speech';
    track.addEventListener('ended', () => { if (this.stream === stream && this.settings.mic) this.openMic(); }); // unplugged, or permission taken back
    this.listen();
    this.apply(); this.save(); this.listDevices();
  }

  private closeMic() {
    this.micSource?.disconnect(); this.micSource = undefined; this.own = undefined;
    this.clean?.close(); this.clean = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.mic === 'ready') this.mic = 'off';
    this.apply(); this.onChange();
  }
  /** Measures the own level; it is not played. */
  private listen() {
    if (!this.ctx || !this.stream || this.own) return;
    this.own = new Level(this.clean?.context ?? this.ctx);
    if (this.clean) { this.clean.output.connect(this.own.node); return; }
    this.micSource = this.ctx.createMediaStreamSource(this.stream);
    this.micSource.connect(this.own.node);
  }
  private async listDevices() {
    try { this.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId); } catch { this.devices = []; }
    this.onChange();
  }

  /** Gives every connection the microphone or nothing. */
  private apply() {
    const raw = this.stream?.getAudioTracks()[0] ?? null, track = raw && this.clean?.running ? this.clean.track : raw;
    if (raw) raw.enabled = this.live;
    if (this.clean) this.clean.track.enabled = this.live;
    for (const l of this.links.values()) l.feed(track && l.info.send && !this.lost && this.settings.mic ? track : null);
  }

  // ---- Room ---------------------------------------------------------------------------------------------
  private enter() {
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' });
    if (!this.master) {
      this.master = this.ctx.createGain();
      const limiter = this.ctx.createDynamicsCompressor(); // many voices at once must not crackle
      limiter.threshold.value = -10; limiter.ratio.value = 12;
      this.master.connect(limiter).connect(this.ctx.destination);
    }
    this.ctx.resume().catch(() => {});
    this.session = 0; this.muted.clear(); this.lost = false;
    this.listen();
    this.net.send('voice', { session: 0 });
    if (this.settings.mic && this.mic !== 'ready') this.openMic(); // was on last time
  }
  private leave() {
    for (const l of this.links.values()) l.close();
    this.links.clear(); this.letters = []; this.state = null; this.session = 0; this.pressed = false;
    this.request++; clearTimeout(this.release);
    this.closeMic();
    if (this.mic === 'asking') this.mic = 'off';
    this.ctx?.suspend().catch(() => {});
  }

  private receive(s: VoiceState) {
    if (!this.room || !this.ctx) return;
    this.state = s; this.session = s.session;
    const config: RTCConfiguration = { iceServers: s.ice, iceTransportPolicy: s.relay ? 'relay' : 'all', bundlePolicy: 'max-bundle' };
    const now = new Map(s.peers.map((p) => [p.id, p]));
    for (const [id, l] of this.links) if (now.get(id)?.key !== l.info.key) { l.close(); this.links.delete(id); }
    for (const p of s.peers) {
      const old = this.links.get(p.id);
      if (old) { old.info = p; continue; }
      this.links.set(p.id, new Link(p, this.net.id < p.id, this.ctx, this.master!, config, (signal) => this.letters.push({ id: p.id, key: p.key, signal })));
    }
    this.apply(); this.onChange();
  }

  /** Few and not too long messages: the server drops clients that send too many. */
  private post() {
    if (!this.letters.length || this.lost) return;
    const batch: Letter[] = [];
    let size = 0;
    while (this.letters.length && (!batch.length || size + JSON.stringify(this.letters[0]).length < MESSAGE)) {
      const l = this.letters.shift()!;
      size += JSON.stringify(l).length; batch.push(l);
    }
    this.net.send('signal', batch);
  }

  /** Every frame. `yaw` is the direction the camera looks from. */
  update(yaw: number) {
    if (!this.supported) return;
    const { net } = this, now = performance.now(), room = net.room && net.state?.players?.has(net.id) ? net.room : null;
    if (room !== this.room) {
      if (this.room) this.leave();
      this.room = room;
      if (room) this.enter();
      this.onChange();
    }
    if (!room || !this.ctx) return;
    if (net.lost !== this.lost) {
      this.lost = net.lost;
      this.apply(); // the server cannot say who is near now, so nothing is sent
      if (!this.lost) net.send('voice', { session: this.session });
      this.onChange();
    }
    if (now - this.times.post > 120) { this.times.post = now; this.post(); }
    if (now - this.times.second > 1000) { this.times.second = now; for (const l of this.links.values()) l.check(now); }
    if (now - this.times.fast < 60) return;
    this.times.fast = now;
    const walls = now - this.times.slow > 250, { me } = net;
    if (walls) this.times.slow = now;
    if (this.stream) this.own?.read(now);
    this.master!.gain.setTargetAtTime(this.deaf || this.lost ? 0 : this.settings.volume, this.ctx.currentTime, 0.05);
    for (const [id, l] of this.links) {
      const p = net.players.get(id), { hear } = l.info;
      let volume = 0, side = 0;
      if (p && hear !== 'none' && !this.muted.has(id)) {
        volume = 1;
        if (hear === 'near') { // the server's position of the other, and where we stand
          const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz);
          if (walls) l.wall = d > 1 && this.world.clearFraction([me.x, me.y + 1.6, me.z], [p.x, p.y + 1.6, p.z]) < 1 ? VOICE.behindWall : 1;
          volume = loudness(d) * l.wall;
          side = ((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(d, 2)) * 0.7;
        } else l.wall = 1;
      }
      l.tune(this.ctx, volume, side);
      l.level.read(now);
    }
  }

  // ---- For the screen -----------------------------------------------------------------------------------
  /** Players heard talking at this moment, and oneself. */
  talking(): Set<string> {
    const now = performance.now(), out = new Set<string>();
    if (this.live && this.own?.talking(now)) out.add(this.net.id);
    if (!this.deaf && !this.blocked) for (const [id, l] of this.links) if (l.loud > 0.01 && l.level.talking(now)) out.add(id);
    return out;
  }
  get ownLevel() { return this.stream && this.own ? this.own.value : 0; }
  get listed() { return this.state?.peers ?? []; }
}
