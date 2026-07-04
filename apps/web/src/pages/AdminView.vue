<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { Download, Database } from "lucide-vue-next";
import type { AssetKind } from "@/types";
import {
  listInvites,
  createInvite,
  deleteInvite,
  listUsers,
  getStorage,
  importDatabase,
  exportUrl,
  listAliases,
  saveAlias,
  removeAlias,
  type AdminUser,
  type StorageStats,
  type PartAlias,
} from "@/api/admin";
import { formatBytes } from "@/api/assets";
import { copyText } from "@/lib/clipboard";
import { ApiError } from "@/api/client";
import { useNotifications } from "@/stores/notifications";
import { confirm } from "@/composables/useConfirm";
import type { Invite } from "@/types";
import BaseButton from "@/components/ui/BaseButton.vue";
import UploadButton from "@/components/UploadButton.vue";
import SkeletonBlock from "@/components/ui/SkeletonBlock.vue";

const { t } = useI18n();
const notify = useNotifications();

const invites = ref<Invite[]>([]);
const users = ref<AdminUser[]>([]);
const email = ref("");
const role = ref<"admin" | "member">("member");
const busy = ref(false);
const copied = ref<string | null>(null);

const msg = (e: unknown) => (e instanceof ApiError ? t(e.code) : t("errors.generic"));

// --- Storage / database maintenance ---
const stats = ref<StorageStats | null>(null);
const loadingStats = ref(true);
const importing = ref(false);

async function loadStats() {
  loadingStats.value = true;
  try {
    stats.value = await getStorage();
  } catch (e) {
    notify.error(msg(e));
  } finally {
    loadingStats.value = false;
  }
}

// --- Storage breakdown chart (pure CSS, no chart lib) ---
// Fixed colours, independent of the user-chosen brand accent.
const KIND_COLOR: Record<AssetKind, string> = {
  pdf: "bg-sky-500",
  audio: "bg-amber-500",
  musicxml: "bg-rose-500",
  other: "bg-stone-400",
};
const DB_COLOR = "bg-indigo-400";

const totalBytes = computed(() => (stats.value ? stats.value.dbBytes + stats.value.uploadsBytes : 0));
/** Width as a % of total disk usage; min 2% so tiny slices stay visible. */
function widthOf(bytes: number): string {
  if (totalBytes.value === 0) return "0%";
  return `${Math.max(2, (bytes / totalBytes.value) * 100)}%`;
}

