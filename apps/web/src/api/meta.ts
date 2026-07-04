/** Metadata lookups used by the piece form. */
import { api } from "./client";
import type { YoutubeMeta, Suggestions } from "@/types";

/** Resolve a YouTube link's title/author. Throws ApiError for non-YouTube URLs. */
export const fetchYoutubeMeta = (url: string) =>
  api.get<YoutubeMeta>(`/youtube?url=${encodeURIComponent(url)}`);

/** Existing composer/arranger names for type-ahead reuse. */
export const fetchSuggestions = () => api.get<Suggestions>("/suggestions");
