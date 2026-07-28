import { z } from "zod";

import type { PurchaseConfig } from "../config";
import { PurchaseInvalidResponse, PurchaseProviderError } from "../providers/errors";
import type { ResponsesModelClient } from "../providers/responses-model";
import { WEB_SEARCH_SCHEMA, webSearchHandler } from "../tools/web/search";
import {
  assertExactSuccessCount,
  ItemFailureSchema,
  type ProcurementItem,
  type SourcingItemResult,
} from "./contracts";
import { candidatesFromSearchResult, type SearchCandidate } from "./product-url";
import type { LoadedSkill } from "./skill-loader";

const MAX_SEARCH_ATTEMPTS = 8;
const MAX_TOOL_CALL_RETRIES = 2;
const MAX_IDENTIFICATION_ATTEMPTS = 3;
const MAX_RANKING_ATTEMPTS = 3;

const IdentificationSchema = z.object({
  productName: z.string().trim().min(1),
  interpretation: z.string().trim().min(1),
  mustHave: z.array(z.string().trim().min(1)).max(12),
  avoid: z.array(z.string().trim().min(1)).max(12),
}).strict();

const SearchArgumentsSchema = z.object({
  query: z.string().trim().min(2).max(300),
  limit: z.number().int().min(1).max(20),
}).strict();

type Identification = z.infer<typeof IdentificationSchema>;

const REQUIRED_SEARCH_TOOL_SCHEMA = {
  ...WEB_SEARCH_SCHEMA,
  required: ["query", "limit"],
} as const;

