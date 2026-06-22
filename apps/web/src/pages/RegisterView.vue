<script setup lang="ts">
import { ref, computed } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "@/stores/auth";
import { ApiError } from "@/api/client";
import LangSwitcher from "@/components/LangSwitcher.vue";

const { t } = useI18n();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const token = computed(() => (route.query.token as string) ?? "");
const name = ref("");
const email = ref("");
const password = ref("");
const error = ref("");
const loading = ref(false);

async function submit() {
  error.value = "";
  loading.value = true;
  try {
    await auth.register({ token: token.value, name: name.value, email: email.value, password: password.value });
    router.push({ name: "library" });
  } catch (e) {
    error.value = e instanceof ApiError ? t(e.code) : t("errors.generic");
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="mx-auto mt-12 max-w-sm">
    <div class="mb-6 flex items-center justify-between">
      <h1 class="text-2xl font-bold text-indigo-600">{{ t("app.name") }}</h1>
      <LangSwitcher />
    </div>
    <form
      class="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      @submit.prevent="submit"
    >
      <h2 class="text-lg font-semibold">{{ t("auth.registerTitle") }}</h2>

      <p v-if="!token" class="rounded-md bg-amber-50 p-3 text-sm text-amber-700 dark:bg-amber-950 dark:text-amber-300">
        {{ t("auth.inviteRequired") }}
      </p>

      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{ t("auth.name") }}</span>
        <input
          v-model="name"
          type="text"
          required
          class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
        />
      </label>

      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{ t("auth.email") }}</span>
        <input
          v-model="email"
          type="email"
          required
          autocomplete="email"
          class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
        />
      </label>

      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{ t("auth.password") }}</span>
        <input
          v-model="password"
          type="password"
          required
          minlength="8"
          autocomplete="new-password"
          class="w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-800"
        />
      </label>

      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>

      <button
        type="submit"
        :disabled="loading || !token"
        class="w-full rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {{ loading ? t("common.loading") : t("auth.registerButton") }}
      </button>
    </form>
  </div>
</template>
