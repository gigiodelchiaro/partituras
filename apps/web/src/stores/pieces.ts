import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "@/api/client";
import type {
  PieceSummary,
  PieceDetail,
  EnsemblePreset,
  PieceInput,
  EnsembleType,
  LanguageOption,
  TagCount,
  BibleBook,
} from "@/types";

export interface ListFilters {
  q?: string;
  tag?: string;
  ensemble?: EnsembleType | "";
}

export const usePiecesStore = defineStore("pieces", () => {
  const list = ref<PieceSummary[]>([]);
  const ensembles = ref<EnsemblePreset[]>([]);
  const languages = ref<LanguageOption[]>([]);
  const tags = ref<TagCount[]>([]);
  const bibleBooks = ref<BibleBook[]>([]);
  const loading = ref(false);

  async function fetchList(filters: ListFilters = {}) {
    loading.value = true;
    try {
      const params = new URLSearchParams();
      if (filters.q) params.set("q", filters.q);
      if (filters.tag) params.set("tag", filters.tag);
      if (filters.ensemble) params.set("ensemble", filters.ensemble);
      const qs = params.toString();
      list.value = await api.get<PieceSummary[]>(`/pieces${qs ? `?${qs}` : ""}`);
    } finally {
      loading.value = false;
    }
  }

  async function fetchEnsembles() {
    if (ensembles.value.length) return ensembles.value;
    ensembles.value = await api.get<EnsemblePreset[]>("/ensembles");
    return ensembles.value;
  }

  async function fetchLanguages() {
    if (languages.value.length) return languages.value;
    languages.value = await api.get<LanguageOption[]>("/languages");
    return languages.value;
  }

  /** Live tag list (refetched on demand, since tags are created/pruned on save). */
  async function fetchTags() {
    tags.value = await api.get<TagCount[]>("/tags");
    return tags.value;
  }

  async function fetchBibleBooks() {
    if (bibleBooks.value.length) return bibleBooks.value;
    bibleBooks.value = await api.get<BibleBook[]>("/bible-books");
    return bibleBooks.value;
  }

  const get = (id: string) => api.get<PieceDetail>(`/pieces/${id}`);
  const create = (input: PieceInput) => api.post<PieceDetail>("/pieces", input);
  const update = (id: string, input: Partial<PieceInput>) => api.patch<PieceDetail>(`/pieces/${id}`, input);
  const remove = (id: string) => api.del(`/pieces/${id}`);

  return {
    list,
    ensembles,
    languages,
    tags,
    bibleBooks,
    loading,
    fetchList,
    fetchEnsembles,
    fetchLanguages,
    fetchTags,
    fetchBibleBooks,
    get,
    create,
    update,
    remove,
  };
});
