import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Package,
  Camera,
  ListChecks,
  Truck,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Barcode,
  ScanLine,
  MessageSquare,
  Settings as SettingsIcon,
  LayoutList,
  ShoppingBag,
} from "lucide-react";
import OutboxBadge from "@/components/OutboxBadge";

export default function Home() {
  const { data: stats } = trpc.products.stats.useQuery();
  const { data: shipments } = trpc.shipments.list.useQuery({ lite: true });

  const needsReviewCount = stats?.needsReview ?? 0;
  const readyCount = stats?.byStatus?.gotowy ?? 0;
  const inProgressCount = (stats?.byStatus?.zarejestrowany ?? 0) + (stats?.byStatus?.w_trakcie_obrobki ?? 0);

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      {/* Header */}
      <header className="mp-header bg-stone-900 text-stone-50 px-4 py-6 sm:px-6">
        <div className="max-w-4xl lg:max-w-none mx-auto">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold tracking-tight"><span className="lg:hidden">Manager Products</span><span className="hidden lg:inline">Kokpit</span></h1>
            <div className="flex items-center gap-3 lg:hidden">
              <OutboxBadge />
              <Link to="/kody" aria-label="Kody"><Barcode className="w-5 h-5 text-stone-300" /></Link>
              <Link to="/zgloszenia" aria-label="Zgłoszenia"><MessageSquare className="w-5 h-5 text-stone-300" /></Link>
              <Link to="/ustawienia" aria-label="Ustawienia"><SettingsIcon className="w-5 h-5 text-stone-300" /></Link>
            </div>
          </div>
          <p className="text-stone-400 text-sm mt-1">Rejestracja produktów OneRiver · OFI i INCO</p>
        </div>
      </header>

      <main className="max-w-4xl lg:max-w-none mx-auto px-4 sm:px-6 -mt-4 lg:mt-4 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:items-start">
        {/* Statystyki */}
        <div className="grid grid-cols-3 gap-3 mb-6 lg:col-span-2">
          <Link to="/katalog"><Card className="bg-white shadow-sm hover:bg-stone-50 transition-colors">
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-stone-900">{stats?.total ?? 0}</div>
              <div className="text-xs text-stone-500 mt-1">Wszystkich</div>
            </CardContent>
          </Card></Link>
          <Link to="/kolejka"><Card className="bg-white shadow-sm hover:bg-stone-50 transition-colors">
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-amber-600">{needsReviewCount}</div>
              <div className="text-xs text-stone-500 mt-1">Do uzupełnienia</div>
            </CardContent>
          </Card></Link>
          <Link to="/katalog?status=gotowy"><Card className="bg-white shadow-sm hover:bg-stone-50 transition-colors">
            <CardContent className="p-4 text-center">
              <div className="text-2xl font-bold text-emerald-600">{readyCount}</div>
              <div className="text-xs text-stone-500 mt-1">Gotowych</div>
            </CardContent>
          </Card></Link>
        </div>

        {/* Aktywna dostawa */}
        {shipments && shipments.length > 0 && (
          <Card className="mb-6 border-stone-200">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <Truck className="w-4 h-4 text-stone-500" />
                  Aktywna dostawa
                </CardTitle>
                <Badge variant="secondary" className="bg-emerald-100 text-emerald-800">
                  {shipments[0].status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <p className="font-medium text-stone-900">{shipments[0].name}</p>
              <p className="text-sm text-stone-500 mt-1">
                {shipments[0].products.length} produktów • {shipments[0].supplier || "brak dostawcy"}
              </p>
              <div className="flex gap-2 mt-4">
                <Link to={`/rejestracja/${shipments[0].id}`} className="flex-1">
                  <Button className="w-full bg-stone-900 hover:bg-stone-800 text-white">
                    <Camera className="w-4 h-4 mr-2" />
                    Dodaj produkty
                  </Button>
                </Link>
                <Link to={`/dostawa/${shipments[0].id}`}>
                  <Button variant="outline" size="icon">
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Szybkie akcje */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3 mb-6">
          <Link to="/dostawy?nowa=1">
            <Card className="bg-stone-900 text-white hover:bg-stone-800 transition-colors cursor-pointer">
              <CardContent className="p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-stone-700 flex items-center justify-center">
                  <Camera className="w-6 h-6" />
                </div>
                <div>
                  <div className="font-semibold">Dodaj dostawę</div>
                  <div className="text-sm text-stone-400">Nowa dostawa, potem produkty: zdjęcia + opis, Symbol i EAN nadają się same</div>
                </div>
              </CardContent>
            </Card>
          </Link>

          <Link to="/kolejka">
            <Card className="bg-white border-stone-200 hover:border-stone-300 transition-colors cursor-pointer">
              <CardContent className="p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center">
                  <ListChecks className="w-6 h-6 text-amber-700" />
                </div>
                <div>
                  <div className="font-semibold text-stone-900">Do uzupełnienia</div>
                  <div className="text-sm text-stone-500">{needsReviewCount} produktów czeka · odpowiedzi z linków</div>
                </div>
              </CardContent>
            </Card>
          </Link>
        </div>

        <Link to="/zakupy" className="block mb-3">
          <Card className="bg-white border-stone-200 hover:border-stone-300 transition-colors cursor-pointer">
            <CardContent className="p-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center"><ShoppingBag className="w-5 h-5 text-emerald-700" /></div>
              <div>
                <div className="font-semibold text-stone-900">Zakupy i dostawy</div>
                <div className="text-sm text-stone-500">Zakupy w podróży (także bez internetu), paczki, rozpakowanie, dostawy, koszty do Finansów</div>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link to="/katalog" className="block mb-6">
          <Card className="bg-white border-stone-200 hover:border-stone-300 transition-colors cursor-pointer">
            <CardContent className="p-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-stone-100 flex items-center justify-center">
                <LayoutList className="w-5 h-5 text-stone-700" />
              </div>
              <div className="flex-1">
                <div className="font-semibold text-stone-900">Katalog produktów</div>
                <div className="text-sm text-stone-500">Szukaj, filtruj, edytuj, eksportuj · {stats?.total ?? 0} produktów</div>
              </div>
              <ArrowRight className="w-4 h-4 text-stone-400" />
            </CardContent>
          </Card>
        </Link>

        {/* Statusy */}
        {inProgressCount > 0 && (
          <Card className="border-stone-200">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span className="text-sm text-stone-600">
                {inProgressCount} produktów w trakcie obróbki AI
              </span>
            </CardContent>
          </Card>
        )}

        {/* Lista dostaw */}
        <div className="mt-8 lg:mt-0 lg:col-start-2 lg:row-start-2 lg:row-span-4">
          <h2 className="text-sm font-medium text-stone-500 uppercase tracking-wide mb-3">Ostatnie dostawy</h2>
          <div className="space-y-2">
            {shipments?.slice(0, 5).map((s: any) => (
              <Link key={s.id} to={`/dostawa/${s.id}`}>
                <Card className="bg-white border-stone-200 hover:border-stone-300 transition-colors">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Package className="w-5 h-5 text-stone-400" />
                      <div>
                        <div className="font-medium text-stone-900">{s.name}</div>
                        <div className="text-xs text-stone-500">
                          {new Date(s.receivedAt).toLocaleDateString("pl-PL")} • {s.entity} • {s.products.length} produktów
                        </div>
                      </div>
                    </div>
                    {s.products.some((p: any) => p.needsReview) ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    )}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-stone-200 px-4 py-3 safe-area-bottom">
        <div className="max-w-4xl lg:max-w-none mx-auto flex justify-around">
          <Link to="/" className="flex flex-col items-center gap-1 text-stone-900">
            <Package className="w-5 h-5" />
            <span className="text-xs">Start</span>
          </Link>
          <Link to="/skaner" className="flex flex-col items-center gap-1 text-stone-500">
            <ScanLine className="w-5 h-5" />
            <span className="text-xs">Skaner</span>
          </Link>
          <Link to="/kolejka" className="flex flex-col items-center gap-1 text-stone-500 relative">
            <ListChecks className="w-5 h-5" />
            {needsReviewCount > 0 && (
              <span className="absolute -top-1 -right-2 w-4 h-4 bg-amber-500 text-white text-[10px] rounded-full flex items-center justify-center">
                {needsReviewCount}
              </span>
            )}
            <span className="text-xs">Kolejka</span>
          </Link>
          <Link to="/katalog" className="flex flex-col items-center gap-1 text-stone-500">
            <LayoutList className="w-5 h-5" />
            <span className="text-xs">Katalog</span>
          </Link>
          <Link to="/dostawy" className="flex flex-col items-center gap-1 text-stone-500">
            <Truck className="w-5 h-5" />
            <span className="text-xs">Dostawy</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
