import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";

import { parseProcurementWorkbook, PROCUREMENT_HEADERS } from "../../src/sourcing/sheet-parser";

function workbookBytes(rows: unknown[][], configure?: (sheet: XLSX.WorkSheet) => void): ArrayBuffer {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  configure?.(sheet);
  XLSX.utils.book_append_sheet(workbook, sheet, "采购表");
  const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx", cellFormula: true }) as ArrayBuffer;
  return bytes;
}

describe("procurement workbook parser", () => {
  it("finds the fixed header after decorative rows and preserves row values", () => {
    const result = parseProcurementWorkbook(workbookBytes([
      ["采购清单"],
      ["填写说明"],
      [...PROCUREMENT_HEADERS],
      ["普票", "不锈钢保温杯", "500ml", "", 20, "个", "食品接触级", "上海"],
    ]));
    expect(result).toEqual([expect.objectContaining({
      sourceRow: 4,
      invoiceType: "普票",
      name: "不锈钢保温杯",
      specification: "500ml",
      quantity: 20,
      notes: "食品接触级",
    })]);
  });

  it("ignores a real DISPIMG formula even when the cell has a cached value", () => {
    const result = parseProcurementWorkbook(workbookBytes([
      [...PROCUREMENT_HEADERS],
      ["", "工业接头", "DN20", "", 5, "个", "cached image label", ""],
    ], (sheet) => {
      sheet.G2 = { t: "s", v: "cached image label", f: "_xlfn.DISPIMG(\"image-id\")" };
    }));
    expect(result[0]?.notes).toBe("");
  });

  it("rejects a workbook whose ordered headers differ", () => {
    expect(() => parseProcurementWorkbook(workbookBytes([
      ["名称", "发票种类", "规格型号", "品牌", "数量", "单位", "备注/附件", "收货地址"],
      ["杯子"],
    ]))).toThrow(/表头必须按固定顺序/u);
  });

  it("rejects a sparse worksheet whose declared range could exhaust memory", () => {
    const bytes = workbookBytes([
      [...PROCUREMENT_HEADERS],
      ["", "杯子", "", "", 1, "个", "", ""],
    ], (sheet) => {
      sheet["!ref"] = "A1:H100000";
    });
    expect(() => parseProcurementWorkbook(bytes)).toThrow(/有效范围最多 520 行/u);
  });
});
