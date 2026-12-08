// Współdzielone typy i kontrakty między frontendem a backendem

export const PRODUCT_STATUSES = [
  "zarejestrowany",
  "w_trakcie_obrobki",
  "do_uzupelnienia",
  "gotowy",
  "opublikowany",
  "sprzedany",
  "zarchiwizowany",
] as const;

export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const JOB_TYPES = [
  "transcription",
  "entity_extraction",
  "packshot",
  "lifestyle",
  "description_generation",
  "folder_structure",
] as const;

export type JobType = (typeof JOB_TYPES)[number];

export const REVIEW_FIELDS = [
  "productId",
  "name",
  "category",
  "origin",
  "dimensions",
  "purchaseCost",
  "suggestedPrice",
  "quantity",
  "descriptionRaw",
] as const;

export type ReviewField = (typeof REVIEW_FIELDS)[number];

// Zamknięte drzewo kategorii (MVP)
export const DEFAULT_CATEGORIES = [
  "Ubrania",
  "Biżuteria",
  "Dodatki do ubrań",
  "Ozdoby wnętrz",
  "Akcesoria",
  "Nieskategoryzowane",
] as const;

export type DefaultCategory = (typeof DEFAULT_CATEGORIES)[number];

// Struktura danych ekstrahowanych z głosówki
export interface ExtractedProductData {
  productId?: string; // Symbol (SKU)
  name?: string;
  category?: string;
  origin?: string;
  dimensions?: string;
  weight?: number;
  material?: string;
  purchaseCost?: number;
  purchaseCurrency?: string;
  suggestedPrice?: number;
  quantity?: number;
  descriptionRaw?: string;
  usp?: string;
}

// Wynik przetwarzania AI
export interface AIProcessingResult {
  transcription: string;
  extracted: ExtractedProductData;
  missingFields: ReviewField[];
  confidence: "high" | "medium" | "low";
}

// Format eksportu
export const EXPORT_FORMATS = ["woocommerce", "shopify", "csv_generic"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

// ─── Podmioty (bazy Subiekta) ─────────────────────────────────────────────
export const ENTITIES = ["OFI", "INCO"] as const;
export type Entity = (typeof ENTITIES)[number];

// ─── Kody ─────────────────────────────────────────────────────────────────
// Symbol (SKU) = numer 1–10999, wspólny z Subiektem i generatorem etykiet OFI.
// EAN wewnętrzny = "1234567" + (89000 + numer) + cyfra kontrolna (wzór z generatora).
export const SYMBOL_MAX = 10999;

// ─── Zgłoszenia ───────────────────────────────────────────────────────────
export const REPORT_TYPES = ["problem", "pomysl"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export const REPORT_STATUSES = ["nowe", "w_pracy", "zrobione", "odrzucone"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
