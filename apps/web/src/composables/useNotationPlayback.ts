/**
 * Synthetic playback for a Verovio score. Parses the score's MIDI (one track per
 * voice) and plays it with WebAudio oscillators — no soundfont — giving direct
 * per-voice mute/solo/volume and tempo control. `positionMs` tracks the musical
 * position (tempo-independent) so the view can highlight the sounding notes.
 *
 * ponytail: triangle-oscillator voices with a simple AR envelope. Swap in a
 * sampled soundfont later if realism matters; the scheduling/mix stays the same.
 */
import { reactive, ref, watch, onScopeDispose } from "vue";
import { Midi } from "@tonejs/midi";

export interface Voice {
  name: string;
  mute: boolean;
  solo: boolean;
}

interface Note {
  vi: number; // voice index (grouped track — a multi-staff part shares one voice)
  ms: number;
  dur: number;
  midi: number;
  vel: number;
}

export function useNotationPlayback() {
  const playing = ref(false);
  const tempo = ref(1); // multiplier (0.5–1.5)
  const countIn = ref(false); // one-bar metronome before notes (opt-in)
  const positionMs = ref(0); // musical position, tempo-independent (for highlighting)
  const durationMs = ref(0);
  const voices = reactive<Voice[]>([]);

  let ctx: AudioContext | null = null;
  let notes: Note[] = [];
  let bpm = 120;
  let beatsPerBar = 4;
  let master: GainNode | null = null;
  let trackGain: GainNode[] = [];
  let sources: AudioScheduledSourceNode[] = [];
  let notesStartAt = 0; // ctx time the notes (musical zero offset) begin, after any count-in
  let offsetMs = 0; // musical ms where the current run started
  let raf = 0;

  const freq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

  /** With any voice soloed, only soloed voices sound; otherwise all non-muted ones. */
  function audible(ti: number): boolean {
    const v = voices[ti];
    if (!v || v.mute) return false;
    return voices.some((x) => x.solo) ? v.solo : true;
  }

  function load(midiBase64: string, names: string[]) {
    const bytes = Uint8Array.from(atob(midiBase64), (c) => c.charCodeAt(0));
    const midi = new Midi(bytes);
    durationMs.value = midi.duration * 1000;
    bpm = midi.header.tempos[0]?.bpm ?? 120;
    beatsPerBar = midi.header.timeSignatures[0]?.timeSignature?.[0] ?? 4;

    // Group tracks into voices by name. Verovio emits one MIDI track per staff,
    // so a multi-staff part (e.g. a 2-staff Organ → two "Organ" tracks) would
    // otherwise become several mixer voices and shift the track↔part mapping for
    // every voice after it. Merge same-named tracks into one voice.
    // ponytail: keys on the Verovio track name; two genuinely distinct parts that
    // share an identical name would also merge — unlikely, acceptable.
    const order: string[] = [];
    const voiceOf = new Map<string, number>();
    const trackVoice = midi.tracks.map((t, i) => {
      const name = t.name || names[i] || `Voice ${i + 1}`;
      if (!voiceOf.has(name)) voiceOf.set(name, order.push(name) - 1);
      return voiceOf.get(name)!;
    });
    notes = midi.tracks.flatMap((t, ti) => t.notes.map((n) => ({ vi: trackVoice[ti]!, ms: n.time * 1000, dur: n.duration, midi: n.midi, vel: n.velocity })));

    // Preserve mute/solo by voice name across reloads (e.g. transpose).
    const prev = new Map(voices.map((v) => [v.name, v]));
    voices.splice(0, voices.length, ...order.map((name) => ({ name, mute: prev.get(name)?.mute ?? false, solo: prev.get(name)?.solo ?? false })));
  }

  /** Short metronome blip at the given ctx time. */
  function click(when: number, accent: boolean) {
    const osc = ctx!.createOscillator();
    osc.type = "square";
    osc.frequency.value = accent ? 1600 : 1000;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.3, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.08);
    osc.connect(g).connect(master!);
    osc.start(when);
    osc.stop(when + 0.1);
    sources.push(osc);
  }

  function applyGains() {
    voices.forEach((_, ti) => trackGain[ti] && (trackGain[ti].gain.value = audible(ti) ? 1 : 0));
  }

  function scheduleFrom(fromMs: number) {
    for (const n of notes) {
      if (n.ms < fromMs - 1) continue;
      const when = notesStartAt + (n.ms - fromMs) / 1000 / tempo.value;
      const dur = Math.max(0.05, n.dur / tempo.value);
      const osc = ctx!.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq(n.midi);
      const g = ctx!.createGain();
      const peak = 0.22 * n.vel;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(peak, when + 0.01);
      g.gain.setValueAtTime(peak, when + Math.max(0.02, dur - 0.06));
      g.gain.linearRampToValueAtTime(0, when + dur);
      osc.connect(g).connect(trackGain[n.vi]!);
      osc.start(when);
      osc.stop(when + dur + 0.05);
      sources.push(osc);
    }
  }

  function stopSources() {
    for (const s of sources) try { s.stop(); } catch { /* already stopped */ }
    sources = [];
  }

  function tick() {
    if (!ctx || !playing.value) return;
    const elapsed = (ctx.currentTime - notesStartAt) * tempo.value * 1000;
    positionMs.value = Math.min(durationMs.value, offsetMs + Math.max(0, elapsed));
    if (offsetMs + elapsed >= durationMs.value) return stop();
    raf = requestAnimationFrame(tick);
  }

  function play() {
    if (playing.value || !notes.length) return;
    ctx = ctx ?? new AudioContext();
    if (ctx.state === "suspended") ctx.resume();
    master?.disconnect();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
    trackGain = voices.map(() => {
      const g = ctx!.createGain();
      g.connect(master!);
      return g;
    });
    applyGains();
    offsetMs = positionMs.value >= durationMs.value ? 0 : positionMs.value;
    positionMs.value = offsetMs;
    // Count-in metronome only when starting from the top.
    const beatSec = 60 / bpm / tempo.value;
    const countInSec = countIn.value && offsetMs <= 1 ? beatsPerBar * beatSec : 0;
    const base = ctx.currentTime + 0.06;
    for (let i = 0; countInSec && i < beatsPerBar; i++) click(base + i * beatSec, i === 0);
    notesStartAt = base + countInSec;
    scheduleFrom(offsetMs);
    playing.value = true;
    tick();
  }

  /** Jump to a musical position (ms); keeps playing if it was. */
  function seek(ms: number) {
    const clamped = Math.max(0, Math.min(durationMs.value, ms));
    const wasPlaying = playing.value;
    if (wasPlaying) pause();
    positionMs.value = clamped;
    offsetMs = clamped;
    if (wasPlaying) {
      const saved = countIn.value;
      countIn.value = false; // no count-in when scrubbing
      play();
      countIn.value = saved;
    }
  }

  function pause() {
    if (!playing.value) return;
    playing.value = false;
    cancelAnimationFrame(raf);
    stopSources();
  }

  function stop() {
    playing.value = false;
    cancelAnimationFrame(raf);
    stopSources();
    positionMs.value = 0;
    offsetMs = 0;
  }

  // Live mute/solo while playing.
  watch(voices, applyGains, { deep: true });
  // Tempo change restarts the schedule from the current position.
  watch(tempo, () => {
    if (playing.value) {
      pause();
      play();
    }
  });

  onScopeDispose(() => {
    stopSources();
    ctx?.close().catch(() => {});
  });

  return { playing, tempo, countIn, positionMs, durationMs, voices, load, play, pause, stop, seek };
}
