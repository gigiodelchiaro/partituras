<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { Copy, Check, ExternalLink, X, Lock, QrCode } from "lucide-vue-next";
import QRCodeLib from "qrcode";
import { createShare, listShares, revokeShare } from "@/api/shares";
import { copyText } from "@/lib/clipboard";
import { confirm } from "@/composables/useConfirm";
import { useClickOutside } from "@/composables/useClickOutside";
import type { ShareLink, ShareTargetType } from "@/types";
import BaseButton from "@/components/ui/BaseButton.vue";
import IconButton from "@/components/ui/IconButton.vue";

const props = defineProps<{ type: ShareTargetType; id: string }>();
const { t } = useI18n();

const root = ref<HTMLElement | null>(null);
const open = ref(false);
const shares = ref<ShareLink[]>([]);
const password = ref("");
const expiresInDays = ref<number | "">("");
const busy = ref(false);
const copied = ref<string | null>(null);

useClickOutside(root, () => (open.value = false), open);

async function toggle() {
  open.value = !open.value;
  if (open.value) shares.value = await listShares(props.type, props.id);
}

async function create() {
  busy.value = true;
  try {
    const share = await createShare(props.type, props.id, {
      ...(password.value ? { password: password.value } : {}),
      ...(expiresInDays.value ? { expiresInDays: expiresInDays.value } : {}),
    });
    shares.value.unshift(share);
    password.value = "";
    expiresInDays.value = "";
  } finally {
    busy.value = false;
  }
}

async function revoke(id: string) {
  if (!(await confirm({ title: t("share.revokeConfirm"), danger: true, confirmLabel: t("common.delete") }))) return;
  await revokeShare(id);
  shares.value = shares.value.filter((s) => s.id !== id);
}

async function copy(url: string) {
  await copyText(url);
  copied.value = url;
  setTimeout(() => (copied.value = null), 1500);
}

// QR per link: members scan it to open the score on their phones.
const qrFor = ref<string | null>(null);
const qrData = ref("");
async function toggleQr(url: string) {
  if (qrFor.value === url) return void (qrFor.value = null);
  qrData.value = await QRCodeLib.toDataURL(url, { margin: 1, width: 200 });
  qrFor.value = url;
}

/** Days remaining, or "expired", or null when the link never expires. */
function expiry(s: ShareLink): { label: string; expired: boolean } | null {
  if (!s.expiresAt) return null;
  const ms = new Date(s.expiresAt).getTime() - Date.now();
  if (ms <= 0) return { label: t("share.expired"), expired: true };
  return { label: t("share.expiresLabel", { n: Math.ceil(ms / 86_400_000) }), expired: false };
}
</script>

<template>
  <div ref="root" class="relative">
    <BaseButton variant="secondary" size="sm" @click="toggle">{{ t("share.title") }}</BaseButton>

    <div v-if="open" class="absolute right-0 z-10 mt-2 w-80 rounded-xl border border-stone-200 bg-white p-4 shadow-lg dark:border-stone-800 dark:bg-stone-900">
      <div class="space-y-2">
        <input
          v-model="password"
          type="text"
          :placeholder="t('share.password')"
          class="w-full rounded-md border border-stone-300 px-2 py-1.5 text-sm dark:border-stone-700 dark:bg-stone-800"
        />
        <div class="flex gap-2">
          <select v-model="expiresInDays" class="flex-1 rounded-md border border-stone-300 px-2 py-1.5 text-sm dark:border-stone-700 dark:bg-stone-800">
            <option value="">{{ t("share.expiresNever") }}</option>
            <option :value="7">{{ t("share.expiresInDays", { n: 7 }) }}</option>
            <option :value="30">{{ t("share.expiresInDays", { n: 30 }) }}</option>
            <option :value="90">{{ t("share.expiresInDays", { n: 90 }) }}</option>
          </select>
          <BaseButton size="sm" :loading="busy" @click="create">{{ t("share.create") }}</BaseButton>
        </div>
      </div>

      <ul class="mt-3 space-y-2 border-t border-stone-200 pt-3 dark:border-stone-800">
        <li v-for="s in shares" :key="s.id" class="text-sm">
          <div class="flex items-center gap-1">
            <span class="flex-1 truncate text-stone-700 dark:text-stone-200" :title="s.url">{{ s.url }}</span>
            <IconButton :label="copied === s.url ? t('share.copied') : t('share.copy')" size="sm" @click="copy(s.url)">
              <Check v-if="copied === s.url" class="size-4 text-emerald-600" />
              <Copy v-else class="size-4" />
            </IconButton>
            <a
              :href="s.url"
              target="_blank"
              rel="noopener"
              :title="t('share.open')"
              :aria-label="t('share.open')"
              class="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            >
              <ExternalLink class="size-4" />
            </a>
            <IconButton :label="t('share.qr')" size="sm" @click="toggleQr(s.url)"><QrCode class="size-4" /></IconButton>
            <IconButton :label="t('common.delete')" variant="danger" size="sm" @click="revoke(s.id)"><X class="size-4" /></IconButton>
          </div>
          <div v-if="s.hasPassword || expiry(s)" class="mt-0.5 flex items-center gap-2 pl-1 text-xs text-stone-500">
            <span v-if="s.hasPassword" class="inline-flex items-center gap-1"><Lock class="size-3" /> {{ t("share.password") }}</span>
            <span v-if="expiry(s)" :class="expiry(s)!.expired ? 'text-red-500' : ''">{{ expiry(s)!.label }}</span>
          </div>
          <img v-if="qrFor === s.url" :src="qrData" :alt="t('share.qr')" class="mt-2 rounded-md border border-stone-200 dark:border-stone-700" />
        </li>
        <li v-if="shares.length === 0" class="text-sm text-stone-500">—</li>
      </ul>
    </div>
  </div>
</template>
