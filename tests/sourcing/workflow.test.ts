import { afterEach, describe, expect, it, vi } from "vitest";

import type { PurchaseConfig } from "../../src/config";
import { PurchaseInvalidResponse, PurchaseProviderError } from "../../src/providers/errors";
import type { ResponsesModelClient } from "../../src/providers/responses-model";
import type { ProcurementItem } from "../../src/sourcing/contracts";
import type { LoadedSkill } from "../../src/sourcing/skill-loader";
import { sourceProcurementItem } from "../../src/sourcing/workflow";

const config: PurchaseConfig = {
  provider: "openai-api",
  model: "test",
  requestTimeoutSeconds: 5,
  searxngBaseUrl: "http://127.0.0.1:8888",
  searxngTimeoutSeconds: 5,
};

const item: ProcurementItem = {
  sourceRow: null,
  invoiceType: "",
  name: "不锈钢保温杯",
  specification: "500ml 带提手",
  brand: "",
  quantity: 20,
  unit: "个",
  notes: "食品接触级",
  deliveryAddress: "",
};

const skills: LoadedSkill[] = [
  { name: "1688-identify-product-keywords", version: "2.0.0", content: "IDENTIFY_SKILL_BODY", sha256: "a".repeat(64) },
  { name: "1688-find-product-links", version: "2.0.0", content: "SEARCH_SKILL_BODY", sha256: "b".repeat(64) },
];

class FakeModel implements ResponsesModelClient {
  readonly toolInstructions: string[] = [];
  readonly completeInstructions: string[] = [];
  private queryIndex = 0;

  constructor(
    private readonly queries: readonly string[],
    private readonly invalidRanking = false,
  ) {}

  async completeText(): Promise<string> {
    return "unused";
  }

  async completeJson<T>(options: Parameters<ResponsesModelClient["completeJson"]>[0]): Promise<T> {
    this.completeInstructions.push(options.instructions);
    if (options.schemaName === "identify_1688_product") {
      return options.parse({
        productName: "不锈钢保温杯",
        interpretation: "500ml 带提手保温杯",
        mustHave: ["500ml", "带提手"],
        avoid: ["塑料杯"],
      }) as T;
    }
    const input = JSON.parse(String(options.input[0]?.content)) as { candidates: Array<{ id: string }> };
    const ids = input.candidates.map((candidate) => candidate.id);
    return options.parse({
      selections: ids.map((sourceResultId) => ({
        sourceResultId: this.invalidRanking ? "candidate_999999" : sourceResultId,
        matchReason: "名称与规格匹配",
        missingOrUnclear: [],
      })),
    }) as T;
  }

  async requireToolCall(options: Parameters<ResponsesModelClient["requireToolCall"]>[0]) {
    this.toolInstructions.push(options.instructions);
    const query = this.queries[Math.min(this.queryIndex, this.queries.length - 1)] ?? "保温杯";
    this.queryIndex += 1;
    return { callId: `call_${this.queryIndex}`, name: "web_search", arguments: { query, limit: 20 } };
  }
}

function offer(id: number): Record<string, string> {
  return {
    title: `商品 ${id}`,
    url: `https://detail.1688.com/offer/${id}.html?trace=test`,
    content: `商品 ${id} 摘要`,
    engine: "test",
  };
}

