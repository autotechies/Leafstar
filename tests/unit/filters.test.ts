import { describe, expect, it } from "vitest";
import {
  buildFilterUrl,
  MAX_FILTER_QUERY_LENGTH,
  pickAllowedValue,
  sanitizeSearchQuery,
} from "@/lib/url-filters";
import {
  applyCatalogFilters,
  catalogFiltersFromParams,
  catalogFiltersToEntries,
  DEFAULT_CATALOG_FILTERS,
  isCatalogFiltered,
} from "@/modules/site/catalog-filters";
import type { PublicArticle } from "@/modules/site/data";
import {
  applyFilters,
  defaultFilters,
  filtersFromParams,
  hasActiveInventoryFilters,
  inventoryFiltersToEntries,
} from "@/modules/inventory/status";
import type { InvArticle } from "@/modules/inventory/queries";
import {
  buyersFiltersFromParams,
  buyersFiltersToEntries,
  DEFAULT_BUYERS_FILTERS,
  filterBuyers,
  isBuyersFiltered,
} from "@/modules/crm/buyer-filters";
import type { BuyerRow } from "@/modules/crm/types";

const sampleCatalog: PublicArticle[] = [
  {
    id: "1",
    code: "LS-SH-0101",
    name: "Oxford Formal Shirt",
    garment: "Shirt",
    category: "upperwear",
    brand: "Leaf Star",
    fabric: "Cotton",
    pattern: "Solid",
    style: "Formal",
    moq: 50,
    lotSize: null,
    description: null,
    featured: false,
    sizes: ["M", "L"],
    photos: [],
    availability: "in_stock",
    createdAt: "2026-10-02T00:00:00Z",
    colours: [{ id: "c1", name: "Navy", hex: "#1C2B4A", sizes: ["M", "L"], photos: [] }],
  },
  {
    id: "2",
    code: "LS-PN-0201",
    name: "Chino Stretch Pant",
    garment: "Pant",
    category: "lowerwear",
    brand: "Urban Line",
    fabric: "Twill",
    pattern: "Solid",
    style: "Casual",
    moq: 50,
    lotSize: null,
    description: null,
    featured: false,
    sizes: ["L", "XL"],
    photos: [],
    availability: "in_stock",
    createdAt: "2026-10-01T00:00:00Z",
    colours: [{ id: "c2", name: "Khaki", hex: "#C3B091", sizes: ["L", "XL"], photos: [] }],
  },
];

const sampleInventory: InvArticle[] = [
  {
    id: "a1",
    code: "LS-SH-0101",
    name: "Oxford Formal Shirt",
    garment: "Shirt",
    brandId: "brand-1",
    brandName: "Leaf Star",
    brandPublic: true,
    fabric: "Cotton",
    pattern: "Solid",
    style: "Formal",
    description: null,
    moq: 50,
    lotSize: null,
    isPublic: true,
    isActive: true,
    isFeatured: false,
    updatedAt: "2026-10-01T00:00:00Z",
    cover: null,
    totalPieces: 40,
    lowCount: 0,
    outCount: 0,
    colours: [],
  },
  {
    id: "a2",
    code: "LS-PN-0201",
    name: "Chino Stretch Pant",
    garment: "Pant",
    brandId: "brand-2",
    brandName: "Urban Line",
    brandPublic: true,
    fabric: "Twill",
    pattern: "Solid",
    style: "Casual",
    description: null,
    moq: 50,
    lotSize: null,
    isPublic: true,
    isActive: true,
    isFeatured: false,
    updatedAt: "2026-10-01T00:00:00Z",
    cover: null,
    totalPieces: 0,
    lowCount: 0,
    outCount: 1,
    colours: [],
  },
];

const sampleBuyers: BuyerRow[] = [
  {
    id: "b1",
    name: "Meera Traders",
    businessName: "Meera Apparels",
    phone: "919811122233",
    email: null,
    instagram: null,
    city: "Mumbai",
    gstin: null,
    creditLimit: null,
    paymentTermsDays: null,
    notes: null,
    customerTier: "vip_wholesaler",
    tags: [],
    aiProfile: null,
    lastEvaluatedAt: null,
    totalPieces: 200,
    totalValue: null,
    billCount: 2,
    lastPurchase: null,
    bills: [],
  },
  {
    id: "b2",
    name: "Kiran Garments",
    businessName: "Kiran Store",
    phone: "919822233344",
    email: null,
    instagram: null,
    city: "Surat",
    gstin: null,
    creditLimit: null,
    paymentTermsDays: null,
    notes: null,
    customerTier: "active_retailer",
    tags: [],
    aiProfile: null,
    lastEvaluatedAt: null,
    totalPieces: 50,
    totalValue: null,
    billCount: 1,
    lastPurchase: null,
    bills: [],
  },
];

