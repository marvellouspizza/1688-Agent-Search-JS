import { z } from "zod";

export const REQUEST_COUNT_MIN = 1;
export const REQUEST_COUNT_MAX = 20;

export const ProcurementItemSchema = z.object({
  sourceRow: z.number().int().positive().nullable(),
  invoiceType: z.string(),
  name: z.string().trim().min(1),
  specification: z.string(),
  brand: z.string(),
  quantity: z.union([z.number(), z.string()]).nullable(),
  unit: z.string(),
  notes: z.string(),
  deliveryAddress: z.string(),
}).strict();

export const ProductResultSchema = z.object({
  rank: z.number().int().positive(),
  sourceResultId: z.string().regex(/^candidate_\d+$/u),
  productTitle: z.string().min(1).nullable(),
  productUrl: z.string().url(),
  matchReason: z.string().min(1),
  missingOrUnclear: z.array(z.string()),
}).strict();

export const SkillAuditSchema = z.object({
  name: z.string(),
  version: z.string().min(1),
  sha256: z.string().length(64),
}).strict();

export const ItemSuccessSchema = z.object({
  status: z.literal("completed"),
  item: ProcurementItemSchema,
  requestedCount: z.number().int().min(REQUEST_COUNT_MIN).max(REQUEST_COUNT_MAX),
  skillAudit: z.array(SkillAuditSchema).length(2),
  queriesUsed: z.array(z.string()).min(1),
  results: z.array(ProductResultSchema),
}).strict();

export const ItemFailureSchema = z.object({
  status: z.literal("failed"),
  item: ProcurementItemSchema,
  requestedCount: z.number().int().min(REQUEST_COUNT_MIN).max(REQUEST_COUNT_MAX),
  foundCount: z.number().int().nonnegative(),
  queriesUsed: z.array(z.string()),
  reason: z.string().min(1),
}).strict();

export const SourcingItemResultSchema = z.discriminatedUnion("status", [
  ItemSuccessSchema,
  ItemFailureSchema,
]);

export const SourcingResponseSchema = z.object({
  status: z.enum(["completed", "partial", "failed"]),
  requestedCount: z.number().int().min(REQUEST_COUNT_MIN).max(REQUEST_COUNT_MAX),
  items: z.array(SourcingItemResultSchema).min(1),
}).strict();

export type ProcurementItem = z.infer<typeof ProcurementItemSchema>;
export type ProductResult = z.infer<typeof ProductResultSchema>;
export type ItemSuccess = z.infer<typeof ItemSuccessSchema>;
export type ItemFailure = z.infer<typeof ItemFailureSchema>;
export type SourcingItemResult = z.infer<typeof SourcingItemResultSchema>;
export type SourcingResponse = z.infer<typeof SourcingResponseSchema>;

export function assertExactSuccessCount(value: unknown): ItemSuccess {
  const result = ItemSuccessSchema.parse(value);
  if (result.results.length !== result.requestedCount) {
    throw new Error(`结果数量必须严格等于 ${result.requestedCount}，实际为 ${result.results.length}`);
  }
  const urls = result.results.map((item) => item.productUrl);
  if (new Set(urls).size !== urls.length) throw new Error("商品链接必须唯一");
  return result;
}
