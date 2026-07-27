import * as XLSX from "xlsx";

import { ProcurementItemSchema, type ProcurementItem } from "./contracts";

export const PROCUREMENT_HEADERS = [
  "发票种类",
  "名称",
  "规格型号",
  "品牌",
  "数量",
  "单位",
  "备注/附件",
  "收货地址",
] as const;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_PROCUREMENT_ITEMS = 500;
const MAX_WORKSHEET_ROWS = MAX_PROCUREMENT_ITEMS + 20;
const MAX_WORKSHEET_COLUMNS = 64;

export function parseProcurementWorkbook(bytes: ArrayBuffer): ProcurementItem[] {
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("工作簿没有工作表");
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error("无法读取第一个工作表");
  assertSafeWorksheetRange(sheet);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: "",
    blankrows: true,
  });
  const headerIndex = rows.slice(0, 20).findIndex(isExactHeaderRow);
  if (headerIndex < 0) {
    throw new Error(`表头必须按固定顺序包含 8 列：${PROCUREMENT_HEADERS.join("、")}`);
  }

  const items: ProcurementItem[] = [];
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    if (row.every(isBlankCell)) continue;
    if (row.slice(PROCUREMENT_HEADERS.length).some((cell) => !isBlankCell(cell))) {
      throw new Error(`第 ${index + 1} 行在收货地址之后包含额外内容`);
    }
    const name = textCell(row[1]);
    if (!name) throw new Error(`第 ${index + 1} 行缺少名称`);
    items.push(ProcurementItemSchema.parse({
      sourceRow: index + 1,
      invoiceType: textCell(row[0]),
      name,
      specification: textCell(row[2]),
      brand: textCell(row[3]),
      quantity: quantityCell(row[4]),
      unit: textCell(row[5]),
      notes: isDispimgCell(sheet, index, 6) || isDispimg(row[6]) ? "" : textCell(row[6]),
      deliveryAddress: textCell(row[7]),
    }));
    if (items.length > MAX_PROCUREMENT_ITEMS) {
      throw new Error(`采购表最多支持 ${MAX_PROCUREMENT_ITEMS} 个有内容的商品行`);
    }
  }
  if (items.length === 0) throw new Error("采购表没有可搜索的商品行");
  return items;
}

function assertSafeWorksheetRange(sheet: XLSX.WorkSheet): void {
  const reference = sheet["!ref"];
  if (!reference) return;
  const range = XLSX.utils.decode_range(reference);
  const rowCount = range.e.r - range.s.r + 1;
  const columnCount = range.e.c - range.s.c + 1;
  if (rowCount > MAX_WORKSHEET_ROWS) {
    throw new Error(`工作表有效范围最多 ${MAX_WORKSHEET_ROWS} 行（含表头上方说明）`);
  }
  if (columnCount > MAX_WORKSHEET_COLUMNS) {
    throw new Error(`工作表有效范围不能超过 ${MAX_WORKSHEET_COLUMNS} 列`);
  }
}

function isExactHeaderRow(row: unknown[]): boolean {
  return PROCUREMENT_HEADERS.every((header, index) => textCell(row[index]) === header)
    && row.slice(PROCUREMENT_HEADERS.length).every(isBlankCell);
}

function quantityCell(value: unknown): string | number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = textCell(value);
  return text || null;
}

function textCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function isBlankCell(value: unknown): boolean {
  return textCell(value) === "";
}

function isDispimg(value: unknown): boolean {
  return /^=?\s*(?:_xlfn\.)?DISPIMG\s*\(/iu.test(textCell(value));
}

function isDispimgCell(sheet: XLSX.WorkSheet, rowIndex: number, columnIndex: number): boolean {
  const address = XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex });
  const formula = sheet[address]?.f;
  return typeof formula === "string" && /^(?:_xlfn\.)?DISPIMG\s*\(/iu.test(formula.trim());
}
