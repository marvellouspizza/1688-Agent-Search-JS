import { describe, expect, it, vi } from "vitest";

import type { PurchaseConfig } from "../../src/config";
import type { ResponsesModelClient } from "../../src/providers/responses-model";
import { runChatRequest } from "../../src/chat/service";

const config: PurchaseConfig = {
  provider: "openai-api",
  model: "test-model",
  requestTimeoutSeconds: 5,
  searxngBaseUrl: "http://127.0.0.1:8888",
  searxngTimeoutSeconds: 5,
};

function modelReturning(reply: string): ResponsesModelClient {
  return {
    completeText: vi.fn(async () => reply),
    completeJson: vi.fn(),
    requireToolCall: vi.fn(),
  } as unknown as ResponsesModelClient;
}

describe("chat service", () => {
  it("returns ordinary chat text unchanged", async () => {
    await expect(runChatRequest({
      messages: [{ role: "user", content: "你好" }],
      config,
      model: modelReturning("你好，我可以帮你梳理采购需求。"),
    })).resolves.toEqual({ reply: "你好，我可以帮你梳理采购需求。" });
  });

  it.each([
    "我找到这个：https://detail.1688.com/offer/123.html",
    "可以查看 detail.1688.com/offer/456.html",
    "请到 https://m.1688.com/offer/789.html",
  ])("deterministically blocks 1688 URLs in ordinary chat", async (modelReply) => {
    const result = await runChatRequest({
      messages: [{ role: "user", content: "给我链接" }],
      config,
      model: modelReturning(modelReply),
    });
    expect(result.reply).not.toContain("1688.com/offer");
    expect(result.reply).toContain("搜索 商品名称");
  });
});
