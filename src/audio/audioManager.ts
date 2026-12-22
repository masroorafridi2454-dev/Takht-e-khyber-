import { RECIPES, type SoundName, type Track } from './synth';
import { browserVoiceStore, type VoiceStore } from './voiceStore';

export type { SoundName };
export type Group = 'sfx' | 'ui' | 'special' | 'victory';

/** Which volume slider each sound belongs to. */
export const GROUP_OF: Record<SoundName, Group> = { move: 'sfx', capture: 'sfx', ui: 'ui', error: 'ui', lion: 'special', wolf: 'special', victory: 'victory' };

export interface SoundSettings { master: number; sfx: number; ui: number; special: number; victory: number; muted: boolean }
export const DEFAULT_SETTINGS: SoundSettings = { master: 0.8, sfx: 0.85, ui: 0.5, special: 0.9, victory: 1, muted: false };
const SETTINGS_KEY = 'takht-sound-v1';
const DEDUPE_MS = 35;
const VOICE_DELAY_S = 0.45;
const MAX_VOICE_BYTES = 6 * 1024 * 1024;
const MAX_VOICE_SECONDS = 15;

type Factory = () => AudioContext | null;
export type VoiceSource = 'uploaded' | 'asset' | 'temporary';
export interface VoiceInfo { source: VoiceSource; name: string; /** false when this browser could not keep it after the page closes */ persisted?: boolean }

const defaultFactory: Factory = () => {
  try {
    const g = globalThis as unknown as { AudioContext?: new () => AudioContext; webkitAudioContext?: new () => AudioContext };
    const C = g.AudioContext ?? g.webkitAudioContext;
    return C ? new C() : null;
  } catch { return null; }
};

const clamp01 = (n: unknown, d: number) => (typeof n === 'number' && isFinite(n) ? Math.min(1, Math.max(0, n)) : d);

