import { lazy, Suspense, type ReactNode } from "react"
import { Routes, Route, Navigate, useLocation } from "react-router"
import Home from "./pages/Home"
import ReportButton from "./components/ReportButton"
import AdminLayout from "./components/AdminLayout"
import { isConfigured } from "./lib/api"
import { Toaster } from "sonner"
// Pozostałe ekrany ładują się osobno – start aplikacji jest lżejszy. Po starcie dociągamy je w tle,
// żeby service worker miał je w pamięci (np. „Dodaj produkt” bez internetu w magazynie).
const EKRANY = {
  Register: () => import("./pages/Register"),
  Scanner: () => import("./pages/Scanner"),
  ReviewQueue: () => import("./pages/ReviewQueue"),
  ShipmentsList: () => import("./pages/ShipmentsList"),
  ShipmentView: () => import("./pages/ShipmentView"),
  ProductView: () => import("./pages/ProductView"),
  Settings: () => import("./pages/Settings"),
  Reports: () => import("./pages/Reports"),
  Codes: () => import("./pages/Codes"),
  ImportWoo: () => import("./pages/ImportWoo"),
  ImportInco: () => import("./pages/ImportInco"),
  Catalog: () => import("./pages/Catalog"),
  Fills: () => import("./pages/Fills"),
  Purchases: () => import("./pages/Purchases"),
}
const Register = lazy(EKRANY.Register)
const Scanner = lazy(EKRANY.Scanner)
const ReviewQueue = lazy(EKRANY.ReviewQueue)
const ShipmentsList = lazy(EKRANY.ShipmentsList)
const ShipmentView = lazy(EKRANY.ShipmentView)
const ProductView = lazy(EKRANY.ProductView)
const Settings = lazy(EKRANY.Settings)
const Reports = lazy(EKRANY.Reports)
const Codes = lazy(EKRANY.Codes)
const ImportWoo = lazy(EKRANY.ImportWoo)
const ImportInco = lazy(EKRANY.ImportInco)
const Catalog = lazy(EKRANY.Catalog)
const Fills = lazy(EKRANY.Fills)
const Purchases = lazy(EKRANY.Purchases)
// Formularz dla osoby z linkiem – osobno, bez menu aplikacji i bez ustawień
const Fill = lazy(() => import("./pages/Fill"))
const Supplier = lazy(() => import("./pages/Supplier"))
if (typeof window !== "undefined") window.setTimeout(() => Object.values(EKRANY).forEach((f) => void f().catch(() => {})), 4000)

// Sprawdzane przy każdym wejściu, a nie raz przy starcie (po zapisaniu Ustawień od razu działa)
function RequireSettings({ children }: { children: ReactNode }) {
  return isConfigured() ? children : <Navigate to="/ustawienia" replace />
}

function Reports_() {
  return isConfigured() ? <ReportButton /> : null
}

export default function App() {
  const loc = useLocation()
  if (loc.pathname.startsWith("/uzupelnij/") || loc.pathname.startsWith("/dostawca/")) {
    return (
      <Suspense fallback={<div className="p-8 text-center text-sm text-stone-400">Ładowanie…</div>}>
        <Routes><Route path="/uzupelnij/:code" element={<Fill />} /><Route path="/dostawca/:code" element={<Supplier />} /></Routes>
      </Suspense>
    )
  }
  return (
    <AdminLayout>
      <Toaster position="top-center" richColors />
      <Suspense fallback={<div className="p-8 text-center text-sm text-stone-400">Ładowanie…</div>}>
      <Routes>
        <Route path="/" element={<RequireSettings><Home /></RequireSettings>} />
        <Route path="/rejestracja" element={<Register />} />
        <Route path="/rejestracja/:shipmentId" element={<Register />} />
        <Route path="/kolejka" element={<ReviewQueue />} />
        <Route path="/dostawy" element={<ShipmentsList />} />
        <Route path="/dostawa/:id" element={<ShipmentView />} />
        <Route path="/produkt/:id" element={<ProductView />} />
        <Route path="/katalog" element={<Catalog />} />
        <Route path="/kody" element={<Codes />} />
        <Route path="/skaner" element={<Scanner />} />
        <Route path="/import" element={<ImportWoo />} />
        <Route path="/import-inco" element={<ImportInco />} />
        <Route path="/zakupy" element={<Purchases />} />
        <Route path="/uzupelnienia" element={<Fills />} />
        <Route path="/zgloszenia" element={<Reports />} />
        <Route path="/ustawienia" element={<Settings />} />
      </Routes>
      </Suspense>
      <Reports_ />
    </AdminLayout>
  )
}
