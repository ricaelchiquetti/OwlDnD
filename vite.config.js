import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

// https://vite.dev/config/
export default defineConfig({
  base: "/OwlDnD/",
  plugins: [vue()],
  build: { rollupOptions: { input: { main: "index.html", modal: "modal.html", background: "background.html", link: "link.html", tracker: "tracker.html", hp: "hp.html", hpEdit: "hp-edit.html", light: "light.html", color: "color.html" } } },
  server: {
    cors: {
      origin: "https://www.owlbear.rodeo",
    },
  },
});
