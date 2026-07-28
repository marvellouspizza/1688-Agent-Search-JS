import { beforeEach, describe, expect, it, vi } from "vitest";

const { runChatRequestMock } = vi.hoisted(() => ({
  runChatRequestMock: vi.fn(),
}));

vi.mock("../../src/chat/service", () => ({ runChatRequest: runChatRequestMock }));

import { POST } from "../../app/api/chat/route";

function chatRequest(
  payload: unknown,
  headers: HeadersInit = {},
): Request {
  return new Request("http://localhost:3000/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", ...headers },
    body: JSON.stringify(payload),
  });
}

beforeEach(() => {
  runChatRequestMock.mockReset();
});

describe("POST /api/chat", () => {
  it("returns a normal assistant reply for valid same-origin history", async () => {
    runChatRequestMock.mockResolvedValue({ reply: "你好，我能帮你梳理采购需求。" });
    const messages = [
      { role: "user", content: "你好" },
      { role: "assistant", content: "你好，需要采购什么？" },
      { role: "user", content: "保温杯" },
    ];
    const response = await POST(chatRequest({ messages }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ reply: "你好，我能帮你梳理采购需求。" });
    expect(runChatRequestMock).toHaveBeenCalledWith({ messages });
  });

  it("rejects cross-origin requests before calling the model", async () => {
    const response = await POST(chatRequest(
      { messages: [{ role: "user", content: "你好" }] },
      { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
    ));
    expect(response.status).toBe(403);
    expect(runChatRequestMock).not.toHaveBeenCalled();
  });

  it("rejects invalid roles and media types", async () => {
    const invalidRoles = await POST(chatRequest({ messages: [{ role: "assistant", content: "你好" }] }));
    expect(invalidRoles.status).toBe(400);

    const wrongMedia = new Request("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "text/plain", Origin: "http://localhost:3000" },
      body: "你好",
    });
    expect((await POST(wrongMedia)).status).toBe(400);
    expect(runChatRequestMock).not.toHaveBeenCalled();
  });

  it("rejects a declared body over 64 KiB", async () => {
    const response = await POST(chatRequest(
      { messages: [{ role: "user", content: "你好" }] },
      { "Content-Length": String(65 * 1024) },
    ));
    expect(response.status).toBe(413);
    expect(runChatRequestMock).not.toHaveBeenCalled();
  });

  it("maps provider failures to HTTP 503", async () => {
    runChatRequestMock.mockRejectedValue(new Error("provider offline"));
    const response = await POST(chatRequest({ messages: [{ role: "user", content: "你好" }] }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: "provider offline" });
  });
});