function installSearch(resultsForQuery: (query: string) => Record<string, string>[]) {
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    return Response.json({ results: resultsForQuery(url.searchParams.get("q") ?? "") });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("exact-count 1688 workflow", () => {
  it("loads both skill bodies before forcing search and returns exactly 20 hydrated URLs", async () => {
    const fetchMock = installSearch(() => Array.from({ length: 20 }, (_, index) => offer(index + 1)));
    const model = new FakeModel(["不锈钢保温杯 500ml"]);
    const result = await sourceProcurementItem({ item, requestedCount: 20, skills, model, config });
    expect(result.status).toBe("completed");
    if (result.status !== "completed") throw new Error(result.reason);
    expect(result.results).toHaveLength(20);
    expect(new Set(result.results.map((entry) => entry.productUrl)).size).toBe(20);
    expect(result.results[0]?.productUrl).toBe("https://detail.1688.com/offer/1.html");
    expect(model.completeInstructions[0]).toContain("IDENTIFY_SKILL_BODY");
    expect(model.completeInstructions[0]).toContain("SEARCH_SKILL_BODY");
    expect(model.toolInstructions[0]).toContain("必须调用唯一可用的 web_search");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("corrects a duplicate model query without consuming the eight-search budget", async () => {
    installSearch((query) => query.startsWith("query-one") ? [offer(1)] : [offer(2)]);
    const model = new FakeModel(["query-one", "query-one", "query-two"]);
    const result = await sourceProcurementItem({ item, requestedCount: 2, skills, model, config });
    expect(result.status).toBe("completed");
    expect(result.queriesUsed).toHaveLength(2);
    expect(result.queriesUsed[0]).toMatch(/^query-one/u);
    expect(result.queriesUsed[1]).toMatch(/^query-two/u);
    expect(model.toolInstructions).toHaveLength(3);
    expect(model.toolInstructions[2]).toContain("上一次调用无效或重复");
  });

  it("fails clearly when eight distinct searches yield only 19 of 20 offers", async () => {
    installSearch((query) => {
      const index = Number(query.match(/query-(\d+)/u)?.[1] ?? 1);
      if (index <= 6) return [offer((index - 1) * 3 + 1), offer((index - 1) * 3 + 2), offer((index - 1) * 3 + 3)];
      return [offer(19)];
    });
    const model = new FakeModel(Array.from({ length: 8 }, (_, index) => `query-${index + 1}`));
    const result = await sourceProcurementItem({ item, requestedCount: 20, skills, model, config });
    expect(result).toMatchObject({ status: "failed", foundCount: 19 });
    expect(result.queriesUsed).toHaveLength(8);
    if (result.status !== "failed") throw new Error("expected failure");
    expect(result.reason).toContain("未达到 20 个");
  });

  it("never accepts a ranking ID absent from tool output", async () => {
    installSearch(() => [offer(1)]);
    const result = await sourceProcurementItem({
      item,
      requestedCount: 1,
      skills,
      model: new FakeModel(["保温杯"], true),
      config,
    });
    expect(result.status).toBe("failed");
    if (result.status !== "failed") throw new Error("expected failure");
    expect(result.reason).toContain("严格 JSON 校验");
  });

  it("retries a failed real search with a different query before surfacing infrastructure failure", async () => {
    const fetchMock = vi.fn(async () => { throw new Error("offline"); });
    vi.stubGlobal("fetch", fetchMock);
    await expect(sourceProcurementItem({
      item,
      requestedCount: 1,
      skills,
      model: new FakeModel(["query-one", "query-two"]),
      config,
    })).rejects.toThrow(/无法连接本地 SearXNG/u);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("turns persistently malformed tool output into an item failure rather than HTTP infrastructure failure", async () => {
    let toolCalls = 0;
    const model = new FakeModel(["unused"]);
    model.requireToolCall = async () => {
      toolCalls += 1;
      throw new PurchaseInvalidResponse("text-only output");
    };
    const result = await sourceProcurementItem({ item, requestedCount: 1, skills, model, config });
    expect(result.status).toBe("failed");
    expect(toolCalls).toBe(16);
  });

  it("surfaces a transport provider failure immediately", async () => {
    let toolCalls = 0;
    const model = new FakeModel(["unused"]);
    model.requireToolCall = async () => {
      toolCalls += 1;
      throw new PurchaseProviderError("provider offline");
    };
    await expect(sourceProcurementItem({ item, requestedCount: 1, skills, model, config }))
      .rejects.toThrow(/provider offline/u);
    expect(toolCalls).toBe(1);
  });
});
