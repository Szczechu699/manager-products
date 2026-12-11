import type { ReactNode } from "react"
import { Routes, Route, Navigate } from "react-router"
import Home from "./pages/Home"
import Register from "./pages/Register"
import Scanner from "./pages/Scanner"
import ReviewQueue from "./pages/ReviewQueue"
import ShipmentsList from "./pages/ShipmentsList"
import ShipmentView from "./pages/ShipmentView"
import ProductView from "./pages/ProductView"
import Settings from "./pages/Settings"
import Reports from "./pages/Reports"
import Codes from "./pages/Codes"
import ImportWoo from "./pages/ImportWoo"
import Catalog from "./pages/Catalog"
import ReportButton from "./components/ReportButton"
import AdminLayout from "./components/AdminLayout"
import { isConfigured } from "./lib/api"
import { Toaster } from "sonner"

// Sprawdzane przy każdym wejściu, a nie raz przy starcie (po zapisaniu Ustawień od razu działa)
function RequireSettings({ children }: { children: ReactNode }) {
  return isConfigured() ? children : <Navigate to="/ustawienia" replace />
}

function Reports_() {
  return isConfigured() ? <ReportButton /> : null
}

export default function App() {
  return (
    <AdminLayout>
      <Toaster position="top-center" richColors />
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
        <Route path="/zgloszenia" element={<Reports />} />
        <Route path="/ustawienia" element={<Settings />} />
      </Routes>
      <Reports_ />
    </AdminLayout>
  )
}
