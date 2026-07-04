<script setup lang="ts">
/**
 * Builds a Catholic biblical citation in the canonical stored format:
 *   [Cf. ]<Abbr> <locus>[; <Abbr> <locus>]*   e.g. "Cf. Mt 5,3-12; Lc 6,20-23"
 * The "Cf." checkbox flags a non-exact reference. References are added one book +
 * locus at a time and shown as chips; v-model is the assembled string.
 */
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { X, Plus } from "lucide-vue-next";
import type { BibleBook } from "@/types";
import BaseButton from "./BaseButton.vue";

const props = withDefaults(defineProps<{ modelValue: string; books?: BibleBook[] }>(), { books: () => [] });
const emit = defineEmits<{ (e: "update:modelValue", v: string): void }>();
const { t } = useI18n();

const fieldClass =
  "rounded-md border border-stone-300 px-3 py-2 text-sm focus:border-brand-500 dark:border-stone-700 dark:bg-stone-800";

const cf = ref(false);
const refs = ref<string[]>([]);
const book = ref("");
const locus = ref("");

const LOCUS_RE = /^[0-9]+(?:[.,\-–][0-9]+)*$/;
const canAdd = computed(() => !!book.value && LOCUS_RE.test(locus.value.trim()));

function serialize(): string {
  return (cf.value ? "Cf. " : "") + refs.value.join("; ");
}

// Parse the incoming value into local state (skip our own echoed updates).
watch(
  () => props.modelValue,
  (v) => {
    if (v === serialize()) return;
    const s = (v ?? "").trim();
    cf.value = /^Cf\.\s+/i.test(s);
    const body = s.replace(/^Cf\.\s+/i, "");
    refs.value = body ? body.split(/;\s*/).map((x) => x.trim()).filter(Boolean) : [];
  },
  { immediate: true },
);

function update() {
  emit("update:modelValue", serialize());
}
function addRef() {
  if (!canAdd.value) return;
  refs.value.push(`${book.value} ${locus.value.trim()}`);
  book.value = "";
  locus.value = "";
  update();
}
function removeRef(i: number) {
  refs.value.splice(i, 1);
  update();
}
watch(cf, update);
</script>

<template>
  <div class="space-y-2">
    <label class="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
      <input v-model="cf" type="checkbox" class="size-4 accent-brand-600" />
      {{ t("piece.referenceNotExact") }}
    </label>

    <div v-if="refs.length" class="flex flex-wrap gap-1.5">
      <span
        v-for="(r, i) in refs"
        :key="i"
        class="inline-flex items-center gap-1 rounded bg-brand-50 py-0.5 pl-2 pr-1 text-xs font-medium text-brand-700 dark:bg-brand-950 dark:text-brand-300"
      >
        {{ r }}
        <button type="button" :aria-label="`remove ${r}`" class="rounded p-0.5 hover:bg-brand-100 dark:hover:bg-brand-900" @click="removeRef(i)">
          <X class="size-3" />
        </button>
      </span>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <select v-model="book" :class="[fieldClass, 'max-w-52']">
        <option value="">{{ t("piece.selectBook") }}</option>
        <option v-for="b in books" :key="b.abbr" :value="b.abbr">{{ b.abbr }} — {{ b.name }}</option>
      </select>
      <input
        v-model="locus"
        :placeholder="t('piece.chapterVerse')"
        class="w-32"
        :class="fieldClass"
        @keydown.enter.prevent="addRef"
      />
      <BaseButton variant="secondary" size="sm" :disabled="!canAdd" @click="addRef">
        <Plus class="size-4" /> {{ t("piece.addReference") }}
      </BaseButton>
    </div>

    <p v-if="refs.length" class="text-xs text-stone-400">{{ serialize() }}</p>
  </div>
</template>
