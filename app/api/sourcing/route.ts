import { NextResponse } from "next/server";

import {
  isSameOriginRequest,
  readBoundedRequestBytes,
  RequestTooLargeError,
} from "../../../src/http/request-safety";
import { REQUEST_COUNT_MAX, REQUEST_COUNT_MIN, type ProcurementItem } from "../../../src/sourcing/contracts";
import {
  MAX_UPLOAD_BYTES,
  parseProcurementWorkbook,
} from "../../../src/sourcing/sheet-parser";
import { procurementItemFromQuery, runSourcingRequest } from "../../../src/sourcing/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MULTIPART_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024;

export async function POST(request: Request): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "拒绝跨站采购请求" }, { status: 403 });
  }
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BYTES) {
    return NextResponse.json({ error: "请求体过大；采购表不能超过 10 MiB" }, { status: 413 });
  }

  let requestedCount: number;
  let items: ProcurementItem[];
  try {
    const form = await readBoundedMultipartForm(request);
    const queryValues = form.getAll("query");
    const fileValues = form.getAll("file");
    const countValues = form.getAll("requestedCount");
    if (queryValues.length > 1 || fileValues.length > 1 || countValues.length !== 1) {
      throw new Error("query、file 和 requestedCount 均不允许重复提交");
    }
    const queryValue = queryValues[0];
    const fileValue = fileValues[0];
    if (queryValue !== undefined && typeof queryValue !== "string") throw new Error("query 必须是文本");
    if (fileValue !== undefined && !(fileValue instanceof File)) throw new Error("file 必须是上传文件");
    requestedCount = parseRequestedCount(countValues[0] ?? null);
    const query = typeof queryValue === "string" ? queryValue.trim() : "";
    const file = fileValue instanceof File && fileValue.size > 0 ? fileValue : null;
    if (query.length > 500) throw new Error("文本搜索最多 500 个字符");
    if ((query ? 1 : 0) + (file ? 1 : 0) !== 1) throw new Error("文本搜索和采购表必须二选一");

    if (file) {
      if (file.size > MAX_UPLOAD_BYTES) throw new Error("采购表不能超过 10 MiB");
      if (!/\.(?:xlsx|xls)$/iu.test(file.name)) throw new Error("只支持 .xlsx 或 .xls 采购表");
      items = parseProcurementWorkbook(await file.arrayBuffer());
    } else {
      items = [procurementItemFromQuery(query)];
    }
  } catch (error) {
    return NextResponse.json(
      { error: safeError(error) },
      { status: error instanceof RequestTooLargeError ? 413 : 400 },
    );
  }

  try {
    const result = await runSourcingRequest({ items, requestedCount });
    return NextResponse.json(result, { status: result.status === "completed" ? 200 : 422 });
  } catch (error) {
    return NextResponse.json({ error: safeError(error) }, { status: 503 });
  }
}

async function readBoundedMultipartForm(request: Request): Promise<FormData> {
  const body = await readBoundedRequestBytes(request, MAX_MULTIPART_BYTES, "请求体过大；采购表不能超过 10 MiB");
  return await new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body,
  }).formData();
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
