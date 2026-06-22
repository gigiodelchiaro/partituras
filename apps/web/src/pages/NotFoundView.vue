<script setup lang="ts">
import { useI18n } from "vue-i18n";
const { t } = useI18n();
</script>

<template>
  <div class="py-16 text-center">
    <p class="text-2xl font-semibold">404</p>
    <p class="mt-2 text-slate-500">{{ t("errors.notFound") }}</p>
    <RouterLink :to="{ name: 'library' }" class="mt-4 inline-block text-indigo-600 hover:underline">
      {{ t("nav.library") }}
    </RouterLink>
  </div>
</template>
