import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "@/api/client";
import type { PieceSummary, PieceDetail, EnsemblePreset, PieceInput, EnsembleType } from "@/types";

export interface ListFilters {
  q?: string;
  tag?: string;
  ensemble?: EnsembleType | "";
}

export const usePiecesStore = defineStore("pieces", () => {
  const list = ref<PieceSummary[]>([]);
  const ensembles = ref<EnsemblePreset[]>([]);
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

  const get = (id: string) => api.get<PieceDetail>(`/pieces/${id}`);
  const create = (input: PieceInput) => api.post<PieceDetail>("/pieces", input);
  const update = (id: string, input: Partial<PieceInput>) => api.patch<PieceDetail>(`/pieces/${id}`, input);
  const remove = (id: string) => api.del(`/pieces/${id}`);

  return { list, ensembles, loading, fetchList, fetchEnsembles, get, create, update, remove };
});
