import type { ReactNode } from "react";
import { NavLink, Link, useLocation } from "react-router";
import {
  Gauge, Camera, ListChecks, LayoutList, Truck, Barcode, Download, MessageSquare, Settings as SettingsIcon, ExternalLink, Send, ShoppingBag } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { isConfigured } from "@/lib/api";
import OutboxBadge from "@/components/OutboxBadge";

/**
 * Układ na komputer w stylu kokpitu WordPressa: stałe ciemne menu po lewej i cienki pasek u góry.
 * Na telefonie (poniżej 1024 px) nic nie dodaje – zostaje kompaktowy widok z dolnym menu.
 */
const MENU: { to: string; label: string; icon: typeof Gauge; match?: string[]; count?: "review" }[] = [
  { to: "/", label: "Kokpit", icon: Gauge },
  { to: "/rejestracja", label: "Dodaj produkt", icon: Camera },
  { to: "/kolejka", label: "Do uzupełnienia", icon: ListChecks, count: "review" },
  { to: "/katalog", label: "Produkty", icon: LayoutList, match: ["/produkt/"] },
  { to: "/uzupelnienia", label: "Uzupełnienia z linków", icon: Send },
  { to: "/zakupy", label: "Zakupy i paczki", icon: ShoppingBag },
  { to: "/dostawy", label: "Dostawy", icon: Truck, match: ["/dostawa/"] },
  { to: "/kody", label: "Kody i Symbole", icon: Barcode },
  { to: "/import", label: "Import WooCommerce", icon: Download },
  { to: "/import-inco", label: "Import Subiekt INCO", icon: Download },
  { to: "/zgloszenia", label: "Zgłoszenia", icon: MessageSquare },
  { to: "/ustawienia", label: "Ustawienia", icon: SettingsIcon },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const configured = isConfigured();
  const { data: stats } = trpc.products.stats.useQuery(undefined, { enabled: configured });
  const review = stats?.needsReview ?? 0;

  const active = (m: (typeof MENU)[number]) =>
    m.to === "/" ? pathname === "/" : pathname === m.to || pathname.startsWith(m.to + "/") || !!m.match?.some((x) => pathname.startsWith(x));

  return (
    <div className="mp-shell">
      {/* Górny pasek (komputer) */}
      <div className="hidden lg:flex fixed top-0 inset-x-0 z-40 h-8 bg-[#1d2327] text-[#f0f0f1] text-[13px] items-center px-3 gap-4">
        <Link to="/" className="font-semibold hover:text-[#72aee6]">Manager Products</Link>
        <span className="text-[#a7aaad]">OneRiver · OFI i INCO</span>
        <a href="https://oneriver.pl/wp-admin/" target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-[#72aee6]">
          <ExternalLink className="w-3.5 h-3.5" /> Sklep (WordPress)
        </a>
        <span className="ml-auto"><OutboxBadge /></span>
      </div>

      {/* Menu boczne (komputer) */}
      <nav className="hidden lg:block fixed top-8 bottom-0 left-0 z-30 w-48 bg-[#1d2327] text-[#f0f0f1] overflow-y-auto">
        <ul className="py-2">
          {MENU.map((m) => {
            const on = active(m);
            return (
              <li key={m.to}>
                <NavLink to={m.to}
                  className={`flex items-center gap-2 px-3 py-2 text-[14px] leading-tight ${on ? "bg-[#2271b1] text-white" : "hover:bg-[#2c3338] hover:text-[#72aee6]"}`}>
                  <m.icon className={`w-4 h-4 shrink-0 ${on ? "" : "text-[#a7aaad]"}`} />
                  <span className="flex-1">{m.label}</span>
                  {m.count === "review" && review > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#d63638] text-white text-[11px] flex items-center justify-center">{review}</span>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mp-content lg:pl-48 lg:pt-8 lg:min-h-screen lg:bg-[#f0f0f1]">{children}</div>
    </div>
  );
}