/** Poll /health until the server is back after an import-triggered restart. */
async function waitForHealth(timeoutMs = 60_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  await new Promise((r) => setTimeout(r, 1500)); // let it exit first
  while (Date.now() < deadline) {
    try {
      if ((await fetch("/api/health", { cache: "no-store" })).ok) return true;
    } catch {
      /* server is down mid-restart */
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

async function onImport(file: File) {
  const ok = await confirm({
    title: t("settings.importConfirmTitle"),
    message: t("settings.importConfirmBody"),
    danger: true,
    confirmLabel: t("settings.import"),
  });
  if (!ok) return;

  importing.value = true;
  try {
    await importDatabase(file);
    notify.info(t("settings.restarting"));
    if (await waitForHealth()) {
      notify.success(t("settings.importDone"));
      window.location.assign("/");
    } else {
      notify.error(t("settings.restartTimeout"));
    }
  } catch (e) {
    notify.error(msg(e));
  } finally {
    importing.value = false;
  }
}

// --- Part-name aliases (canonical voices) ---
const aliases = ref<PartAlias[]>([]);
const newAlias = ref("");
const newCanonical = ref("");
// Group aliases under their canonical voice for display.
const aliasGroups = computed(() => {
  const m = new Map<string, string[]>();
  for (const a of aliases.value) (m.get(a.canonical) ?? m.set(a.canonical, []).get(a.canonical)!).push(a.alias);
  return [...m.entries()].map(([canonical, names]) => ({ canonical, names })).sort((a, b) => a.canonical.localeCompare(b.canonical));
});

async function addAlias() {
  const alias = newAlias.value.trim();
  const canonical = newCanonical.value.trim();
  if (!alias || !canonical) return;
  try {
    await saveAlias({ alias, canonical });
    newAlias.value = "";
    newCanonical.value = "";
    aliases.value = await listAliases();
  } catch (e) {
    notify.error(msg(e));
  }
}
async function delAlias(alias: string) {
  try {
    await removeAlias(alias);
    aliases.value = aliases.value.filter((a) => a.alias !== alias);
  } catch (e) {
    notify.error(msg(e));
  }
}

async function load() {
  [invites.value, users.value, aliases.value] = await Promise.all([listInvites(), listUsers(), listAliases()]);
}
onMounted(() => {
  load();
  loadStats();
});

async function create() {
  busy.value = true;
  try {
    const invite = await createInvite({ role: role.value, email: email.value || undefined });
    invites.value.unshift(invite);
    email.value = "";
  } finally {
    busy.value = false;
  }
}

async function revoke(id: string) {
  await deleteInvite(id);
  invites.value = invites.value.filter((i) => i.id !== id);
}

async function copy(link: string) {
  await copyText(link);
  copied.value = link;
  setTimeout(() => (copied.value = null), 1500);
}

const status = (i: Invite) =>
  i.usedAt ? "✓" : i.expiresAt && new Date(i.expiresAt) < new Date() ? "⏳" : "•";
</script>

<template>
  <div>
    <h1 class="mb-5 text-xl font-bold">{{ t("admin.title") }}</h1>

    <!-- Storage -->
    <section class="mb-8">
      <h2 class="mb-3 flex items-center gap-2 text-lg font-semibold"><Database class="size-4" /> {{ t("admin.storage") }}</h2>

      <div class="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <template v-if="loadingStats">
          <SkeletonBlock v-for="n in 4" :key="n" height="3.5rem" rounded="rounded-lg" />
        </template>
        <template v-else-if="stats">
          <div class="rounded-lg bg-stone-50 p-3 dark:bg-stone-800/50">
            <p class="text-xs text-stone-500">{{ t("settings.statDb") }}</p>
            <p class="font-semibold">{{ formatBytes(stats.dbBytes) }}</p>
          </div>
          <div class="rounded-lg bg-stone-50 p-3 dark:bg-stone-800/50">
            <p class="text-xs text-stone-500">{{ t("settings.statFiles") }}</p>
            <p class="font-semibold">{{ formatBytes(stats.uploadsBytes) }}</p>
          </div>
          <div class="rounded-lg bg-stone-50 p-3 dark:bg-stone-800/50">
            <p class="text-xs text-stone-500">{{ t("settings.statPieces") }}</p>
            <p class="font-semibold">{{ stats.pieceCount }}</p>
          </div>
          <div class="rounded-lg bg-stone-50 p-3 dark:bg-stone-800/50">
            <p class="text-xs text-stone-500">{{ t("settings.statAssets") }}</p>
            <p class="font-semibold">{{ stats.assetCount }}</p>
          </div>
        </template>
      </div>

      <div v-if="stats" class="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <!-- Usage by asset kind: stacked bar + legend -->
        <div>
          <h3 class="mb-2 text-sm font-medium text-stone-500">{{ t("admin.byKind") }}</h3>
          <div class="flex h-3 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
            <div class="h-full" :class="DB_COLOR" :style="{ width: widthOf(stats.dbBytes) }" :title="`${t('settings.statDb')} · ${formatBytes(stats.dbBytes)}`" />
            <div
              v-for="row in stats.byKind"
              :key="row.kind"
              class="h-full"
              :class="KIND_COLOR[row.kind]"
              :style="{ width: widthOf(row.bytes) }"
              :title="`${t(`asset.kind.${row.kind}`)} · ${formatBytes(row.bytes)}`"
            />
          </div>
          <ul class="mt-3 space-y-1.5 text-xs">
            <li class="flex items-center gap-2">
              <span class="size-2.5 shrink-0 rounded-full" :class="DB_COLOR" />
              <span class="flex-1">{{ t("settings.statDb") }}</span>
              <span class="font-medium tabular-nums">{{ formatBytes(stats.dbBytes) }}</span>
            </li>
            <li v-for="row in stats.byKind" :key="row.kind" class="flex items-center gap-2">
              <span class="size-2.5 shrink-0 rounded-full" :class="KIND_COLOR[row.kind]" />
              <span class="flex-1 truncate">{{ t(`asset.kind.${row.kind}`) }}</span>
              <span class="tabular-nums text-stone-500">{{ row.count }}</span>
              <span class="w-16 text-right font-medium tabular-nums">{{ formatBytes(row.bytes) }}</span>
            </li>
          </ul>
        </div>

        <!-- Largest pieces -->
        <div>
          <h3 class="mb-2 text-sm font-medium text-stone-500">{{ t("admin.largestPieces") }}</h3>
          <table class="w-full text-sm">
            <tbody class="divide-y divide-stone-200 dark:divide-stone-800">
              <tr v-for="p in stats.largestPieces" :key="p.id">
                <td class="py-1.5">
                  <RouterLink :to="{ name: 'piece', params: { id: p.id } }" class="text-brand-600 hover:underline">{{ p.title }}</RouterLink>
                </td>
                <td class="py-1.5 text-right font-medium tabular-nums">{{ formatBytes(p.bytes) }}</td>
              </tr>
              <tr v-if="stats.largestPieces.length === 0"><td class="py-1.5 text-stone-400">—</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Backup export / import -->
      <p class="mb-3 text-sm text-stone-500">{{ t("settings.databaseHint") }}</p>
      <div class="flex flex-wrap items-center gap-3">
        <BaseButton variant="secondary" :href="exportUrl" download>
          <Download class="size-4" /> {{ t("settings.export") }}
        </BaseButton>
        <UploadButton
          :label="importing ? t('settings.restarting') : t('settings.import')"
          accept=".tar.gz,.tgz,application/gzip"
          :busy="importing"
          @select="onImport"
        />
      </div>
      <p class="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
        {{ t("settings.importWarning") }}
      </p>
    </section>

    <!-- Part-name aliases -->
    <section class="mb-8">
      <h2 class="mb-1 text-lg font-semibold">{{ t("admin.aliases") }}</h2>
      <p class="mb-3 text-sm text-stone-500">{{ t("admin.aliasesHint") }}</p>

      <div class="mb-4 flex flex-wrap gap-2">
        <input
          v-model="newAlias"
          :placeholder="t('admin.aliasName')"
          class="min-w-44 flex-1 rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800"
          @keyup.enter="addAlias"
        />
        <span class="self-center text-stone-400">→</span>
        <input
          v-model="newCanonical"
          :placeholder="t('admin.aliasCanonical')"
          class="min-w-44 flex-1 rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800"
          @keyup.enter="addAlias"
        />
        <button type="button" :disabled="!newAlias.trim() || !newCanonical.trim()" class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50" @click="addAlias">
          {{ t("common.save") }}
        </button>
      </div>

      <ul v-if="aliasGroups.length" class="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
        <li v-for="g in aliasGroups" :key="g.canonical" class="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
          <span class="font-medium">{{ g.canonical }}</span>
          <span class="text-stone-400">←</span>
          <span v-for="a in g.names" :key="a" class="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5 text-xs dark:bg-stone-800">
            {{ a }}
            <button type="button" class="text-stone-400 hover:text-red-600" :aria-label="t('common.delete')" @click="delAlias(a)">✕</button>
          </span>
        </li>
      </ul>
      <p v-else class="rounded-lg border border-dashed border-stone-300 px-3 py-3 text-sm text-stone-400 dark:border-stone-700">{{ t("admin.aliasesEmpty") }}</p>
    </section>

    <!-- Invites -->
    <section class="mb-8">
      <h2 class="mb-3 text-lg font-semibold">{{ t("admin.invites") }}</h2>

      <div class="mb-4 flex flex-wrap gap-2">
        <input
          v-model="email"
          type="email"
          :placeholder="`${t('auth.email')} (${t('common.optional')})`"
          class="min-w-56 flex-1 rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800"
        />
        <select v-model="role" class="rounded-md border border-stone-300 px-3 py-2 text-sm dark:border-stone-700 dark:bg-stone-800">
          <option value="member">{{ t("admin.roleMember") }}</option>
          <option value="admin">{{ t("admin.roleAdmin") }}</option>
        </select>
        <button type="button" :disabled="busy" class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50" @click="create">
          {{ t("admin.createInvite") }}
        </button>
      </div>

      <ul class="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
        <li v-for="i in invites" :key="i.id" class="flex items-center gap-2 px-3 py-2 text-sm">
          <span class="w-4 text-center text-stone-400" :title="i.usedAt ? 'used' : 'open'">{{ status(i) }}</span>
          <span class="w-16 text-xs text-stone-500">{{ t(i.role === "admin" ? "admin.roleAdmin" : "admin.roleMember") }}</span>
          <button type="button" class="flex-1 truncate text-left text-brand-600 hover:underline" :title="i.link" @click="copy(i.link)">
            {{ copied === i.link ? t("share.copied") : i.email || i.link }}
          </button>
          <button type="button" class="text-red-600 hover:underline" @click="revoke(i.id)">✕</button>
        </li>
        <li v-if="invites.length === 0" class="px-3 py-3 text-sm text-stone-400">—</li>
      </ul>
    </section>

    <!-- Users -->
    <section>
      <h2 class="mb-3 text-lg font-semibold">{{ t("admin.users") }}</h2>
      <ul class="divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
        <li v-for="u in users" :key="u.id" class="flex items-center gap-3 px-3 py-2 text-sm">
          <span class="font-medium">{{ u.name }}</span>
          <span class="text-stone-500">{{ u.email }}</span>
          <span class="ml-auto rounded bg-stone-100 px-1.5 py-0.5 text-xs dark:bg-stone-800">
            {{ t(u.role === "admin" ? "admin.roleAdmin" : "admin.roleMember") }}
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
