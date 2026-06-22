<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { createShare, listShares, revokeShare } from "@/api/shares";
import type { ShareLink } from "@/types";

const props = defineProps<{ pieceId: string }>();
const { t } = useI18n();

const open = ref(false);
const shares = ref<ShareLink[]>([]);
const password = ref("");
const busy = ref(false);
const copied = ref<string | null>(null);

async function toggle() {
  open.value = !open.value;
  if (open.value) shares.value = await listShares(props.pieceId);
}

async function create() {
  busy.value = true;
  try {
    const share = await createShare(props.pieceId, password.value ? { password: password.value } : {});
    shares.value.unshift(share);
    password.value = "";
  } finally {
    busy.value = false;
  }
}

async function revoke(id: string) {
  await revokeShare(id);
  shares.value = shares.value.filter((s) => s.id !== id);
}

async function copy(url: string) {
  await navigator.clipboard.writeText(url);
  copied.value = url;
  setTimeout(() => (copied.value = null), 1500);
}
</script>

<template>
  <div class="relative">
    <button type="button" class="rounded-md border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700" @click="toggle">
      {{ t("share.title") }}
    </button>

    <div v-if="open" class="absolute right-0 z-10 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-slate-800 dark:bg-slate-900">
      <div class="mb-3 flex gap-2">
        <input
          v-model="password"
          type="text"
          :placeholder="t('share.password')"
          class="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <button type="button" :disabled="busy" class="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50" @click="create">
          {{ t("share.create") }}
        </button>
      </div>

      <ul class="space-y-2">
        <li v-for="s in shares" :key="s.id" class="flex items-center gap-2 text-sm">
          <button type="button" class="flex-1 truncate text-left text-indigo-600 hover:underline" :title="s.url" @click="copy(s.url)">
            {{ copied === s.url ? t("share.copied") : s.url }}
          </button>
          <span v-if="s.hasPassword" :title="t('share.password')">🔒</span>
          <button type="button" class="text-red-600 hover:underline" @click="revoke(s.id)">✕</button>
        </li>
        <li v-if="shares.length === 0" class="text-sm text-slate-400">—</li>
      </ul>
    </div>
  </div>
</template>
