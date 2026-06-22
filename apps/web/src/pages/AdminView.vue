<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { listInvites, createInvite, deleteInvite, listUsers, type AdminUser } from "@/api/admin";
import type { Invite } from "@/types";

const { t } = useI18n();

const invites = ref<Invite[]>([]);
const users = ref<AdminUser[]>([]);
const email = ref("");
const role = ref<"admin" | "member">("member");
const busy = ref(false);
const copied = ref<string | null>(null);

async function load() {
  [invites.value, users.value] = await Promise.all([listInvites(), listUsers()]);
}
onMounted(load);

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
  await navigator.clipboard.writeText(link);
  copied.value = link;
  setTimeout(() => (copied.value = null), 1500);
}

const status = (i: Invite) =>
  i.usedAt ? "✓" : i.expiresAt && new Date(i.expiresAt) < new Date() ? "⏳" : "•";
</script>

<template>
  <div>
    <h1 class="mb-5 text-xl font-bold">{{ t("admin.title") }}</h1>

    <!-- Invites -->
    <section class="mb-8">
      <h2 class="mb-3 text-lg font-semibold">{{ t("admin.invites") }}</h2>

      <div class="mb-4 flex flex-wrap gap-2">
        <input
          v-model="email"
          type="email"
          :placeholder="`${t('auth.email')} (${t('common.optional')})`"
          class="min-w-56 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <select v-model="role" class="rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
          <option value="member">{{ t("admin.roleMember") }}</option>
          <option value="admin">{{ t("admin.roleAdmin") }}</option>
        </select>
        <button type="button" :disabled="busy" class="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50" @click="create">
          {{ t("admin.createInvite") }}
        </button>
      </div>

      <ul class="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        <li v-for="i in invites" :key="i.id" class="flex items-center gap-2 px-3 py-2 text-sm">
          <span class="w-4 text-center text-slate-400" :title="i.usedAt ? 'used' : 'open'">{{ status(i) }}</span>
          <span class="w-16 text-xs text-slate-500">{{ t(i.role === "admin" ? "admin.roleAdmin" : "admin.roleMember") }}</span>
          <button type="button" class="flex-1 truncate text-left text-indigo-600 hover:underline" :title="i.link" @click="copy(i.link)">
            {{ copied === i.link ? t("share.copied") : i.email || i.link }}
          </button>
          <button type="button" class="text-red-600 hover:underline" @click="revoke(i.id)">✕</button>
        </li>
        <li v-if="invites.length === 0" class="px-3 py-3 text-sm text-slate-400">—</li>
      </ul>
    </section>

    <!-- Users -->
    <section>
      <h2 class="mb-3 text-lg font-semibold">{{ t("admin.users") }}</h2>
      <ul class="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        <li v-for="u in users" :key="u.id" class="flex items-center gap-3 px-3 py-2 text-sm">
          <span class="font-medium">{{ u.name }}</span>
          <span class="text-slate-500">{{ u.email }}</span>
          <span class="ml-auto rounded bg-slate-100 px-1.5 py-0.5 text-xs dark:bg-slate-800">
            {{ t(u.role === "admin" ? "admin.roleAdmin" : "admin.roleMember") }}
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
