<script setup lang="ts">
/**
 * Interactive notation: engraves a MusicXML asset with Verovio, transposes, and
 * plays it back (synthetic) with per-voice mute/solo, tempo, count-in, a scrubbable
 * seek bar, click-to-play and live note highlighting.
 *
 * The FULL score is always engraved; selecting a part just dims the other staves
 * (focus). We deliberately don't render an extracted part: Verovio re-randomises
 * element ids on every render (so click/highlight break across a part switch) and
 * can't even time-map or MIDI-export an extracted multi-staff part (e.g. a 2-staff
 * organ). One stable full-score render keeps highlighting, click-to-play and audio
 * on a single timeline for every voice. Verovio's WASM (~3 MB) loads on demand.
 */
import { onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { Play, Pause, Square, Minus, Plus, Headphones, VolumeX } from "lucide-vue-next";
import { xmlTextFromBytes, listParts, staffCounts, type ScorePart } from "@/lib/musicxml";
import { useNotationPlayback } from "@/composables/useNotationPlayback";
import IconButton from "@/components/ui/IconButton.vue";

const props = defineProps<{ url: string }>();
const { t } = useI18n();
const player = useNotationPlayback();

const wrapper = ref<HTMLElement | null>(null);
const scroller = ref<HTMLElement | null>(null);
const status = ref<"loading" | "ready" | "error">("loading");
const parts = ref<ScorePart[]>([]);
const selected = ref(""); // "" = full score, else the focused part's index
const transpose = ref(0); // semitones

let tk: any = null;
let fullXml = "";
let intervals: Record<string, { start: number; end: number }> = {};
let activeIds = new Set<string>();
let staffStart: number[] = []; // first global staff index of each part (organ spans 2)

const transposeStr = () => (transpose.value === 0 ? "P1" : (transpose.value > 0 ? "+" : "") + transpose.value);

/** Tag every rendered staff with the part it belongs to. Verovio emits no staff
 *  number in the SVG, so map by order within each measure (parts are consecutive,
 *  a multi-staff part owning several). ponytail: assumes every measure renders all
 *  staves — true for normal scores; revisit if a part can drop out mid-system. */
function tagStaves() {
  if (!wrapper.value) return;
  for (const m of Array.from(wrapper.value.querySelectorAll(".measure"))) {
    Array.from(m.querySelectorAll(".staff")).forEach((st, k) => {
      let part = 0;
      for (let i = 0; i < staffStart.length; i++) if (k >= staffStart[i]!) part = i;
      (st as HTMLElement).dataset.npPart = String(part);
    });
  }
}

/** Dim every staff that isn't the focused part (no-op for the full-score view). */
function applyFocus() {
  if (!wrapper.value) return;
  for (const st of Array.from(wrapper.value.querySelectorAll<HTMLElement>(".staff")))
    st.style.opacity = selected.value !== "" && st.dataset.npPart !== selected.value ? "0.2" : "1";
}

/** Inner content width of the always-visible scroller (the wrapper is v-show'd
 * hidden while loading, so its clientWidth would be 0 → a squished first render). */
function contentWidth(): number {
  const el = scroller.value;
  if (!el) return 800;
  const cs = getComputedStyle(el);
  return Math.max(320, el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
}

let lastWidth = 0;

async function renderInto() {
  const width = contentWidth();
  lastWidth = width;
  const scale = 40;
  tk.setOptions({ scale, pageWidth: Math.max(400, (width * 100) / scale), adjustPageHeight: true, breaks: "auto", header: "none", footer: "none", transpose: transposeStr() });
  tk.loadData(fullXml);
  let svg = "";
  for (let p = 1; p <= tk.getPageCount(); p++) svg += tk.renderToSVG(p);
  if (wrapper.value) wrapper.value.innerHTML = svg;
  tagStaves();
  applyFocus();

  // Highlight intervals from the full-score timemap — the one timeline that matches
  // the audio and covers every voice (incl. multi-staff parts the extractor can't).
  intervals = {};
  activeIds = new Set();
  const timemap = tk.renderToTimemap({ includeMeasures: false, includeRests: false }) as { tstamp: number; on?: string[]; off?: string[] }[] | undefined;
  for (const e of timemap ?? []) {
    for (const id of e.on ?? []) intervals[id] = { start: e.tstamp, end: player.durationMs.value || Infinity };
    for (const id of e.off ?? []) if (intervals[id]) intervals[id].end = e.tstamp;
  }
}

/** Reload the playback MIDI from the full score (honours the current transpose). */
function loadEngine() {
  tk.setOptions({ transpose: transposeStr() });
  tk.loadData(fullXml);
  player.load(tk.renderToMIDI(), parts.value.map((p) => p.name));
}

onMounted(async () => {
  try {
    const buf = new Uint8Array(await (await fetch(props.url)).arrayBuffer());
    fullXml = xmlTextFromBytes(buf);
    parts.value = listParts(fullXml);
    staffStart = [];
    let acc = 0;
    for (const c of staffCounts(fullXml)) { staffStart.push(acc); acc += c; }

    const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([import("verovio/wasm"), import("verovio/esm")]);
    tk = new VerovioToolkit(await createVerovioModule());
    loadEngine();
    await renderInto();
    status.value = "ready";

    // Re-engrave when the container width changes (e.g. opened in a collapsed
    // panel, window resize, sidebar toggle) so the score always fills its column.
    ro = new ResizeObserver(() => {
      if (status.value !== "ready" || Math.abs(contentWidth() - lastWidth) < 8) return;
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => status.value === "ready" && renderInto(), 150);
    });
    if (scroller.value) ro.observe(scroller.value);
  } catch {
    status.value = "error";
  }
});

let ro: ResizeObserver | null = null;
let resizeTimer = 0;
onUnmounted(() => {
  ro?.disconnect();
  clearTimeout(resizeTimer);
});

// Focus is a pure CSS dim — no re-render, so element ids (and thus click-to-play
// and highlighting) survive a part switch even mid-playback.
watch(selected, applyFocus);

watch(transpose, async () => {
  if (status.value !== "ready") return;
  player.stop();
  loadEngine();
  await renderInto();
});

// Highlight the sounding notes; follow them by scrolling the newest into view.
watch(
  () => player.positionMs.value,
  (ms) => {
    if (status.value !== "ready" || !wrapper.value) return;
    const next = new Set<string>();
    for (const id in intervals) if (intervals[id]!.start <= ms && ms < intervals[id]!.end) next.add(id);
    let firstAdded: Element | null = null;
    for (const id of activeIds) if (!next.has(id)) wrapper.value.querySelector(`#${CSS.escape(id)}`)?.classList.remove("np-on");
    for (const id of next)
      if (!activeIds.has(id)) {
        const el = wrapper.value.querySelector(`#${CSS.escape(id)}`);
        el?.classList.add("np-on");
        firstAdded = firstAdded ?? el;
      }
    if (firstAdded && player.playing.value) firstAdded.scrollIntoView({ block: "nearest", behavior: "smooth" });
    activeIds = next;
  },
);

// Click a note to play from there immediately (starts playback if stopped; the
// seek itself skips the count-in, so there's no wait before you hear it).
function onScoreClick(e: MouseEvent) {
  const el = (e.target as Element).closest("[id]");
  const id = el?.id;
  if (!id || !intervals[id]) return;
  player.seek(intervals[id].start);
  if (!player.playing.value) player.play();
}

const mmss = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// Mixer: solo isolates ONE voice (exclusive, like a radio button) and a voice can
// never be both soloed and muted — the old free-form toggles let you have two
// solos and a "muted solo", which read as contradictions.
type Voice = (typeof player.voices)[number];
const anySolo = () => player.voices.some((v) => v.solo);
const silenced = (v: Voice) => v.mute || (anySolo() && !v.solo);
function toggleSolo(v: Voice) {
  const next = !v.solo;
  for (const x of player.voices) x.solo = false;
  v.solo = next;
  if (next) v.mute = false;
}
function toggleMute(v: Voice) {
  v.mute = !v.mute;
  if (v.mute) v.solo = false;
}
</script>

<template>
  <div class="rounded-xl border border-stone-200 dark:border-stone-800">
    <!-- Transport -->
    <div v-if="status === 'ready'" class="space-y-2 border-b border-stone-200 p-2 dark:border-stone-800">
      <div class="flex flex-wrap items-center gap-3">
        <IconButton :label="player.playing.value ? t('notation.pause') : t('notation.play')" size="sm" @click="player.playing.value ? player.pause() : player.play()">
          <Pause v-if="player.playing.value" class="size-4" /><Play v-else class="size-4" />
        </IconButton>
        <IconButton :label="t('notation.stop')" size="sm" @click="player.stop()"><Square class="size-4" /></IconButton>
        <span class="text-xs tabular-nums text-stone-500">{{ mmss(player.positionMs.value) }} / {{ mmss(player.durationMs.value) }}</span>

        <label class="flex items-center gap-1 text-xs text-stone-500">
          {{ t("notation.tempo") }}
          <input v-model.number="player.tempo.value" type="range" min="0.5" max="1.5" step="0.05" class="w-20" />
        </label>
        <label class="flex items-center gap-1 text-xs text-stone-500">
          <input v-model="player.countIn.value" type="checkbox" /> {{ t("notation.countIn") }}
        </label>

        <!-- Transpose -->
        <div class="flex items-center gap-1 text-xs text-stone-500">
          {{ t("notation.transpose") }}
          <IconButton :label="t('notation.transposeDown')" size="sm" class="size-6" :disabled="transpose <= -7" @click="transpose--"><Minus class="size-3.5" /></IconButton>
          <span class="w-6 text-center tabular-nums">{{ transpose > 0 ? "+" + transpose : transpose }}</span>
          <IconButton :label="t('notation.transposeUp')" size="sm" class="size-6" :disabled="transpose >= 7" @click="transpose++"><Plus class="size-3.5" /></IconButton>
        </div>

        <select v-model="selected" class="ml-auto rounded-md border border-stone-300 px-2 py-1 text-xs dark:border-stone-700 dark:bg-stone-800">
          <option value="">{{ t("notation.fullScore") }}</option>
          <option v-for="(p, i) in parts" :key="p.id" :value="String(i)">{{ p.name }}</option>
        </select>
      </div>

      <!-- Seek bar -->
      <input
        type="range"
        min="0"
        :max="player.durationMs.value || 1"
        step="10"
        :value="player.positionMs.value"
        class="w-full"
        :aria-label="t('notation.seek')"
        @input="player.seek(+($event.target as HTMLInputElement).value)"
      />
    </div>

    <!-- Per-voice mix -->
    <div v-if="status === 'ready' && player.voices.length > 1" class="flex flex-wrap gap-2 overflow-x-auto border-b border-stone-200 p-2 dark:border-stone-800">
      <div v-for="(v, i) in player.voices" :key="i" class="flex items-center gap-1 rounded-md border border-stone-200 px-2 py-1 text-xs transition-opacity dark:border-stone-700" :class="silenced(v) ? 'opacity-40' : ''">
        <span class="font-medium">{{ v.name }}</span>
        <button type="button" class="rounded p-1" :class="v.solo ? 'bg-brand-600 text-white' : 'hover:bg-stone-100 dark:hover:bg-stone-800'" :title="t('notation.solo')" :aria-label="t('notation.solo')" :aria-pressed="v.solo" @click="toggleSolo(v)"><Headphones class="size-3.5" /></button>
        <button type="button" class="rounded p-1" :class="v.mute ? 'bg-red-600 text-white' : 'hover:bg-stone-100 dark:hover:bg-stone-800'" :title="t('notation.mute')" :aria-label="t('notation.mute')" :aria-pressed="v.mute" @click="toggleMute(v)"><VolumeX class="size-3.5" /></button>
      </div>
    </div>

    <!-- Score -->
    <div ref="scroller" class="np-svg max-h-[70vh] overflow-auto bg-white p-2 dark:bg-stone-50">
      <p v-if="status === 'loading'" class="p-6 text-center text-sm text-stone-400">{{ t("notation.rendering") }}</p>
      <p v-else-if="status === 'error'" class="p-6 text-center text-sm text-stone-400">{{ t("notation.error") }}</p>
      <div v-show="status === 'ready'" ref="wrapper" class="cursor-pointer [&_svg]:h-auto [&_svg]:max-w-full" @click="onScoreClick" />
    </div>
  </div>
</template>

<style>
/* v-html SVG isn't scoped; key the highlight off a wrapper class. */
.np-svg .np-on,
.np-svg .np-on * {
  fill: var(--brand-600);
  stroke: var(--brand-600);
}
</style>
