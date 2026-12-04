import { createApp } from "vue";
import "./style.css";
import LightMenu from "./views/LightMenu.vue";
import { initTheme } from "./themeHost.js";

initTheme();
createApp(LightMenu).mount("#app");
