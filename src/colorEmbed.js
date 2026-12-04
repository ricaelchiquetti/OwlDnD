import { createApp } from "vue";
import "./style.css";
import ColorPanel from "./views/ColorPanel.vue";
import { initTheme } from "./themeHost.js";

// A popover with hidePaper: the page paints its own (themed) background; html is transparent.
document.documentElement.classList.add("frame-page");
initTheme();
createApp(ColorPanel).mount("#app");
