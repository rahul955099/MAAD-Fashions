import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");

  if (
    command === "build" &&
    mode === "production" &&
    !env.VITE_API_URL?.trim()
  ) {
    throw new Error("VITE_API_URL is required for production builds.");
  }

  return {
    plugins: [vue(), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
    },
  };
});
