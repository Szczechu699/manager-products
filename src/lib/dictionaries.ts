// Słowniki i atrybuty z Ustawień (karta ATRYBUTY + SLOWNIKI w arkuszu).
export interface Dict {
  name: string;
  kind: "atrybut" | "wewnetrzny" | "slownik"; // wewnetrzny = pole produktu bez eksportu do sklepu
  type: "lista" | "wiele" | "liczba" | "tekst";
  categories: string[];
  field: string;
  description?: string;
  values: string[];
}

/** Atrybuty pasujące do kategorii produktu (puste kategorie atrybutu = wszystkie). */
export function attributesFor(dicts: Dict[] | undefined, category: string): Dict[] {
  return (dicts || []).filter(
    (d) => (d.kind === "atrybut" || d.kind === "wewnetrzny") && (!d.categories.length || d.categories.some((c) => category === c || category.startsWith(c + " > "))),
  );
}

export function dictByField(dicts: Dict[] | undefined, field: string): Dict | undefined {
  return (dicts || []).find((d) => d.field === field);
}

export const splitMulti = (v: string | undefined) => String(v || "").split(",").map((x) => x.trim()).filter(Boolean);

/**
 * Atrybuty produktu z uzupełnionymi polami przypiętymi (np. „Kraj pochodzenia” z origin),
 * żeby starsze produkty bez atrybutów pokazały się poprawnie w formularzu.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function productAttributes(p: any, dicts: Dict[] | undefined): Record<string, string> {
  const a: Record<string, string> = { ...(p?.attributes || {}) };
  (dicts || []).forEach((d) => {
    if (d.kind === "atrybut" && d.field && !a[d.name] && p?.[d.field]) a[d.name] = String(p[d.field]);
  });
  return a;
}

/** Nazwy atrybutów wewnętrznych (np. kolory dominujące) – nie idą do eksportu sklepu. */
export const internalNames = (dicts: Dict[] | undefined) => new Set((dicts || []).filter((d) => d.kind === "wewnetrzny").map((d) => d.name));

/** Atrybut przypisany do kategorii (dokładnie albo przez kategorię nadrzędną). Puste kategorie = nieprzypisany. */
export const assignedTo = (d: Dict, category: string) =>
  !!category && d.categories.some((c) => category === c || category.startsWith(c + " > "));

/**
 * Atrybuty sklepu w „Dane produktu → Atrybuty”: tylko przypisane do kategorii (Ustawienia → Słowniki → Atrybuty kategorii),
 * te, które produkt już ma wypełnione, i dodane ręcznie z listy (extra).
 */
export function shopAttributesFor(dicts: Dict[] | undefined, category: string, value: Record<string, string>, extra: string[] = []): Dict[] {
  return (dicts || []).filter((d) => d.kind === "atrybut" && (assignedTo(d, category) || String(value[d.name] || "").trim() || extra.includes(d.name)));
}

/** Atrybuty wewnętrzne (np. kolory dominujące) – puste kategorie = dla wszystkich. */
export function internalAttributesFor(dicts: Dict[] | undefined, category: string): Dict[] {
  return (dicts || []).filter((d) => d.kind === "wewnetrzny" && (!d.categories.length || assignedTo(d, category)));
}
