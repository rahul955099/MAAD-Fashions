import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

export const PLACEHOLDER_API_URL = "https://api-url-not-set.example.com";

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");

  if (
    command === "build" &&
    mode === "production" &&
    !env.VITE_API_URL?.trim()
  ) {
    process.env.VITE_API_URL = PLACEHOLDER_API_URL;
    console.warn(
      `[vite] VITE_API_URL is not set. Falling back to placeholder ${PLACEHOLDER_API_URL}. API requests will not work until the real VITE_API_URL is configured in the deploy environment.`,
    );
  }

  return {
    plugins: [vue(), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
    },
  };
});
