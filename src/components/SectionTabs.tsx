import { Link, useLocation } from "react-router";
import { trpc } from "@/providers/trpc";
import { usePurchases } from "@/lib/usePurchases";

/** Zakładki ekranów połączonych w jeden moduł; każda ma swój adres, więc stare linki działają. */
function SectionTabs({ label, tabs }: { label: string; tabs: { to: string; label: string; count?: number }[] }) {
  const { pathname, search } = useLocation();
  // „/zakupy?v=lista” to ta sama zakładka co „/zakupy”
  const here = pathname + (search.includes("v=paczki") ? "?v=paczki" : "");
  return (
    <nav aria-label={label} className="flex border-b border-stone-300 overflow-x-auto">
      {tabs.map((t) => (
        <Link key={t.to} to={t.to} aria-current={here === t.to ? "page" : undefined}
          className={`flex-1 md:flex-none text-center whitespace-nowrap px-3 md:px-5 py-2.5 -mb-px text-sm md:text-base border-b-2 ${here === t.to ? "border-[#2271b1] font-semibold text-stone-900" : "border-transparent text-stone-600 hover:text-[#2271b1]"}`}>
          {t.label}{t.count !== undefined && <span className="ml-1 font-normal text-stone-500">({t.count})</span>}
        </Link>
      ))}
    </nav>
  );
}

export function PurchaseTabs() {
  const { purchases, parcels } = usePurchases();
  const { data: shipments } = trpc.shipments.list.useQuery({ lite: true });
  return <SectionTabs label="Zakupy i dostawy" tabs={[
    { to: "/zakupy", label: "Zakupy", count: purchases.length },
    { to: "/zakupy?v=paczki", label: "Paczki", count: parcels.length },
    { to: "/dostawy", label: "Dostawy", count: shipments?.length },
  ]} />;
}

export function FillTabs() {
  const { data: stats } = trpc.products.stats.useQuery();
  const { data: links } = trpc.fill.list.useQuery({});
  return <SectionTabs label="Do uzupełnienia" tabs={[
    { to: "/kolejka", label: "Braki w produktach", count: stats?.needsReview },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { to: "/uzupelnienia", label: "Z linków", count: links?.flatMap((z: any) => z.answers || []).filter((a: any) => a.status === "czeka").length },
  ]} />;
}
