import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "@/App";
import { Toaster } from "@/components/ui/sonner";
import { queryClient } from "@/data/queryClient";
import { announcePageLoaded } from "@/lib/desktop";
import "@/styles/index.css";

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
