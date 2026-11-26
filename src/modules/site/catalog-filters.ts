import {
  pickAllowedValue,
  pickParam,
  sanitizeFilterToken,
  sanitizeSearchQuery,
} from "@/lib/url-filters";
import type { PublicArticle } from "./data";

export interface CatalogFilters {
  q: string;
  garment: string;
  style: string;
  fabric: string;
  pattern: string;
  colour: string;
  size: string;
  brand: string;
  sort: "newest" | "name";
}

export const DEFAULT_CATALOG_FILTERS: CatalogFilters = {
  q: "",
  garment: "",
  style: "",
  fabric: "",
  pattern: "",
  colour: "",
  size: "",
  brand: "",
  sort: "newest",
};

export const CATALOG_SORTS = ["newest", "name"] as const;
const FACET_KEYS = ["garment", "style", "fabric", "pattern", "colour", "size", "brand"] as const;

function allowedFacetValue(raw: string, validValues?: Set<string>): string {
  const token = sanitizeFilterToken(raw);
  if (!token) return "";
  if (validValues && !validValues.has(token)) return "";
  return token;
}

/** Parses and allowlists catalog filter parameters from Next.js searchParams or URLSearchParams. */
export function catalogFiltersFromParams(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
  articles?: PublicArticle[],
): CatalogFilters {
  const sets = articles
    ? {
        garment: new Set(articles.map((a) => a.garment)),
        style: new Set(articles.map((a) => a.style).filter((v): v is string => Boolean(v))),
        fabric: new Set(articles.map((a) => a.fabric).filter((v): v is string => Boolean(v))),
        pattern: new Set(articles.map((a) => a.pattern).filter((v): v is string => Boolean(v))),
        colour: new Set(articles.flatMap((a) => a.colours.map((c) => c.name))),
        size: new Set(articles.flatMap((a) => a.sizes)),
        brand: new Set(articles.map((a) => a.brand)),
      }
    : null;

  return {
    q: sanitizeSearchQuery(pickParam(params, "q")),
    garment: allowedFacetValue(pickParam(params, "garment"), sets?.garment),
    style: allowedFacetValue(pickParam(params, "style"), sets?.style),
    fabric: allowedFacetValue(pickParam(params, "fabric"), sets?.fabric),
    pattern: allowedFacetValue(pickParam(params, "pattern"), sets?.pattern),
    colour: allowedFacetValue(pickParam(params, "colour"), sets?.colour),
    size: allowedFacetValue(pickParam(params, "size"), sets?.size),
    brand: allowedFacetValue(pickParam(params, "brand"), sets?.brand),
    sort: pickAllowedValue(pickParam(params, "sort"), CATALOG_SORTS, "newest"),
  };
}

/** Serializes non-default catalog filters into URL query parameter entries. */
export function catalogFiltersToEntries(f: CatalogFilters): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  const q = sanitizeSearchQuery(f.q).trim();
  if (q) entries.push(["q", q]);
  for (const key of FACET_KEYS) {
    if (f[key]) entries.push([key, f[key]]);
  }
  if (f.sort !== "newest") entries.push(["sort", f.sort]);
  return entries;
}

/** Counts active facet dropdowns (excluding search query and sort). */
export function countActiveCatalogFacets(f: CatalogFilters): number {
  return FACET_KEYS.filter((k) => Boolean(f[k])).length;
}

/** Returns true when any search text, facet filter, or non-default sort is active. */
export function isCatalogFiltered(f: CatalogFilters): boolean {
  return Boolean(f.q.trim()) || f.sort !== "newest" || countActiveCatalogFacets(f) > 0;
}

/** Filters and sorts public catalog articles according to the active filter state. */
export function applyCatalogFilters(articles: PublicArticle[], f: CatalogFilters): PublicArticle[] {
  const q = f.q.trim().toLowerCase();
  const list = articles.filter(
    (a) =>
      (!q || [a.name, a.code, a.brand, a.fabric, a.pattern, a.style].some((v) => v?.toLowerCase().includes(q))) &&
      (!f.garment || a.garment === f.garment) &&
      (!f.style || a.style === f.style) &&
      (!f.fabric || a.fabric === f.fabric) &&
      (!f.pattern || a.pattern === f.pattern) &&
      (!f.brand || a.brand === f.brand) &&
      (!f.colour || a.colours.some((c) => c.name === f.colour)) &&
      (!f.size || a.sizes.includes(f.size)),
  );
  return f.sort === "name"
    ? [...list].sort((a, b) => a.name.localeCompare(b.name))
    : [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
