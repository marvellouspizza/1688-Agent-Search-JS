import type { PurchaseConfig } from "../config";
import { CODEX_PROVIDER, OPENAI_PROVIDER } from "../config";
import {
  buildCodexChatGptHeaders,
  loadLocalCodexChatGptAuth,
  refreshLocalCodexAuth,
} from "./codex-auth";
import { PurchaseInvalidResponse, PurchaseProviderError } from "./errors";

const CODEX_RESPONSES_URL = "https://chatgpt.com/backend-api/codex/responses";
const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const MAX_MODEL_RESPONSE_BYTES = 5_000_000;

export interface FunctionToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
}

export interface ResponsesModelClient {
  completeText(options: {
    readonly instructions: string;
    readonly input: readonly Record<string, unknown>[];
  }): Promise<string>;

  completeJson<T>(options: {
    readonly instructions: string;
    readonly input: readonly Record<string, unknown>[];
    readonly schemaName: string;
    readonly schema: Record<string, unknown>;
    readonly parse: (value: unknown) => T;
  }): Promise<T>;

  requireToolCall(options: {
    readonly instructions: string;
    readonly input: readonly Record<string, unknown>[];
    readonly tool: FunctionToolDefinition;
  }): Promise<{ callId: string; name: string; arguments: Record<string, unknown> }>;
}

export function createResponsesModelClient(
  config: PurchaseConfig,
  options: { readonly fetchImpl?: typeof fetch } = {},
): ResponsesModelClient {
  return new ResponsesModelClientImpl(config, options.fetchImpl ?? fetch);
}

class ResponsesModelClientImpl implements ResponsesModelClient {
  constructor(
    private readonly config: PurchaseConfig,
    private readonly fetchImpl: typeof fetch,
  ) {}

  async completeText(options: {
    readonly instructions: string;
    readonly input: readonly Record<string, unknown>[];
  }): Promise<string> {
    const response = await this.request({
      model: this.config.model,
      instructions: options.instructions,
      input: options.input,
      store: false,
      stream: false,
      tools: [],
      tool_choice: "none",
      parallel_tool_calls: false,
    });
    return extractVisibleText(response, "模型没有返回可见回复");
  }

  async completeJson<T>(options: {
    readonly instructions: string;
    readonly input: readonly Record<string, unknown>[];
    readonly schemaName: string;
    readonly schema: Record<string, unknown>;
    readonly parse: (value: unknown) => T;
  }): Promise<T> {
    const response = await this.request({
      model: this.config.model,
      instructions: [
        options.instructions,
        "必须只返回符合下列 JSON Schema 的 JSON，不得包含 Markdown 代码块、解释或额外字段：",
        JSON.stringify(options.schema),
      ].join("\n\n"),
      input: options.input,
      store: false,
      stream: false,
      tools: [],
      tool_choice: "none",
      parallel_tool_calls: false,
      text: {
        format: {
          type: "json_schema",
          name: options.schemaName,
          strict: true,
          schema: options.schema,
        },
      },
    });
    const output = response.output;
    if (!Array.isArray(output)) throw new PurchaseInvalidResponse("模型没有返回 output 列表");
    const textParts: string[] = [];
    for (const item of output) {
      if (!isRecord(item) || item.type !== "message" || !Array.isArray(item.content)) continue;
      for (const part of item.content) {
        if (!isRecord(part)) continue;
        if (part.type === "refusal" && typeof part.refusal === "string") {
          throw new PurchaseInvalidResponse(`模型拒绝生成结构化结果：${part.refusal.slice(0, 300)}`);
        }
        if (part.type === "output_text" && typeof part.text === "string") textParts.push(part.text);
      }
    }
    if (textParts.length !== 1) throw new PurchaseInvalidResponse("模型必须返回且只能返回一个结构化 JSON 文本");
    let parsed: unknown;
    try {
      parsed = JSON.parse(textParts[0]!);
    } catch (error) {
      throw new PurchaseInvalidResponse("模型结构化输出不是有效 JSON", { cause: error });
    }
    try {
      return options.parse(parsed);
    } catch (error) {
      throw new PurchaseInvalidResponse("模型结构化输出未通过程序校验", { cause: error });
    }
  }

