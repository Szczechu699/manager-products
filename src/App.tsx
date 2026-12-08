import { Routes, Route, Navigate } from "react-router"
import Home from "./pages/Home"
import Register from "./pages/Register"
import ReviewQueue from "./pages/ReviewQueue"
import ShipmentsList from "./pages/ShipmentsList"
import ShipmentView from "./pages/ShipmentView"
import ProductView from "./pages/ProductView"
import Settings from "./pages/Settings"
import Reports from "./pages/Reports"
import Codes from "./pages/Codes"
import ReportButton from "./components/ReportButton"
import { isConfigured } from "./lib/api"

export default function App() {
  const ok = isConfigured()
  return (
    <>
      <Routes>
        <Route path="/" element={ok ? <Home /> : <Navigate to="/ustawienia" replace />} />
        <Route path="/rejestracja" element={<Register />} />
        <Route path="/rejestracja/:shipmentId" element={<Register />} />
        <Route path="/kolejka" element={<ReviewQueue />} />
        <Route path="/dostawy" element={<ShipmentsList />} />
        <Route path="/dostawa/:id" element={<ShipmentView />} />
        <Route path="/produkt/:id" element={<ProductView />} />
        <Route path="/kody" element={<Codes />} />
        <Route path="/zgloszenia" element={<Reports />} />
        <Route path="/ustawienia" element={<Settings />} />
      </Routes>
      {ok && <ReportButton />}
    </>
  )
}
