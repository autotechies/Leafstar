import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { ARTICLE_CODE, BRAND_CODE } from "@/modules/stock/constants";
import { emptyDraft, stepProblems } from "@/modules/stock/draft";
import { checkImport } from "@/modules/stock/importer";
import { newArticleSchema } from "@/modules/stock/schemas";

describe("brand-specific UID validation", () => {
  it("accepts valid 2–4 char brand codes", () => {
    for (const code of ["LS", "RW", "USW", "ZARA", "B2", "A1B2"]) {
      expect(BRAND_CODE.test(code)).toBe(true);
    }
    for (const bad of ["", "A", "ABCDE", "1A", "ls", "R-W"]) {
      expect(BRAND_CODE.test(bad)).toBe(false);
    }
  });

  it("accepts brand-prefixed article codes and rejects malformed ones", () => {
    for (const code of ["LS-SH-0101", "RW-SH-0001", "USW-PN-0042", "B2-SH-12345"]) {
      expect(ARTICLE_CODE.test(code)).toBe(true);
    }
    for (const bad of ["SH-0001", "A-SH-0001", "ABCDE-SH-0001", "RW-JK-0001", "RW-SH-01", "rw-sh-0001"]) {
      expect(ARTICLE_CODE.test(bad)).toBe(false);
    }
  });

  it("validates Step 0 draft and full article schema for non-LS brand prefixes", () => {
    const draft = emptyDraft("2026-11-26");
    draft.brandId = "11111111-1111-1111-1111-111111111111";
    draft.garment = "Shirt";
    draft.code = "RW-SH-0001";
    draft.name = "Royal Oxford Shirt";
    expect(stepProblems(draft, 0)).toEqual({});

    draft.code = "RW-PN-0001";
    expect(stepProblems(draft, 0)["article.code"]).toMatch(/-SH-/);

    const parsed = newArticleSchema.safeParse({
      article: {
        code: "RW-PN-0001",
        name: "Royal Chino",
        garment: "Pant",
        style: "Chino",
        brandId: "11111111-1111-4111-8111-111111111111",
        fabric: "Cotton",
        pattern: "Solid",
        description: null,
        moq: 50,
        lotSize: null,
        isFeatured: false,
        isPublic: false,
      },
      sizes: ["M", "L"],
      colours: [{ name: "Navy", code: "NVY", hex: "#1C2B4A", photos: [], stock: { M: 20, L: 30 } }],
      producedOn: "2026-11-26",
      notes: null,
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts non-LS brand codes in Excel stock import", async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Stock");
    sheet.addRow(["Article code", "Article name", "Type", "Brand", "Fabric", "Pattern", "Colour", "Colour code", "Colour hex", "Size", "Pieces"]);
    sheet.addRow(["RW-SH-0001", "Royal Linen Shirt", "Shirt", "Royal Wear", "Linen", "Solid", "Navy", "", "", "M", 50]);
    sheet.addRow(["USW-PN-0001", "Urban Cargo", "Pant", "Urban Street Wear", "Twill", "Solid", "Olive", "", "", "L", 30]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());

    const result = await checkImport(buffer, "stock.xlsx", [
      { id: "11111111-1111-1111-1111-111111111111", name: "Royal Wear" },
      { id: "22222222-2222-2222-2222-222222222222", name: "Urban Street Wear" },
    ]);
    expect(result.problems).toEqual([]);
    expect(result.rows.map((r) => r.code)).toEqual(["RW-SH-0001", "USW-PN-0001"]);
  });
});
