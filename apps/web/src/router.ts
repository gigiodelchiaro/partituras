import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";
import { useAuthStore } from "./stores/auth";

const routes: RouteRecordRaw[] = [
  { path: "/login", name: "login", component: () => import("./pages/LoginView.vue"), meta: { public: true } },
  { path: "/register", name: "register", component: () => import("./pages/RegisterView.vue"), meta: { public: true } },
  { path: "/share/:token", name: "share", component: () => import("./pages/ShareView.vue"), meta: { public: true } },
  { path: "/", name: "library", component: () => import("./pages/LibraryView.vue") },
  { path: "/pieces/new", name: "piece-new", component: () => import("./pages/PieceEditView.vue") },
  { path: "/pieces/:id", name: "piece", component: () => import("./pages/PieceDetailView.vue") },
  { path: "/pieces/:id/edit", name: "piece-edit", component: () => import("./pages/PieceEditView.vue") },
  { path: "/playlists", name: "playlists", component: () => import("./pages/PlaylistsView.vue") },
  { path: "/playlists/:id", name: "playlist", component: () => import("./pages/PlaylistDetailView.vue") },
  { path: "/settings", name: "settings", component: () => import("./pages/SettingsView.vue") },
  { path: "/admin", name: "admin", component: () => import("./pages/AdminView.vue"), meta: { admin: true } },
  { path: "/:pathMatch(.*)*", name: "not-found", component: () => import("./pages/NotFoundView.vue"), meta: { public: true } },
];

export const router = createRouter({ history: createWebHistory(), routes });

// Global auth guard: ensures the session is loaded, then enforces public/admin meta.
router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.loaded) await auth.fetchMe();

  if (to.meta.public) return true;
  if (!auth.user) return { name: "login", query: { redirect: to.fullPath } };
  if (to.meta.admin && auth.user.role !== "admin") return { name: "library" };
  return true;
});
