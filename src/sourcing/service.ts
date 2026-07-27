import { loadPurchaseConfig, type PurchaseConfig } from "../config";
import {
  ProcurementItemSchema,
  REQUEST_COUNT_MAX,
  REQUEST_COUNT_MIN,
  SourcingResponseSchema,
  type ProcurementItem,
  type SourcingResponse,
} from "./contracts";
import { loadRequiredSkills } from "./skill-loader";
import { createStructuredModelClient, type StructuredModelClient } from "./structured-model";
import { sourceProcurementItem } from "./workflow";

export function procurementItemFromQuery(query: string): ProcurementItem {
  const name = query.replace(/^\s*搜索\s*/u, "").trim();
  if (!name) throw new Error("请输入要搜索的商品名称");
  return ProcurementItemSchema.parse({
    sourceRow: null,
    invoiceType: "",
    name,
    specification: "",
    brand: "",
    quantity: null,
    unit: "",
    notes: "",
    deliveryAddress: "",
  });
}

export async function runSourcingRequest(options: {
  readonly items: readonly ProcurementItem[];
  readonly requestedCount: number;
  readonly config?: PurchaseConfig;
  readonly model?: StructuredModelClient;
}): Promise<SourcingResponse> {
  if (options.items.length < 1) throw new Error("至少需要一个采购商品");
  if (!Number.isInteger(options.requestedCount)
    || options.requestedCount < REQUEST_COUNT_MIN
    || options.requestedCount > REQUEST_COUNT_MAX) {
    throw new Error(`商品链接数量必须在 ${REQUEST_COUNT_MIN} 到 ${REQUEST_COUNT_MAX} 之间`);
  }
  const config = options.config ?? loadPurchaseConfig();
  const model = options.model ?? createStructuredModelClient(config);
  const skills = loadRequiredSkills();
  const results = [];
  for (const item of options.items) {
    try {
      results.push(await sourceProcurementItem({
        item,
        requestedCount: options.requestedCount,
        skills,
        model,
        config,
      }));
    } catch (error) {
      results.push({
        status: "failed" as const,
        item,
        requestedCount: options.requestedCount,
        foundCount: 0,
        queriesUsed: [],
        reason: error instanceof Error ? error.message.slice(0, 700) : String(error).slice(0, 700),
      });
    }
  }
  const completeCount = results.filter((result) => result.status === "completed").length;
  const status = completeCount === results.length ? "completed" : completeCount === 0 ? "failed" : "partial";
  return SourcingResponseSchema.parse({ status, requestedCount: options.requestedCount, items: results });
}