export async function sourceProcurementItem(options: {
  readonly item: ProcurementItem;
  readonly requestedCount: number;
  readonly skills: readonly LoadedSkill[];
  readonly model: ResponsesModelClient;
  readonly config: PurchaseConfig;
}): Promise<SourcingItemResult> {
  const { item, requestedCount, skills, model, config } = options;
  const queriesUsed: string[] = [];
  const candidates = new Map<string, SearchCandidate>();
  const skillInstructions = skills.map((skill) => [
    `--- BEGIN REQUIRED SKILL: ${skill.name} ---`,
    skill.content,
    `--- END REQUIRED SKILL: ${skill.name} ---`,
  ].join("\n")).join("\n\n");

  let identification: Identification | undefined;
  let identificationError: unknown;
  for (let attempt = 0; attempt < MAX_IDENTIFICATION_ATTEMPTS; attempt += 1) {
    try {
      identification = await model.completeJson({
        instructions: [
          "你是专属的 1688 工业品采购识别器，不是通用助手。",
          "必须先完整遵守下列两个 REQUIRED SKILL，再识别采购条目。",
          "只提取可用于搜索 1688 商品详情页的名称、规格、材质、用途等；不要生成链接，不要搜索商家联系方式。",
          `这是第 ${attempt + 1} 次结构化校验尝试。`,
          skillInstructions,
        ].join("\n\n"),
        input: userInput({ task: "identify_product", item }),
        schemaName: "identify_1688_product",
        schema: z.toJSONSchema(IdentificationSchema) as Record<string, unknown>,
        parse: (value) => IdentificationSchema.parse(value),
      });
      break;
    } catch (error) {
      if (isTransportProviderError(error)) throw error;
      identificationError = error;
    }
  }
  if (!identification) {
    return failure(item, requestedCount, 0, queriesUsed, `商品识别失败：${safeError(identificationError)}`);
  }

  let plannerFailures = 0;
  let consecutiveSearchErrors = 0;
  let lastPlannerError = "";
  while (queriesUsed.length < MAX_SEARCH_ATTEMPTS && candidates.size < requestedCount) {
    const remaining = requestedCount - candidates.size;
    let query: string | undefined;
    let toolCallError = "";
    for (let retry = 0; retry < MAX_TOOL_CALL_RETRIES; retry += 1) {
      try {
        const call = await model.requireToolCall({
          instructions: [
            "你是专属的 1688 商品搜索规划器。此步骤必须调用唯一可用的 web_search 工具，禁止输出文字。",
            "查询目标必须是 detail.1688.com 的商品详情页，不搜索店铺、联系方式、淘宝或其他平台。",
            "每轮生成一个与既有查询不同的精准中文查询；使用商品别名、规格、材质或用途扩大有效候选。",
            `本轮还缺 ${remaining} 个不同商品链接。limit 必须填写 20。`,
            `已经执行的查询：${queriesUsed.length ? queriesUsed.join(" | ") : "无"}`,
            retry > 0 ? `上一次调用无效或重复：${toolCallError}。必须改用一个尚未执行的新查询。` : "",
            `这是本轮第 ${retry + 1} 次工具调用校验。`,
            skillInstructions,
          ].join("\n\n"),
          input: userInput({ task: "search_1688", item, identification, attempt: queriesUsed.length + 1 }),
          tool: {
            name: "web_search",
            description: "搜索公开网页并返回索引结果。本任务只允许搜索 1688 商品详情页。",
            parameters: REQUIRED_SEARCH_TOOL_SCHEMA as unknown as Record<string, unknown>,
          },
        });
        const arguments_ = SearchArgumentsSchema.parse(call.arguments);
        const candidateQuery = enforce1688DetailQuery(arguments_.query);
        if (queriesUsed.some((used) => normalizeQuery(used) === normalizeQuery(candidateQuery))) {
          throw new Error(`查询与已执行查询重复：${candidateQuery}`);
        }
        query = candidateQuery;
        break;
      } catch (error) {
        if (isTransportProviderError(error)) throw error;
        toolCallError = safeError(error);
      }
    }
    if (!query) {
      plannerFailures += 1;
      lastPlannerError = toolCallError;
      if (plannerFailures >= MAX_SEARCH_ATTEMPTS) {
        return failure(
          item,
          requestedCount,
          candidates.size,
          queriesUsed,
          `模型连续无法生成不同且合格的 web_search 调用：${lastPlannerError}`,
        );
      }
      continue;
    }
    queriesUsed.push(query);
    try {
      const rawResult = await webSearchHandler({ query, limit: 20 }, config);
      consecutiveSearchErrors = 0;
      for (const candidate of candidatesFromSearchResult(rawResult, query)) {
        if (!candidates.has(candidate.id)) candidates.set(candidate.id, candidate);
      }
    } catch (error) {
      consecutiveSearchErrors += 1;
      if (consecutiveSearchErrors >= 2 || queriesUsed.length >= MAX_SEARCH_ATTEMPTS) throw error;
    }
  }

  if (candidates.size < requestedCount) {
    return failure(
      item,
      requestedCount,
      candidates.size,
      queriesUsed,
      `已执行 ${queriesUsed.length} 次 1688 搜索，仅找到 ${candidates.size} 个通过 URL 校验的不同商品链接，未达到 ${requestedCount} 个。`,
    );
  }

  const candidateList = [...candidates.values()];
  const allowedIds = new Set(candidateList.map((candidate) => candidate.id));
  const rankingSchema = z.object({
    selections: z.array(z.object({
      sourceResultId: z.string().refine((value) => allowedIds.has(value), "候选 ID 不存在"),
      matchReason: z.string().trim().min(1),
      missingOrUnclear: z.array(z.string()),
    }).strict()).length(requestedCount).refine(
      (items) => new Set(items.map((item) => item.sourceResultId)).size === items.length,
      "候选 ID 必须唯一",
    ),
  }).strict();
  const rankingJsonSchema: Record<string, unknown> = {
    type: "object",
    properties: {
      selections: {
        type: "array",
        minItems: requestedCount,
        maxItems: requestedCount,
        items: {
          type: "object",
          properties: {
            sourceResultId: { type: "string", enum: [...allowedIds] },
            matchReason: { type: "string", minLength: 1 },
            missingOrUnclear: { type: "array", items: { type: "string" } },
          },
          required: ["sourceResultId", "matchReason", "missingOrUnclear"],
          additionalProperties: false,
        },
      },
    },
    required: ["selections"],
    additionalProperties: false,
  };

  let lastRankingError = "";
  for (let attempt = 0; attempt < MAX_RANKING_ATTEMPTS; attempt += 1) {
    try {
      const ranking = await model.completeJson({
        instructions: [
          "你是专属的 1688 商品候选排序器。",
          `必须从提供的候选中选择恰好 ${requestedCount} 个不同 sourceResultId。`,
          "不能创建、修改、补全或猜测 URL；只评价标题和摘要与采购规格的匹配程度。",
          "优先满足名称、规格型号、品牌、数量单位和备注；无法从搜索摘要确认的内容写入 missingOrUnclear。",
          `这是第 ${attempt + 1} 次结构化校验尝试。`,
          skillInstructions,
        ].join("\n\n"),
        input: userInput({
          task: "rank_candidates",
          item,
          identification,
          candidates: candidateList.map(({ id, title, snippet, sourceQuery }) => ({ id, title, snippet, sourceQuery })),
        }),
        schemaName: "rank_1688_candidates",
        schema: rankingJsonSchema,
        parse: (value) => rankingSchema.parse(value),
      });
      const candidateById = new Map(candidateList.map((candidate) => [candidate.id, candidate]));
      return assertExactSuccessCount({
        status: "completed",
        item,
        requestedCount,
        skillAudit: skills.map(({ name, version, sha256 }) => ({ name, version, sha256 })),
        queriesUsed,
        results: ranking.selections.map((selection, index) => {
          const source = candidateById.get(selection.sourceResultId);
          if (!source) throw new Error(`排序结果引用不存在的候选：${selection.sourceResultId}`);
          return {
            rank: index + 1,
            sourceResultId: source.id,
            productTitle: source.title || null,
            productUrl: source.url,
            matchReason: selection.matchReason,
            missingOrUnclear: selection.missingOrUnclear,
          };
        }),
      });
    } catch (error) {
      if (isTransportProviderError(error)) throw error;
      lastRankingError = safeError(error);
    }
  }
  return failure(
    item,
    requestedCount,
    candidates.size,
    queriesUsed,
    `候选排序连续 ${MAX_RANKING_ATTEMPTS} 次未通过严格 JSON 校验：${lastRankingError}`,
  );
}

function userInput(payload: Record<string, unknown>): Record<string, unknown>[] {
  return [{ role: "user", content: JSON.stringify(payload) }];
}

function enforce1688DetailQuery(query: string): string {
  const clean = query.replace(/\s+/gu, " ").trim();
  return /site:detail\.1688\.com/iu.test(clean) ? clean : `${clean} site:detail.1688.com`;
}

function normalizeQuery(query: string): string {
  return query.replace(/\s+/gu, " ").trim().toLocaleLowerCase("zh-CN");
}

function isTransportProviderError(error: unknown): error is PurchaseProviderError {
  return error instanceof PurchaseProviderError && !(error instanceof PurchaseInvalidResponse);
}

function failure(
  item: ProcurementItem,
  requestedCount: number,
  foundCount: number,
  queriesUsed: readonly string[],
  reason: string,
): SourcingItemResult {
  return ItemFailureSchema.parse({
    status: "failed",
    item,
    requestedCount,
    foundCount,
    queriesUsed: [...queriesUsed],
    reason,
  });
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 700) : String(error).slice(0, 700);
}
