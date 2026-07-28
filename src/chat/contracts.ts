import { z } from "zod";

export const CHAT_MESSAGE_MAX_CHARACTERS = 4_000;
export const CHAT_REPLY_MAX_CHARACTERS = CHAT_MESSAGE_MAX_CHARACTERS;
export const CHAT_MAX_MESSAGES = 24;
export const CHAT_MAX_TOTAL_CHARACTERS = 40_000;

export const ChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(CHAT_MESSAGE_MAX_CHARACTERS),
}).strict();

export const ChatRequestSchema = z.object({
  messages: z.array(ChatMessageSchema).min(1).max(CHAT_MAX_MESSAGES),
}).strict().superRefine((value, context) => {
  if (value.messages[0]?.role !== "user") {
    context.addIssue({ code: "custom", message: "对话必须从用户消息开始", path: ["messages", 0, "role"] });
  }
  for (let index = 1; index < value.messages.length; index += 1) {
    if (value.messages[index]?.role === value.messages[index - 1]?.role) {
      context.addIssue({ code: "custom", message: "用户和助手消息必须交替", path: ["messages", index, "role"] });
    }
  }
  if (value.messages.at(-1)?.role !== "user") {
    context.addIssue({ code: "custom", message: "最后一条必须是用户消息", path: ["messages"] });
  }
  const total = value.messages.reduce((sum, message) => sum + message.content.length, 0);
  if (total > CHAT_MAX_TOTAL_CHARACTERS) {
    context.addIssue({ code: "custom", message: `对话内容不能超过 ${CHAT_MAX_TOTAL_CHARACTERS} 个字符`, path: ["messages"] });
  }
});

export const ChatResponseSchema = z.object({
  reply: z.string().trim().min(1).max(CHAT_REPLY_MAX_CHARACTERS),
}).strict();

export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