describe("url-filters security helpers", () => {
  it("strips control characters and clamps oversized search queries", () => {
    const raw = `hello\u0000\u0007world${"x".repeat(200)}`;
    const cleaned = sanitizeSearchQuery(raw);
    expect(cleaned).toHaveLength(MAX_FILTER_QUERY_LENGTH);
    expect(cleaned.startsWith("helloworld")).toBe(true);
    expect(cleaned).not.toMatch(/[\u0000-\u001F\u007F]/);
  });

  it("allowlists enum values and rejects unknown inputs", () => {
    expect(pickAllowedValue("name", ["newest", "name"] as const, "newest")).toBe("name");
    expect(pickAllowedValue("<script>", ["newest", "name"] as const, "newest")).toBe("newest");
  });

  it("builds safe same-origin relative URLs and strips protocol-relative paths", () => {
    expect(buildFilterUrl("/admin/inventory", [["stock", "out"], ["q", ""]]) ).toBe("/admin/inventory?stock=out");
    expect(buildFilterUrl("/admin/inventory", [])).toBe("/admin/inventory");
    expect(buildFilterUrl("//evil.example", [["q", "test"]])).toBe("/?q=test");
  });
});

describe("Catalog filters & reset", () => {
  it("detects search, facet filters, and non-default sort as active", () => {
    expect(isCatalogFiltered(DEFAULT_CATALOG_FILTERS)).toBe(false);
    expect(isCatalogFiltered({ ...DEFAULT_CATALOG_FILTERS, q: "Oxford" })).toBe(true);
    expect(isCatalogFiltered({ ...DEFAULT_CATALOG_FILTERS, sort: "name" })).toBe(true);
    expect(isCatalogFiltered({ ...DEFAULT_CATALOG_FILTERS, garment: "Shirt" })).toBe(true);
  });

  it("allowlists URL params against real catalog values and restores all articles on reset", () => {
    const parsed = catalogFiltersFromParams(
      { q: "Oxford", garment: "Shirt", sort: "name", style: "<script>alert(1)</script>" },
      sampleCatalog,
    );
    expect(parsed.q).toBe("Oxford");
    expect(parsed.garment).toBe("Shirt");
    expect(parsed.sort).toBe("name");
    expect(parsed.style).toBe("");
    expect(applyCatalogFilters(sampleCatalog, parsed)).toHaveLength(1);

    // Resetting restores the full unfiltered dataset and clears URL params.
    expect(applyCatalogFilters(sampleCatalog, DEFAULT_CATALOG_FILTERS)).toHaveLength(2);
    expect(catalogFiltersToEntries(DEFAULT_CATALOG_FILTERS)).toEqual([]);
  });
});

describe("Inventory filters & reset", () => {
  it("validates URL params and restores full dataset on reset", () => {
    const brandIds = new Set(["brand-1", "brand-2"]);
    const parsed = filtersFromParams(
      { stock: "out", brand: "unknown-id", visibility: "bad-value", q: "Pant" },
      brandIds,
    );
    expect(parsed).toEqual({ q: "Pant", garment: "", brand: "", visibility: "", stock: "out" });
    expect(hasActiveInventoryFilters(parsed)).toBe(true);
    expect(applyFilters(sampleInventory, parsed).map((a) => a.code)).toEqual(["LS-PN-0201"]);
    expect(inventoryFiltersToEntries(parsed)).toEqual([["q", "Pant"], ["stock", "out"]]);

    expect(hasActiveInventoryFilters(defaultFilters)).toBe(false);
    expect(applyFilters(sampleInventory, defaultFilters)).toHaveLength(2);
    expect(inventoryFiltersToEntries(defaultFilters)).toEqual([]);
  });
});

describe("Buyers filters & reset", () => {
  it("validates tier param and restores all buyers on reset", () => {
    const tampered = buyersFiltersFromParams({ q: "Meera", tier: "superadmin" });
    expect(tampered).toEqual({ q: "Meera", tier: "all" });

    const active = buyersFiltersFromParams({ q: "Mumbai", tier: "vip_wholesaler" });
    expect(isBuyersFiltered(active)).toBe(true);
    expect(filterBuyers(sampleBuyers, active).map((b) => b.id)).toEqual(["b1"]);
    expect(buyersFiltersToEntries(active)).toEqual([["q", "Mumbai"], ["tier", "vip_wholesaler"]]);

    expect(isBuyersFiltered(DEFAULT_BUYERS_FILTERS)).toBe(false);
    expect(filterBuyers(sampleBuyers, DEFAULT_BUYERS_FILTERS)).toHaveLength(2);
    expect(buyersFiltersToEntries(DEFAULT_BUYERS_FILTERS)).toEqual([]);
  });
});
