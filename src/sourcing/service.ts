import { loadPurchaseConfig, type PurchaseConfig } from "../config";
import { createResponsesModelClient, type ResponsesModelClient } from "../providers/responses-model";
import {
  ProcurementItemSchema,
  REQUEST_COUNT_MAX,
  REQUEST_COUNT_MIN,
  SourcingResponseSchema,
  type ProcurementItem,
  type SourcingResponse,
} from "./contracts";
import { loadRequiredSkills } from "./skill-loader";
import { sourceProcurementItem } from "./workflow";

export function procurementItemFromQuery(query: string): ProcurementItem {
  const name = query.replace(/^\s*搜索(?:一下)?\s*/u, "").trim();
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
  readonly model?: ResponsesModelClient;
}): Promise<SourcingResponse> {
  if (options.items.length < 1) throw new Error("至少需要一个采购商品");
  if (!Number.isInteger(options.requestedCount)
    || options.requestedCount < REQUEST_COUNT_MIN
    || options.requestedCount > REQUEST_COUNT_MAX) {
    throw new Error(`商品链接数量必须在 ${REQUEST_COUNT_MIN} 到 ${REQUEST_COUNT_MAX} 之间`);
  }
  const config = options.config ?? loadPurchaseConfig();
  const model = options.model ?? createResponsesModelClient(config);
  const skills = loadRequiredSkills();
  const results = [];
  for (const item of options.items) {
    results.push(await sourceProcurementItem({
      item,
      requestedCount: options.requestedCount,
      skills,
      model,
      config,
    }));
  }
  const completedCount = results.filter((result) => result.status === "completed").length;
  const failedCount = results.length - completedCount;
  return SourcingResponseSchema.parse({
    status: failedCount === 0 ? "completed" : "failed",
    requestedCount: options.requestedCount,
    itemCount: results.length,
    completedCount,
    failedCount,
    items: results,
  });
}
