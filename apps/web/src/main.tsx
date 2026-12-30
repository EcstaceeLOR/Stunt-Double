import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./design/base.css";
import { startWorker } from "./phone/worker.ts";
import { loadLanguage } from "./words/language.ts";

startWorker();
await loadLanguage();
const root = document.getElementById("root");
if (!root) throw new Error("The page is missing its #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
