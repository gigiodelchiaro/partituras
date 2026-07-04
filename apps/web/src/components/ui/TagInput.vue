<script setup lang="ts">
/**
 * Tag combobox: selected tags as removable chips, free typing to add new ones,
 * and an autocomplete dropdown of existing tags for easy reuse. Arrow keys move
 * a highlighted option; Enter commits it (or the visible "Create «foo»" row when
 * nothing matches). Emits the tag list via v-model.
 */
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { X } from "lucide-vue-next";
import type { TagCount } from "@/types";

const { t } = useI18n();

const props = withDefaults(
  defineProps<{ modelValue: string[]; suggestions?: TagCount[]; placeholder?: string }>(),
  { suggestions: () => [] },
);
const emit = defineEmits<{ (e: "update:modelValue", value: string[]): void }>();

const input = ref("");
const focused = ref(false);
const root = ref<HTMLElement>();
const activeIndex = ref(0);

const matches = computed(() => {
  const q = input.value.trim().toLowerCase();
  return props.suggestions
    .filter((s) => !props.modelValue.includes(s.name) && (!q || s.name.toLowerCase().includes(q)))
    .slice(0, 8);
});

// Whether the typed text already exists (as a suggestion or an added chip), so
// we don't offer to "create" a duplicate.
const exactMatch = computed(() => {
  const q = input.value.trim().toLowerCase();
  return (
    !!q &&
    (props.suggestions.some((s) => s.name.toLowerCase() === q) ||
      props.modelValue.some((t) => t.toLowerCase() === q))
  );
});

interface Opt {
  value: string;
  count?: number;
  create: boolean;
}
const options = computed<Opt[]>(() => {
  const opts: Opt[] = matches.value.map((s) => ({ value: s.name, count: s.count, create: false }));
  if (input.value.trim() && !exactMatch.value) opts.push({ value: input.value.trim(), create: true });
  return opts;
});
const open = computed(() => focused.value && options.value.length > 0);

// Reset the highlight whenever the option list changes under it.
watch(options, () => (activeIndex.value = 0));

function addTag(raw: string) {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name && !props.modelValue.includes(name)) emit("update:modelValue", [...props.modelValue, name]);
  input.value = "";
}

function removeTag(name: string) {
  emit("update:modelValue", props.modelValue.filter((t) => t !== name));
}

function move(delta: number) {
  if (!options.value.length) return;
  activeIndex.value = (activeIndex.value + delta + options.value.length) % options.value.length;
}

function commit() {
  const opt = options.value[activeIndex.value];
  if (opt) addTag(opt.value);
  else if (input.value.trim()) addTag(input.value);
}

function onKeydown(e: KeyboardEvent) {
  switch (e.key) {
    case "Enter":
    case ",":
      e.preventDefault();
      commit();
      break;
    case "ArrowDown":
      e.preventDefault();
      move(1);
      break;
    case "ArrowUp":
      e.preventDefault();
      move(-1);
      break;
    case "Backspace":
      if (!input.value && props.modelValue.length) removeTag(props.modelValue[props.modelValue.length - 1]!);
      break;
  }
}

function onBlur() {
  focused.value = false;
  if (input.value.trim()) addTag(input.value); // don't lose an unconfirmed tag
}
</script>

<template>
  <div ref="root" class="relative">
    <div
      class="flex flex-wrap items-center gap-1.5 rounded-md border border-stone-300 px-2 py-1.5 focus-within:border-brand-500 dark:border-stone-700 dark:bg-stone-800"
      @click="($refs.field as HTMLInputElement)?.focus()"
    >
      <span
        v-for="tag in modelValue"
        :key="tag"
        class="inline-flex items-center gap-1 rounded bg-brand-50 py-0.5 pl-2 pr-1 text-xs font-medium text-brand-700 dark:bg-brand-950 dark:text-brand-300"
      >
        {{ tag }}
        <button
          type="button"
          :aria-label="`remove ${tag}`"
          class="rounded p-0.5 hover:bg-brand-100 dark:hover:bg-brand-900"
          @click.stop="removeTag(tag)"
        >
          <X class="size-3" />
        </button>
      </span>
      <input
        ref="field"
        v-model="input"
        type="text"
        :placeholder="modelValue.length ? '' : placeholder"
        role="combobox"
        :aria-expanded="open"
        class="min-w-24 flex-1 bg-transparent py-0.5 text-sm outline-none"
        @focus="focused = true"
        @blur="onBlur"
        @keydown="onKeydown"
      />
    </div>

    <ul
      v-if="open"
      role="listbox"
      class="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-stone-200 bg-white py-1 shadow-lg dark:border-stone-700 dark:bg-stone-800"
    >
      <li
        v-for="(opt, i) in options"
        :key="(opt.create ? 'create:' : 'tag:') + opt.value"
        role="option"
        :aria-selected="i === activeIndex"
        class="flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm"
        :class="i === activeIndex ? 'bg-stone-100 dark:bg-stone-700' : ''"
        @mousedown.prevent="addTag(opt.value)"
        @mouseenter="activeIndex = i"
      >
        <span v-if="opt.create" class="flex items-center gap-1.5 text-stone-400">
          {{ t("tagInput.create") }}
          <span class="rounded bg-brand-50 px-1.5 py-0.5 font-medium text-brand-700 dark:bg-brand-950 dark:text-brand-300">
            {{ opt.value }}
          </span>
        </span>
        <template v-else>
          <span>{{ opt.value }}</span>
          <span class="text-xs text-stone-400">{{ opt.count }}</span>
        </template>
      </li>
    </ul>
  </div>
</template>
