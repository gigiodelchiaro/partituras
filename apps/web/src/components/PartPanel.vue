<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { Part, Asset } from "@/types";
import { uploadAsset, deleteAsset } from "@/api/assets";
import PdfViewer from "./PdfViewer.vue";
import AudioPlayer from "./AudioPlayer.vue";
import UploadButton from "./UploadButton.vue";

const props = defineProps<{ pieceId: string; part: Part; assets: Asset[]; editable: boolean }>();
const emit = defineEmits<{ (e: "changed"): void }>();
const { t } = useI18n();

const pdf = computed(() => props.assets.find((a) => a.kind === "part_pdf"));
const audio = computed(() => props.assets.find((a) => a.kind === "part_audio"));
const busy = ref(false);

async function onUpload(kind: "part_pdf" | "part_audio", file: File) {
  busy.value = true;
  try {
    await uploadAsset(props.pieceId, { kind, partId: props.part.id, file });
    emit("changed");
  } finally {
    busy.value = false;
  }
}

async function onDelete(asset: Asset) {
  busy.value = true;
  try {
    await deleteAsset(asset.id);
    emit("changed");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
    <div class="mb-3 flex items-center gap-2">
      <h4 class="font-semibold">{{ part.label }}</h4>
      <div v-if="editable" class="ml-auto flex gap-2">
        <UploadButton :label="t('asset.uploadPdf')" accept="application/pdf" :busy="busy" @select="(f) => onUpload('part_pdf', f)" />
        <UploadButton :label="t('asset.uploadAudio')" accept="audio/*" :busy="busy" @select="(f) => onUpload('part_audio', f)" />
      </div>
    </div>

    <!-- PDF -->
    <div class="mb-3">
      <div v-if="pdf" class="flex items-start gap-2">
        <div class="flex-1"><PdfViewer :asset="pdf" /></div>
        <button v-if="editable" type="button" class="text-xs text-red-600 hover:underline" @click="onDelete(pdf)">✕</button>
      </div>
      <p v-else class="text-sm text-slate-400">{{ t("asset.noPdf") }}</p>
    </div>

    <!-- Audio -->
    <div>
      <div v-if="audio" class="flex items-center gap-2">
        <div class="flex-1"><AudioPlayer :asset="audio" /></div>
        <button v-if="editable" type="button" class="text-xs text-red-600 hover:underline" @click="onDelete(audio)">✕</button>
      </div>
      <p v-else class="text-sm text-slate-400">{{ t("asset.noAudio") }}</p>
    </div>
  </div>
</template>
