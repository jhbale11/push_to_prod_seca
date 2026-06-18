import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // .env의 CLAUDE_API_KEY를 import.meta.env로 노출 (VITE_도 함께 허용)
  envPrefix: ["VITE_", "CLAUDE_"],
  server: { port: 5173 },
  build: { outDir: "dist" },
});
