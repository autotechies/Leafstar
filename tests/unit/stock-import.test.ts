import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildTemplate, checkImport, toImportPayload, UnreadableSheetError } from "@/modules/stock/importer";

const brands = [
  { id: "11111111-1111-4111-8111-111111111111", code: "LS", name: "Leaf Star" },
  { id: "22222222-2222-4222-8222-222222222222", code: "RW", name: "Royal Wear" },
];

describe("Excel & unformatted stock import", () => {
  it("parses the official template cleanly", async () => {
    const buf = await buildTemplate();
    const res = await checkImport(buf, "template.xlsx", brands);
    expect(res.problems).toEqual([]);
    expect(res.rows).toHaveLength(3);
    expect(res.summary.pieces).toBe(180);
    expect(res.summary.articles).toBe(2);
  });

  it("handles unformatted sheets with title rows, reordered columns, formulas, 'pcs', and total rows", async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Raw Stock");
    sheet.addRow(["Factory Stock Report — Nov 2026"]);
    sheet.addRow([]);
    sheet.addRow(["Qty", "Item Name", "Category", "Color", "Size", "Brand Name"]);
    sheet.addRow(["40 pcs", "Royal Linen", "Shirts", "Teal Green", "M", "Royal Wear"]);
    sheet.addRow([{ formula: "20+10", result: 30 }, "Royal Linen", "Shirts", "Teal Green", "L", "Royal Wear"]);
    sheet.addRow([25, "Cargo Trouser", "Pants", "Navy", "XL", "Leaf Star"]);
    sheet.addRow(["Total", "", "", "", "", 95]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const res = await checkImport(buf, "messy.xlsx", brands);
    expect(res.problems).toEqual([]);
    expect(res.rows).toHaveLength(3);
    expect(res.rows[0].code).toBe("RW-SH-0001");
    expect(res.rows[0].colourCode).toBe("TGR");
    expect(res.rows[0].pieces).toBe(40);
    expect(res.rows[1].code).toBe("RW-SH-0001");
    expect(res.rows[1].pieces).toBe(30);
    expect(res.rows[2].code).toBe("LS-PN-0001");
    expect(res.summary.pieces).toBe(95);
  });

  it("supports matrix spreadsheets with S, M, L, XL, XXL columns and grouped blank rows", async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Matrix");
    sheet.addRow(["Brand", "Product", "Type", "Shade", "S", "M", "L", "XL"]);
    sheet.addRow(["Royal Wear", "Oxford Check", "Shirt", "Navy", 10, 20, 30, ""]);
    sheet.addRow(["", "", "", "Bottle Green", "", 15, 25, 10]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const res = await checkImport(buf, "matrix.xlsx", brands);
    expect(res.problems).toEqual([]);
    expect(res.summary.layout).toBe("matrix");
    expect(res.rows).toHaveLength(6);
    expect(res.rows.every((r) => r.code === "RW-SH-0001")).toBe(true);
    expect(res.summary.pieces).toBe(110);

    const payload = toImportPayload(res.rows, { code: "IMP-1", producedOn: "2026-11-26", notes: "matrix" });
    expect(payload.articles).toHaveLength(1);
    expect(payload.articles[0].colors).toHaveLength(2);
  });

  it("flags template errors (unknown brand, bad code, missing 3-letter colour code when column exists)", async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Stock");
    sheet.addRow(["Article code", "Article name", "Type", "Brand", "Fabric", "Pattern", "Colour", "Colour code", "Colour hex", "Size", "Pieces"]);
    sheet.addRow(["LS-SH-7100", "Import Shirt", "Shirt", "No Such Brand", "Cotton", "Solid", "Navy", "", "", "L", 10]);
    sheet.addRow(["LS-XX-7100", "Bad Code", "Shirt", "Leaf Star", "", "", "Navy", "", "", "L", 5]);
    sheet.addRow(["LS-SH-7101", "Odd Colour", "Shirt", "Leaf Star", "", "", "Teal Green", "", "", "M", 5]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const res = await checkImport(buf, "bad.xlsx", brands);
    expect(new Set(res.problems.map((p) => p.line)).size).toBe(3);
    expect(res.problems.some((p) => /No Such Brand/.test(p.message))).toBe(true);
    expect(res.problems.some((p) => /Article code "LS-XX-7100"/.test(p.message))).toBe(true);
    expect(res.problems.some((p) => /needs a 3-letter code/.test(p.message))).toBe(true);
  });

  it("refuses old .xls files cleanly", async () => {
    await expect(checkImport(Buffer.from("old"), "legacy.xls", brands)).rejects.toThrow(UnreadableSheetError);
  });
});
