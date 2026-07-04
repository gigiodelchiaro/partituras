<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, RouterView, useRouter, useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { Library, Plus, Shield, Settings, LogOut, Music4, ListMusic } from "lucide-vue-next";
import { useAuthStore } from "./stores/auth";
import { useNotifications } from "./stores/notifications";
import ToastHost from "./components/ui/ToastHost.vue";
import ConfirmDialog from "./components/ui/ConfirmDialog.vue";
import IconButton from "./components/ui/IconButton.vue";
import BaseButton from "./components/ui/BaseButton.vue";

const { t } = useI18n();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const notify = useNotifications();

const showChrome = computed(() => !!auth.user && route.name !== "share");

async function onLogout() {
  await auth.logout();
  notify.info(t("auth.loggedOut"));
  router.push({ name: "login" });
}
</script>

<template>
  <div class="min-h-screen">
    <header
      v-if="showChrome"
      class="sticky top-0 z-40 border-b border-stone-200 bg-white/85 backdrop-blur dark:border-stone-800 dark:bg-stone-900/85"
    >
      <div class="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5 sm:gap-4">
        <RouterLink :to="{ name: 'library' }" class="flex items-center gap-2 text-lg font-bold text-brand-600 dark:text-brand-400">
          <Music4 class="size-5" />
          <span class="hidden sm:inline">{{ t("app.name") }}</span>
        </RouterLink>

        <nav class="flex items-center gap-1 text-sm">
          <RouterLink
            :to="{ name: 'library' }"
            class="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            active-class="bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white"
          >
            <Library class="size-4" /> <span class="hidden sm:inline">{{ t("nav.library") }}</span>
          </RouterLink>
          <RouterLink
            :to="{ name: 'playlists' }"
            class="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            active-class="bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white"
          >
            <ListMusic class="size-4" /> <span class="hidden sm:inline">{{ t("nav.playlists") }}</span>
          </RouterLink>
          <RouterLink
            v-if="auth.isAdmin"
            :to="{ name: 'admin' }"
            class="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            active-class="bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white"
          >
            <Shield class="size-4" /> <span class="hidden sm:inline">{{ t("nav.admin") }}</span>
          </RouterLink>
        </nav>

        <!-- Primary create action: accent-coloured and set apart from the nav links. -->
        <div class="ml-auto flex items-center gap-2">
          <BaseButton size="sm" :to="{ name: 'piece-new' }">
            <Plus class="size-4" /> <span class="hidden sm:inline">{{ t("nav.newPiece") }}</span>
          </BaseButton>
          <RouterLink
            :to="{ name: 'settings' }"
            class="inline-flex size-9 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            active-class="bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white"
            :aria-label="t('nav.settings')"
            :title="t('nav.settings')"
          >
            <Settings class="size-5" />
          </RouterLink>
          <IconButton :label="t('nav.logout')" size="sm" @click="onLogout">
            <LogOut class="size-5" />
          </IconButton>
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-5xl px-4 py-6">
      <RouterView />
    </main>

    <ToastHost />
    <ConfirmDialog />
  </div>
</template>
