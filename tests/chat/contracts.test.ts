import { describe, expect, it } from "vitest";

import {
  CHAT_MAX_MESSAGES,
  CHAT_MAX_TOTAL_CHARACTERS,
  ChatRequestSchema,
  ChatResponseSchema,
} from "../../src/chat/contracts";

describe("chat contracts", () => {
  it("accepts an alternating conversation ending with the user", () => {
    expect(ChatRequestSchema.parse({
      messages: [
        { role: "user", content: "我想采购保温杯" },
        { role: "assistant", content: "需要什么容量？" },
        { role: "user", content: "500ml" },
      ],
    }).messages).toHaveLength(3);
  });

  it.each([
    [{ role: "assistant", content: "你好" }],
    [{ role: "user", content: "第一条" }, { role: "user", content: "第二条" }],
    [{ role: "user", content: "你好" }, { role: "assistant", content: "你好" }],
  ])("rejects invalid message ordering", (messages) => {
    expect(() => ChatRequestSchema.parse({ messages })).toThrow();
  });

  it("rejects too many messages and excessive aggregate content", () => {
    const tooMany = Array.from({ length: CHAT_MAX_MESSAGES + 1 }, (_, index) => ({
      role: index % 2 === 0 ? "user" as const : "assistant" as const,
      content: "x",
    }));
    expect(() => ChatRequestSchema.parse({ messages: tooMany })).toThrow();

    const longConversation = Array.from({ length: 11 }, (_, index) => ({
      role: index % 2 === 0 ? "user" as const : "assistant" as const,
      content: "x".repeat(4_000),
    }));
    expect(longConversation.reduce((sum, message) => sum + message.content.length, 0)).toBeGreaterThan(CHAT_MAX_TOTAL_CHARACTERS);
    expect(() => ChatRequestSchema.parse({ messages: longConversation })).toThrow();
  });

  it("accepts only a non-empty bounded reply", () => {
    expect(ChatResponseSchema.parse({ reply: "可以，我们先确认规格。" })).toEqual({ reply: "可以，我们先确认规格。" });
    expect(() => ChatResponseSchema.parse({ reply: "" })).toThrow();
    expect(() => ChatResponseSchema.parse({ reply: "x".repeat(12_001) })).toThrow();
  });
});
