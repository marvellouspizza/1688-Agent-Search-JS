import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { PROCUREMENT_HEADERS } from "../../../src/sourcing/sheet-parser";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["1688 商品采购表"],
    ["请勿修改第 3 行表头；从第 4 行开始填写商品。"],
    [...PROCUREMENT_HEADERS],
    ["", "示例：不锈钢保温杯", "500ml 带提手", "", 20, "个", "食品接触级", ""],
  ]);
  sheet["!cols"] = [{ wch: 14 }, { wch: 24 }, { wch: 28 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 30 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(workbook, sheet, "采购表");
  const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename*=UTF-8''1688-procurement-template.xlsx",
      "Cache-Control": "no-store",
    },
  });
}