function readSettings(store: Pick<Storage, 'getItem'> | null): SoundSettings {
  try {
    const s = JSON.parse(store?.getItem(SETTINGS_KEY) ?? 'null') as Partial<SoundSettings> | null;
    if (!s) return { ...DEFAULT_SETTINGS };
    return {
      master: clamp01(s.master, DEFAULT_SETTINGS.master), sfx: clamp01(s.sfx, DEFAULT_SETTINGS.sfx), ui: clamp01(s.ui, DEFAULT_SETTINGS.ui),
      special: clamp01(s.special, DEFAULT_SETTINGS.special), victory: clamp01(s.victory, DEFAULT_SETTINGS.victory), muted: s.muted === true,
    };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

/**
 * The one place that makes sound. Every other part of the game asks it to play a named sound.
 * - Works with no audio at all: if the browser has no audio or a sound fails, nothing breaks.
 * - Starts only after a tap or key press (browser rule): `unlock()` is called from the first interaction.
 * - Ignores an identical sound requested twice within 35 ms, so a re-render cannot double a sound.
 * - A new roar or howl stops the previous one; the victory announcement plays once per victory.
 * - Short built-in sounds are generated in code. Real recordings listed in sounds/manifest.json replace them.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: Partial<Record<Group, GainNode>> = {};
  private buffers = new Map<string, AudioBuffer>();
  private voiceBuf: AudioBuffer | null = null;
  private voiceMeta: VoiceInfo = { source: 'temporary', name: 'Temporary fanfare' };
  private lastAt = new Map<string, number>();
  private active: Record<Group, AudioScheduledSourceNode[]> = { sfx: [], ui: [], special: [], victory: [] };
  private announced = new Set<string>();
  private listeners = new Set<() => void>();
  private settings: SoundSettings;
  private loading = false;

  constructor(
    private factory: Factory = defaultFactory,
    private store: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage(),
    private voices: VoiceStore = browserVoiceStore(),
    private now: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
    private baseUrl: string = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/',
  ) {
    this.settings = readSettings(store);
  }

  /* ---------- settings ---------- */
  getSettings(): SoundSettings { return this.settings; }
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  getVoiceInfo(): VoiceInfo { return this.voiceMeta; }
  get available(): boolean { return !!this.ctx; }

  setSettings(p: Partial<SoundSettings>): void {
    this.settings = {
      master: clamp01(p.master ?? this.settings.master, 0), sfx: clamp01(p.sfx ?? this.settings.sfx, 0), ui: clamp01(p.ui ?? this.settings.ui, 0),
      special: clamp01(p.special ?? this.settings.special, 0), victory: clamp01(p.victory ?? this.settings.victory, 0), muted: p.muted ?? this.settings.muted,
    };
    try { this.store?.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
    this.applyGains();
    if (this.settings.muted) (Object.keys(this.active) as Group[]).forEach((g) => this.stopGroup(g));
    this.listeners.forEach((f) => f());
  }

  private applyGains(): void {
    if (!this.ctx || !this.master) return;
    this.master.gain.value = this.settings.muted ? 0 : this.settings.master;
    (Object.keys(this.bus) as Group[]).forEach((g) => { this.bus[g]!.gain.value = this.settings[g]; });
  }

  /* ---------- starting audio ---------- */
  /** Call from a tap or key press. Safe to call as often as you like. */
  unlock(): void {
    try {
      if (!this.ctx) {
        this.ctx = this.factory();
        if (!this.ctx) return;
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        (['sfx', 'ui', 'special', 'victory'] as Group[]).forEach((g) => {
          const b = this.ctx!.createGain();
          b.connect(this.master!);
          this.bus[g] = b;
        });
        this.applyGains();
      }
      if (this.ctx.state === 'suspended') void Promise.resolve(this.ctx.resume()).catch(() => undefined);
      if (!this.loading) { this.loading = true; void this.loadAssets(); }
    } catch { this.ctx = null; }
  }

  /** Real recordings, if any: sounds/manifest.json maps a sound name to a file in the same folder. */
  private async loadAssets(): Promise<void> {
    try {
      if (typeof fetch === 'function') {
        const res = await fetch(new URL('sounds/manifest.json', this.baseUrl).href);
        if (res.ok) {
          const manifest = (await res.json()) as Record<string, unknown>;
          for (const [name, file] of Object.entries(manifest)) {
            if (typeof file !== 'string' || !/^[\w.-]+$/.test(file)) continue;
            try {
              const r = await fetch(new URL(`sounds/${file}`, this.baseUrl).href);
              if (!r.ok) continue;
              const buf = await this.decode(await r.arrayBuffer());
              if (name === 'victoryVoice') { this.voiceBuf = buf; this.voiceMeta = { source: 'asset', name: file }; } else this.buffers.set(name, buf);
            } catch { /* keep the built-in sound */ }
          }
        }
      }
    } catch { /* no manifest: built-in sounds only */ }
    try {
      const mine = await this.voices.get();
      if (mine) { this.voiceBuf = await this.decode(mine.data.slice(0)); this.voiceMeta = { source: 'uploaded', name: mine.name }; }
    } catch { /* ignore a damaged recording */ }
    this.listeners.forEach((f) => f());
  }

  private decode(data: ArrayBuffer): Promise<AudioBuffer> {
    if (!this.ctx) return Promise.reject(new Error('Audio is not available in this browser.'));
    return new Promise((res, rej) => {
      try { void Promise.resolve(this.ctx!.decodeAudioData(data, res, rej)).then(res as never, rej); } catch (e) { rej(e); }
    });
  }

  /* ---------- playing ---------- */
  private track(group: Group): Track {
    return (n) => {
      this.active[group].push(n);
      n.onended = () => { this.active[group] = this.active[group].filter((x) => x !== n); };
    };
  }

  stopGroup(group: Group): void {
    for (const n of this.active[group]) { try { n.stop(); } catch { /* already finished */ } }
    this.active[group] = [];
  }

  /** Plays a named sound. Returns false if nothing was played (muted, no audio, or a duplicate request). */
  play(name: SoundName): boolean {
    try {
      if (!this.ctx || !this.master || this.settings.muted) return false;
      const at = this.now();
      const last = this.lastAt.get(name);
      if (last !== undefined && at - last < DEDUPE_MS) return false;
      this.lastAt.set(name, at);
      const group = GROUP_OF[name];
      if (group === 'special' || group === 'victory') this.stopGroup(group); // one roar or howl at a time
      const out = this.bus[group]!;
      const t = this.ctx.currentTime + 0.001;
      const buf = this.buffers.get(name);
      if (buf) {
        const s = this.ctx.createBufferSource();
        s.buffer = buf;
        s.connect(out);
        this.track(group)(s);
        s.start(t);
      } else {
        RECIPES[name](this.ctx, out, t, this.track(group));
      }
      return true;
    } catch { return false; }
  }

  /**
   * The victory announcement: fanfare, then the voice recording about half a second later. `token` identifies
   * this one victory, so asking twice (re-render, repeated network update) plays it only once.
   */
  announceVictory(token: string): boolean {
    if (this.announced.has(token)) return false;
    this.announced.add(token);
    return this.playVictory();
  }

  /** Plays the whole victory announcement (used by the settings preview too). */
  playVictory(): boolean {
    try {
      if (!this.ctx || this.settings.muted) return false;
      this.stopGroup('victory');
      this.lastAt.delete('victory');
      const ok = this.play('victory');
      if (this.voiceBuf) {
        const s = this.ctx.createBufferSource();
        s.buffer = this.voiceBuf;
        s.connect(this.bus.victory!);
        this.track('victory')(s);
        s.start(this.ctx.currentTime + VOICE_DELAY_S);
      }
      return ok;
    } catch { return false; }
  }

  /* ---------- the player's own recording ---------- */
  /** Checks a recording, stores it on this device and starts using it. Throws a readable error if it is no good. */
  async setVoice(file: { name: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<VoiceInfo> {
    if (!/\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name)) throw new Error('Please choose an MP3 or WAV file (or OGG, M4A).');
    if (file.size > MAX_VOICE_BYTES) throw new Error('That file is too large. Please use a recording under 6 MB.');
    this.unlock();
    if (!this.ctx) throw new Error('This browser cannot play audio, so the recording could not be checked.');
    const data = await file.arrayBuffer();
    let buf: AudioBuffer;
    try { buf = await this.decode(data.slice(0)); } catch { throw new Error('That file could not be read as audio.'); }
    if (buf.duration > MAX_VOICE_SECONDS) throw new Error('That recording is longer than 15 seconds. Please trim it to the phrase.');
    const persisted = await this.voices.put({ name: file.name, data });
    this.voiceBuf = buf;
    this.voiceMeta = { source: 'uploaded', name: file.name, persisted };
    this.listeners.forEach((f) => f());
    return this.voiceMeta;
  }

  /** Back to the temporary victory sound (or the project's own recording, if one is supplied). */
  async clearVoice(): Promise<void> {
    await this.voices.remove();
    this.voiceBuf = null;
    this.voiceMeta = { source: 'temporary', name: 'Temporary fanfare' };
    this.loading = false;
    if (this.ctx) { this.loading = true; await this.loadAssets(); }
    this.listeners.forEach((f) => f());
  }
}

function safeStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** The game's single audio manager. */
export const audio = new AudioManager();
