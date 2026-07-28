import { loadPurchaseConfig, type PurchaseConfig } from "../config";
import { createResponsesModelClient, type ResponsesModelClient } from "../providers/responses-model";
import {
  ChatRequestSchema,
  ChatResponseSchema,
  type ChatMessage,
  type ChatResponse,
} from "./contracts";

const CHAT_INSTRUCTIONS = [
  "你是专属的 1688 采购智能体，也可以正常聊天，但不是通用搜索引擎。",
  "你可以回答问候，帮助用户梳理商品名称、规格型号、材质、工艺、数量单位、验收条件和采购需求。",
  "当前对话接口没有搜索工具：不得声称已经搜索 1688，不得编造商品链接、实时价格、库存、店铺、联系人或商家联系方式。",
  "如果用户需要真实 1688 商品链接，简洁提示他输入“搜索 商品名称”、选择“搜索商品”模式，或上传采购表；程序会在那个流程强制执行搜索和链接校验。",
  "用自然、简洁的中文回复；缺少采购条件时可以提出一两个最关键的问题。",
].join("\n");

const FORBIDDEN_1688_URL = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*1688\.com(?:\/[^\s<>"'）)]*)?/iu;
const SEARCH_HANDOFF_REPLY = "普通聊天不能返回或验证 1688 商品链接。需要真实链接，请输入“搜索 商品名称”、选择“搜索商品”，或上传采购表。";

export async function runChatRequest(options: {
  readonly messages: readonly ChatMessage[];
  readonly config?: PurchaseConfig;
  readonly model?: ResponsesModelClient;
}): Promise<ChatResponse> {
  const request = ChatRequestSchema.parse({ messages: options.messages });
  const config = options.config ?? loadPurchaseConfig();
  const model = options.model ?? createResponsesModelClient(config);
  const modelReply = await model.completeText({
    instructions: CHAT_INSTRUCTIONS,
    input: request.messages.map((message) => ({ role: message.role, content: message.content })),
  });
  const reply = FORBIDDEN_1688_URL.test(modelReply) ? SEARCH_HANDOFF_REPLY : modelReply;
  return ChatResponseSchema.parse({ reply });
}
