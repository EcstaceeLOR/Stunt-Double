import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const words = join(import.meta.dirname, "src/words");

export default defineConfig({
  // Every element is made in `src/words`, which says its words in the language of the reader.
  plugins: [react({ jsxImportSource: "words" })],
  resolve: {
    alias: {
      "words/jsx-runtime": join(words, "jsx-runtime.ts"),
      "words/jsx-dev-runtime": join(words, "jsx-dev-runtime.ts"),
    },
  },
  server: {
    proxy: Object.fromEntries(
      ["/api", "/sign-in", "/signed-in"].map((path) => [path, "http://127.0.0.1:8080"]),
    ),
  },
});
