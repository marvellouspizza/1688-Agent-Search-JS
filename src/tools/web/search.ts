import type { PurchaseConfig } from "../../config";
import { searchSearxng } from "./searxng";

export const WEB_SEARCH_SCHEMA = {
  type: "object",
  properties: {
    query: { type: "string", minLength: 2, maxLength: 300 },
    limit: { type: "integer", minimum: 1, maximum: 20 },
  },
  required: ["query"],
  additionalProperties: false,
} as const;

export async function webSearchHandler(
  arguments_: Record<string, unknown>,
  config: PurchaseConfig,
): Promise<Record<string, unknown>> {
  const unknown = Object.keys(arguments_).filter((key) => key !== "query" && key !== "limit").sort();
  if (unknown.length > 0) throw new Error(`web_search 不接受额外参数：${unknown.join(", ")}`);
  const limit = arguments_.limit ?? 10;
  if (typeof arguments_.query !== "string" || typeof limit !== "number" || !Number.isInteger(limit)) {
    throw new Error("web_search 参数格式无效");
  }
  return await searchSearxng({
    baseUrl: config.searxngBaseUrl,
    query: arguments_.query,
    limit,
    timeoutSeconds: config.searxngTimeoutSeconds,
  });
}
