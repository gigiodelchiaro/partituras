import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { api, ApiError } from "../api/client";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "member";
}

export const useAuthStore = defineStore("auth", () => {
  const user = ref<AuthUser | null>(null);
  /** True once we've attempted to load the session at least once. */
  const loaded = ref(false);

  const isAdmin = computed(() => user.value?.role === "admin");

  async function fetchMe() {
    try {
      user.value = await api.get<AuthUser>("/auth/me");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) user.value = null;
      else throw e;
    } finally {
      loaded.value = true;
    }
  }

  async function login(email: string, password: string) {
    user.value = await api.post<AuthUser>("/auth/login", { email, password });
  }

  async function register(input: { token: string; email: string; name: string; password: string }) {
    user.value = await api.post<AuthUser>("/auth/register", input);
  }

  async function logout() {
    await api.post("/auth/logout");
    user.value = null;
  }

  return { user, loaded, isAdmin, fetchMe, login, register, logout };
});