  async requireToolCall(options: {
    readonly instructions: string;
    readonly input: readonly Record<string, unknown>[];
    readonly tool: FunctionToolDefinition;
  }): Promise<{ callId: string; name: string; arguments: Record<string, unknown> }> {
    const response = await this.request({
      model: this.config.model,
      instructions: options.instructions,
      input: options.input,
      store: false,
      stream: false,
      tools: [{
        type: "function",
        name: options.tool.name,
        description: options.tool.description,
        parameters: options.tool.parameters,
        strict: true,
      }],
      tool_choice: { type: "function", name: options.tool.name },
      parallel_tool_calls: false,
    });
    if (!Array.isArray(response.output)) throw new PurchaseInvalidResponse("模型没有返回 output 列表");
    const calls = response.output.filter((item): item is Record<string, unknown> => isRecord(item) && item.type === "function_call");
    if (calls.length !== 1) {
      throw new PurchaseInvalidResponse(`模型必须且只能调用一次 ${options.tool.name}，实际为 ${calls.length} 次`);
    }
    const call = calls[0]!;
    if (call.name !== options.tool.name) throw new PurchaseInvalidResponse(`模型调用了未授权工具：${String(call.name)}`);
    if (typeof call.call_id !== "string" || !call.call_id || typeof call.arguments !== "string") {
      throw new PurchaseInvalidResponse("模型工具调用格式无效");
    }
    let arguments_: unknown;
    try {
      arguments_ = JSON.parse(call.arguments);
    } catch (error) {
      throw new PurchaseInvalidResponse("模型工具参数不是有效 JSON", { cause: error });
    }
    if (!isRecord(arguments_)) throw new PurchaseInvalidResponse("模型工具参数必须是 JSON 对象");
    return { callId: call.call_id, name: options.tool.name, arguments: arguments_ };
  }

  private async request(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (this.config.provider === OPENAI_PROVIDER) return await this.requestOpenAi(payload);
    if (this.config.provider === CODEX_PROVIDER) return await this.requestCodex(payload);
    throw new PurchaseProviderError(`不支持的模型供应商：${this.config.provider}`);
  }

  private async requestOpenAi(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) throw new PurchaseProviderError("OpenAI API Key 尚未配置；请设置 OPENAI_API_KEY");
    return await this.fetchJson(OPENAI_RESPONSES_URL, payload, {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "as1688-web/2.0.0",
    }, "OpenAI");
  }

  private async requestCodex(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const codexPayload: Record<string, unknown> = { ...payload, stream: true };
    if (Array.isArray(codexPayload.tools) && codexPayload.tools.length === 0) {
      delete codexPayload.tools;
      delete codexPayload.tool_choice;
      delete codexPayload.parallel_tool_calls;
    }
    let auth = loadLocalCodexChatGptAuth();
    let response = await this.fetchResponse(CODEX_RESPONSES_URL, codexPayload, buildCodexChatGptHeaders(auth.accessToken), "Codex");
    if (response.status === 401) {
      auth = await refreshLocalCodexAuth({ fetchImpl: this.fetchImpl });
      response = await this.fetchResponse(CODEX_RESPONSES_URL, codexPayload, buildCodexChatGptHeaders(auth.accessToken), "Codex");
    }
    return await this.parseCodexResponse(response);
  }

  private async fetchJson(
    url: string,
    payload: Record<string, unknown>,
    headers: Record<string, string>,
    label: string,
  ): Promise<Record<string, unknown>> {
    const response = await this.fetchResponse(url, payload, headers, label);
    return await this.parseResponse(response, label);
  }

  private async fetchResponse(
    url: string,
    payload: Record<string, unknown>,
    headers: Record<string, string>,
    label: string,
  ): Promise<Response> {
    try {
      return await this.fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.config.requestTimeoutSeconds * 1_000),
      });
    } catch (error) {
      throw new PurchaseProviderError(`${label} Responses 请求失败：${safeError(error)}`, { cause: error });
    }
  }

  private async parseResponse(response: Response, label: string): Promise<Record<string, unknown>> {
    const bytes = await readBoundedBytes(response, MAX_MODEL_RESPONSE_BYTES);
    let payload: unknown;
    try {
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      throw new PurchaseInvalidResponse(`${label} Responses 没有返回有效 JSON`, { cause: error });
    }
    if (!response.ok) {
      const detail = isRecord(payload) && isRecord(payload.error) && typeof payload.error.message === "string"
        ? `：${payload.error.message.slice(0, 500)}`
        : "";
      throw new PurchaseProviderError(`${label} Responses 请求失败（HTTP ${response.status}）${detail}`);
    }
    if (!isRecord(payload)) throw new PurchaseInvalidResponse(`${label} Responses 顶层格式无效`);
    if (payload.status !== undefined && payload.status !== "completed") {
      throw new PurchaseInvalidResponse(`${label} Responses 未成功完成`);
    }
    return payload;
  }

  private async parseCodexResponse(response: Response): Promise<Record<string, unknown>> {
    const bytes = await readBoundedBytes(response, MAX_MODEL_RESPONSE_BYTES);
    const text = new TextDecoder().decode(bytes);
    if (!response.ok) {
      throw new PurchaseProviderError(`Codex Responses 请求失败（HTTP ${response.status}）${httpErrorDetail(text)}`);
    }
    if (response.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch (error) {
        throw new PurchaseInvalidResponse("Codex Responses 没有返回有效 JSON", { cause: error });
      }
      if (!isRecord(payload)) throw new PurchaseInvalidResponse("Codex Responses 顶层格式无效");
      if (payload.status !== undefined && payload.status !== "completed") {
        throw new PurchaseInvalidResponse("Codex Responses 未成功完成");
      }
      return payload;
    }
    return parseCodexSse(text);
  }
}

