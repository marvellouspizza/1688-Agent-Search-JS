import { NextResponse } from "next/server";

import { ChatRequestSchema } from "../../../src/chat/contracts";
import { runChatRequest } from "../../../src/chat/service";
import {
  isSameOriginRequest,
  readBoundedRequestBytes,
  RequestTooLargeError,
} from "../../../src/http/request-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CHAT_REQUEST_BYTES = 64 * 1024;

export async function POST(request: Request): Promise<NextResponse> {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "拒绝跨站对话请求" }, { status: 403 });
  }
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_CHAT_REQUEST_BYTES) {
    return NextResponse.json({ error: "对话请求不能超过 64 KiB" }, { status: 413 });
  }

  let messages;
  try {
    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      throw new Error("对话请求必须使用 application/json");
    }
    const bytes = await readBoundedRequestBytes(request, MAX_CHAT_REQUEST_BYTES, "对话请求不能超过 64 KiB");
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    messages = ChatRequestSchema.parse(payload).messages;
  } catch (error) {
    return NextResponse.json(
      { error: safeError(error) },
      { status: error instanceof RequestTooLargeError ? 413 : 400 },
    );
  }

  try {
    return NextResponse.json(await runChatRequest({ messages }), { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: safeError(error) }, { status: 503 });
  }
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 1_000) : "请求失败";
}
