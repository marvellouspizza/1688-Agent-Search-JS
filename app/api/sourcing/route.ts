import { NextResponse } from "next/server";

import { REQUEST_COUNT_MAX, REQUEST_COUNT_MIN, type ProcurementItem } from "../../../src/sourcing/contracts";
import {
  MAX_UPLOAD_BYTES,
  parseProcurementWorkbook,
} from "../../../src/sourcing/sheet-parser";
import { procurementItemFromQuery, runSourcingRequest } from "../../../src/sourcing/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  let requestedCount: number;
  let items: ProcurementItem[];
  try {
    const form = await request.formData();
    const queryValue = form.get("query");
    const fileValue = form.get("file");
    requestedCount = parseRequestedCount(form.get("requestedCount"));
    const query = typeof queryValue === "string" ? queryValue.trim() : "";
    const file = fileValue instanceof File && fileValue.size > 0 ? fileValue : null;
    if ((query ? 1 : 0) + (file ? 1 : 0) !== 1) throw new Error("文本搜索和采购表必须二选一");

    if (file) {
      if (file.size > MAX_UPLOAD_BYTES) throw new Error("采购表不能超过 10 MiB");
      if (!/\.(?:xlsx|xls)$/iu.test(file.name)) throw new Error("只支持 .xlsx 或 .xls 采购表");
      items = parseProcurementWorkbook(await file.arrayBuffer());
    } else {
      items = [procurementItemFromQuery(query)];
    }
  } catch (error) {
    return NextResponse.json({ error: safeError(error) }, { status: 400 });
  }

  try {
    const result = await runSourcingRequest({ items, requestedCount });
    return NextResponse.json(result, { status: result.status === "completed" ? 200 : 422 });
  } catch (error) {
    return NextResponse.json({ error: safeError(error) }, { status: 503 });
  }
}

function parseRequestedCount(value: FormDataEntryValue | null): number {
  const count = typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isInteger(count) || count < REQUEST_COUNT_MIN || count > REQUEST_COUNT_MAX) {
    throw new Error(`商品链接数量必须在 ${REQUEST_COUNT_MIN} 到 ${REQUEST_COUNT_MAX} 之间`);
  }
  return count;
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 1_000) : "请求失败";
}
