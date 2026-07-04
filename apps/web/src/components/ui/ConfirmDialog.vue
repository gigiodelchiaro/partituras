<script setup lang="ts">
/** Global confirmation dialog backing useConfirm(). Mount once in App.vue. */
import { useI18n } from "vue-i18n";
import { useConfirmState, resolveConfirm } from "@/composables/useConfirm";
import BaseModal from "./BaseModal.vue";
import BaseButton from "./BaseButton.vue";

const state = useConfirmState();
const { t } = useI18n();
</script>

<template>
  <BaseModal :open="state.open" :title="state.title" :close-label="t('common.cancel')" @close="resolveConfirm(false)">
    <p v-if="state.message" class="px-4 py-4 text-sm text-stone-600 dark:text-stone-300">{{ state.message }}</p>
    <template #footer>
      <div class="flex justify-end gap-2">
        <BaseButton variant="secondary" @click="resolveConfirm(false)">
          {{ state.cancelLabel ?? t("common.cancel") }}
        </BaseButton>
        <BaseButton :variant="state.danger ? 'danger' : 'primary'" @click="resolveConfirm(true)">
          {{ state.confirmLabel ?? t("common.confirm") }}
        </BaseButton>
      </div>
    </template>
  </BaseModal>
</template>
