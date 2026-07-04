import { createApp } from "vue";
import { createPinia } from "pinia";
import "@fontsource-variable/inter";
import App from "./App.vue";
import { router } from "./router";
import { i18n } from "./i18n";
import { applyTheme } from "./composables/useTheme";
import { applyAccent } from "./composables/useAccent";
import "./style.css";

// Apply the saved theme + accent before mount so there's no flash of the wrong colours.
applyTheme();
applyAccent();

createApp(App).use(createPinia()).use(router).use(i18n).mount("#app");
