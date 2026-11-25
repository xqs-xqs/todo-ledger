import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";

import App from "@/App";
import { Toaster } from "@/components/ui/sonner";
import { copy } from "@/copy";
import { queryClient } from "@/data/queryClient";
import { announcePageLoaded, openLinksInBrowser } from "@/lib/desktop";
import { registerServiceWorker } from "@/lib/serviceWorker";
import { watchTheme } from "@/lib/theme";
import { watchVisualViewport } from "@/lib/viewport";
import "@/styles/index.css";

watchTheme();
watchVisualViewport();
registerServiceWorker();

const root = document.getElementById("root");
if (!root) throw new Error("index.html 里缺少 #root");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <Toaster position="top-center" />
    </QueryClientProvider>
  </StrictMode>,
);
announcePageLoaded();
openLinksInBrowser(() => toast.error(copy.desktop.linkFailed));
