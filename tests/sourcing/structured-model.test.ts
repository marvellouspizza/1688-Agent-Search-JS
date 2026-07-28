import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PurchaseConfig } from "../../src/config";
import { CODEX_PROVIDER, OPENAI_PROVIDER } from "../../src/config";
import { createResponsesModelClient } from "../../src/providers/responses-model";

vi.mock("../../src/providers/codex-auth", () => ({
  buildCodexChatGptHeaders: () => ({ Authorization: "Bearer test-token", "Content-Type": "application/json" }),
  loadLocalCodexChatGptAuth: () => ({ accessToken: "test-token" }),
  refreshLocalCodexAuth: vi.fn(),
}));

const config: PurchaseConfig = {
  provider: OPENAI_PROVIDER,
  model: "test-model",
  requestTimeoutSeconds: 5,
  searxngBaseUrl: "http://127.0.0.1:8888",
  searxngTimeoutSeconds: 5,
};

describe("Responses model client", () => {
  beforeEach(() => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("forces the one named function with strict arguments", async () => {
    let body: Record<string, unknown> = {};
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json({
        status: "completed",
        output: [{ type: "function_call", call_id: "call_1", name: "web_search", arguments: "{\"query\":\"杯子\",\"limit\":20}" }],
      });
    });
    const client = createResponsesModelClient(config, { fetchImpl: fetchImpl as typeof fetch });
    await expect(client.requireToolCall({
      instructions: "必须搜索",
      input: [{ role: "user", content: "{}" }],
      tool: {
        name: "web_search",
        description: "search",
        parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
      },
    })).resolves.toEqual({ callId: "call_1", name: "web_search", arguments: { query: "杯子", limit: 20 } });
    expect(body.tool_choice).toEqual({ type: "function", name: "web_search" });
    expect(body.parallel_tool_calls).toBe(false);
    expect(body.tools).toEqual([expect.objectContaining({ type: "function", name: "web_search", strict: true })]);
  });

  it.each([
    { output: [{ type: "message", content: [{ type: "output_text", text: "不用搜索" }] }] },
    { output: [
      { type: "function_call", call_id: "1", name: "web_search", arguments: "{}" },
      { type: "function_call", call_id: "2", name: "web_search", arguments: "{}" },
    ] },
  ])("rejects output that is not exactly one function call", async ({ output }) => {
    const client = createResponsesModelClient(config, {
      fetchImpl: vi.fn(async () => Response.json({ status: "completed", output })) as typeof fetch,
    });
    await expect(client.requireToolCall({
      instructions: "必须搜索",
      input: [],
      tool: { name: "web_search", description: "search", parameters: { type: "object" } },
    })).rejects.toThrow(/必须且只能调用一次/u);
  });

  it("rejects malformed tool arguments", async () => {
    const client = createResponsesModelClient(config, {
      fetchImpl: vi.fn(async () => Response.json({
        status: "completed",
        output: [{ type: "function_call", call_id: "1", name: "web_search", arguments: "not-json" }],
      })) as typeof fetch,
    });
    await expect(client.requireToolCall({
      instructions: "必须搜索",
      input: [],
      tool: { name: "web_search", description: "search", parameters: { type: "object" } },
    })).rejects.toThrow(/不是有效 JSON/u);
  });

  it("duplicates the JSON schema in instructions and validates the parsed value", async () => {
    let body: Record<string, unknown> = {};
    const client = createResponsesModelClient(config, {
      fetchImpl: vi.fn(async (_url, init) => {
        body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "{\"name\":\"杯子\"}" }] }] });
      }) as typeof fetch,
    });
    const schema = { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false };
    await expect(client.completeJson({
      instructions: "只返回 JSON",
      input: [],
      schemaName: "result",
      schema,
      parse: (value) => {
        if (typeof value !== "object" || value === null || !("name" in value)) throw new Error("invalid");
        return value;
      },
    })).resolves.toEqual({ name: "杯子" });
    expect(body.instructions).toContain(JSON.stringify(schema));
    expect(body.text).toEqual({ format: { type: "json_schema", name: "result", strict: true, schema } });
  });

  it("rejects prose-wrapped JSON", async () => {
    const client = createResponsesModelClient(config, {
      fetchImpl: vi.fn(async () => Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "结果：{\"ok\":true}" }] }] })) as typeof fetch,
    });
    await expect(client.completeJson({
      instructions: "JSON",
      input: [],
      schemaName: "result",
      schema: { type: "object" },
      parse: (value) => value,
    })).rejects.toThrow(/不是有效 JSON/u);
  });

  it("sends plain chat with store disabled and no tools", async () => {
    let body: Record<string, unknown> = {};
    const client = createResponsesModelClient(config, {
      fetchImpl: vi.fn(async (_url, init) => {
        body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Response.json({
          status: "completed",
          output: [{ type: "message", content: [{ type: "output_text", text: "你好，我能帮你梳理采购需求。" }] }],
        });
      }) as typeof fetch,
    });
    await expect(client.completeText({
      instructions: "普通采购对话",
      input: [{ role: "user", content: "你好" }],
    })).resolves.toBe("你好，我能帮你梳理采购需求。");
    expect(body).toMatchObject({ store: false, stream: false, tools: [], tool_choice: "none", parallel_tool_calls: false });
  });

  it("uses streaming Codex transport while still exposing no chat tools", async () => {
    let body: Record<string, unknown> = {};
    const codexConfig: PurchaseConfig = { ...config, provider: CODEX_PROVIDER };
    const client = createResponsesModelClient(codexConfig, {
      fetchImpl: vi.fn(async (_url, init) => {
        body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        const stream = [
          'data: {"type":"response.output_item.done","item":{"type":"message","content":[{"type":"output_text","text":"你好"}]}}',
          "",
          'data: {"type":"response.completed","response":{"status":"completed"}}',
          "",
          "data: [DONE]",
          "",
        ].join("\n");
        return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
      }) as typeof fetch,
    });
    await expect(client.completeText({ instructions: "聊天", input: [{ role: "user", content: "你好" }] }))
      .resolves.toBe("你好");
    expect(body.stream).toBe(true);
    expect(body).not.toHaveProperty("tools");
    expect(body).not.toHaveProperty("tool_choice");
    expect(body).not.toHaveProperty("parallel_tool_calls");
  });

  it("rejects an incomplete Codex JSON compatibility response", async () => {
    const codexConfig: PurchaseConfig = { ...config, provider: CODEX_PROVIDER };
    const client = createResponsesModelClient(codexConfig, {
      fetchImpl: vi.fn(async () => Response.json({
        status: "incomplete",
        output: [{ type: "message", content: [{ type: "output_text", text: "partial" }] }],
      })) as typeof fetch,
    });
    await expect(client.completeText({ instructions: "聊天", input: [{ role: "user", content: "你好" }] }))
      .rejects.toThrow(/未成功完成/u);
  });
});
