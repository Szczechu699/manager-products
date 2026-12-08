import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { HashRouter } from "react-router"
import "./index.css"
import { TRPCProvider, queryClient } from "@/providers/trpc"
import { startOutbox } from "@/lib/outbox"
import App from "./App.tsx"

// Wysyłka zarejestrowanych produktów w tle (także po powrocie internetu)
startOutbox(() => queryClient.invalidateQueries())

// PWA: service worker tylko w wersji zbudowanej
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js"))
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HashRouter>
      <TRPCProvider>
        <App />
      </TRPCProvider>
    </HashRouter>
  </StrictMode>,
)
