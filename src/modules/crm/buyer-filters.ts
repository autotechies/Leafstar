import {
  pickAllowedValue,
  pickParam,
  sanitizeSearchQuery,
} from "@/lib/url-filters";
import { CUSTOMER_TIERS, type BuyerRow, type CustomerTier } from "./types";

export interface BuyersFilters {
  q: string;
  tier: "all" | CustomerTier;
}

export const DEFAULT_BUYERS_FILTERS: BuyersFilters = {
  q: "",
  tier: "all",
};

const ALLOWED_TIERS = ["all", ...CUSTOMER_TIERS] as const;

/** Parses and allowlists buyer filter parameters from Next.js searchParams or URLSearchParams. */
export function buyersFiltersFromParams(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
): BuyersFilters {
  return {
    q: sanitizeSearchQuery(pickParam(params, "q")),
    tier: pickAllowedValue(pickParam(params, "tier"), ALLOWED_TIERS, "all"),
  };
}

/** Serializes non-default buyer filters into URL query parameter entries. */
export function buyersFiltersToEntries(f: BuyersFilters): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  const q = sanitizeSearchQuery(f.q).trim();
  if (q) entries.push(["q", q]);
  if (f.tier !== "all") entries.push(["tier", f.tier]);
  return entries;
}

/** Returns true when a search query or non-default customer tier filter is active. */
export function isBuyersFiltered(f: BuyersFilters): boolean {
  return Boolean(f.q.trim()) || f.tier !== "all";
}

/** Filters buyers by selected tier and search query (name, business, phone, city). */
export function filterBuyers(buyers: BuyerRow[], f: BuyersFilters): BuyerRow[] {
  let list = buyers;
  if (f.tier !== "all") {
    list = list.filter((b) => b.customerTier === f.tier);
  }
  const q = f.q.trim().toLowerCase();
  if (q) {
    list = list.filter((b) =>
      [b.name, b.businessName, b.phone, b.city].some((v) => v?.toLowerCase().includes(q)),
    );
  }
  return list;
}
