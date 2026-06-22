<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, RouterView, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "./stores/auth";
import LangSwitcher from "./components/LangSwitcher.vue";

const { t } = useI18n();
const auth = useAuthStore();
const router = useRouter();

const showChrome = computed(() => !!auth.user);

async function onLogout() {
  await auth.logout();
  router.push({ name: "login" });
}
</script>

<template>
  <div class="min-h-screen">
    <header v-if="showChrome" class="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div class="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3">
        <RouterLink :to="{ name: 'library' }" class="text-lg font-bold text-indigo-600">
          {{ t("app.name") }}
        </RouterLink>
        <nav class="flex items-center gap-3 text-sm">
          <RouterLink :to="{ name: 'library' }" class="hover:underline">{{ t("nav.library") }}</RouterLink>
          <RouterLink :to="{ name: 'piece-new' }" class="hover:underline">{{ t("nav.newPiece") }}</RouterLink>
          <RouterLink v-if="auth.isAdmin" :to="{ name: 'admin' }" class="hover:underline">{{ t("nav.admin") }}</RouterLink>
        </nav>
        <div class="ml-auto flex items-center gap-3">
          <LangSwitcher />
          <button type="button" class="text-sm hover:underline" @click="onLogout">{{ t("nav.logout") }}</button>
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-5xl px-4 py-6">
      <RouterView />
    </main>
  </div>
</template>