async function readBoundedBytes(response: Response, maximum: number): Promise<Uint8Array> {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maximum) {
      await reader.cancel();
      throw new PurchaseInvalidResponse("模型响应过大");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractVisibleText(response: Record<string, unknown>, emptyMessage: string): string {
  if (!Array.isArray(response.output)) throw new PurchaseInvalidResponse("模型没有返回 output 列表");
  const textParts: string[] = [];
  for (const item of response.output) {
    if (!isRecord(item) || item.type !== "message" || !Array.isArray(item.content)) continue;
    for (const part of item.content) {
      if (!isRecord(part)) continue;
      if (part.type === "refusal" && typeof part.refusal === "string") {
        throw new PurchaseInvalidResponse(`模型拒绝回复：${part.refusal.slice(0, 300)}`);
      }
      if (part.type === "output_text" && typeof part.text === "string") textParts.push(part.text);
    }
  }
  const text = textParts.join("").trim();
  if (!text) throw new PurchaseInvalidResponse(emptyMessage);
  return text;
}

function parseCodexSse(text: string): Record<string, unknown> {
  let completed: Record<string, unknown> | undefined;
  const outputItems: Record<string, unknown>[] = [];
  const textDeltas: string[] = [];
  for (const block of text.split(/\r?\n\r?\n/gu)) {
    const data = block.split(/\r?\n/gu)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data || data === "[DONE]") continue;
    let event: unknown;
    try {
      event = JSON.parse(data);
    } catch (error) {
      throw new PurchaseInvalidResponse("Codex SSE 事件不是有效 JSON", { cause: error });
    }
    if (!isRecord(event)) continue;
    if (event.type === "error") {
      throw new PurchaseProviderError(typeof event.message === "string" ? event.message : "Codex Responses 流返回错误");
    }
    if (event.type === "response.output_item.done" && isRecord(event.item)) outputItems.push(event.item);
    else if (event.type === "response.output_text.delta" && typeof event.delta === "string") textDeltas.push(event.delta);
    else if (event.type === "response.completed" && isRecord(event.response)) completed = { ...event.response };
  }
  if (!completed) throw new PurchaseInvalidResponse("Codex Responses 流未返回完成事件");
  if (outputItems.length > 0) completed.output = outputItems;
  else if (textDeltas.length > 0) {
    completed.output = [{ type: "message", role: "assistant", content: [{ type: "output_text", text: textDeltas.join("") }] }];
  } else if (!Array.isArray(completed.output)) completed.output = [];
  if (completed.status !== undefined && completed.status !== "completed") {
    throw new PurchaseInvalidResponse("Codex Responses 未成功完成");
  }
  return completed;
}

function httpErrorDetail(text: string): string {
  const raw = text.trim().slice(0, 8_000);
  if (!raw) return "";
  try {
    const payload: unknown = JSON.parse(raw);
    if (isRecord(payload)) {
      if (isRecord(payload.error) && typeof payload.error.message === "string") return `：${payload.error.message.slice(0, 500)}`;
      if (typeof payload.detail === "string") return `：${payload.detail.slice(0, 500)}`;
      if (typeof payload.message === "string") return `：${payload.message.slice(0, 500)}`;
    }
  } catch {
    return "";
  }
  return "";
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
}
