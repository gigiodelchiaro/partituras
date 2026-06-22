<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ url: string }>();

/** Extract a YouTube video id from the common URL shapes. */
function videoId(url: string): string | null {
  const patterns = [
    /[?&]v=([^&]+)/, // watch?v=ID
    /youtu\.be\/([^?&/]+)/, // youtu.be/ID
    /youtube(?:-nocookie)?\.com\/embed\/([^?&/]+)/, // /embed/ID
  ];
  for (const re of patterns) {
    const m = re.exec(url);
    if (m && m[1]) return m[1];
  }
  return null;
}

const embedUrl = computed(() => {
  const id = videoId(props.url);
  return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
});
</script>

<template>
  <div v-if="embedUrl" class="aspect-video w-full overflow-hidden rounded-lg">
    <iframe
      class="h-full w-full"
      :src="embedUrl"
      title="YouTube"
      frameborder="0"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowfullscreen
    ></iframe>
  </div>
  <a v-else :href="url" target="_blank" rel="noopener" class="text-indigo-600 hover:underline">{{ url }}</a>
</template>
