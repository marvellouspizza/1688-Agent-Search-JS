# Chat And Sourcing Routing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add normal multi-turn chat while preserving the mandatory 1688 Skill/tool/exact-count workflow whenever the user selects product search, enters a `搜索 …` command, or uploads a procurement workbook.

**Architecture:** The browser owns ephemeral conversation history and sends bounded `user`/`assistant` messages to a stateless `/api/chat` route. A deterministic client router sends explicit search mode, `搜索 …` commands, and all workbooks to `/api/sourcing`; the model never decides whether the mandatory sourcing workflow runs. The shared Responses client supports plain text, strict JSON, and forced named function calls.

**Tech Stack:** Node.js 24, TypeScript, Next.js 16 App Router, React 19, Zod 4, OpenAI Responses-compatible providers.

---

## Confirmed routing contract

- Default text mode is normal chat.
- Selecting `搜索商品` forces the sourcing route even if the text does not start with `搜索`.
- Text beginning with `搜索` forces the sourcing route even when chat mode is selected.
- Uploading `.xlsx` or `.xls` always forces the sourcing route.
- Only the sourcing route loads the two required 1688 Skills, forces `web_search`, validates provenance URLs, and enforces the requested exact count.
- Chat exposes no search tool and must not claim that product links or live 1688 results were searched.
- Conversation history is kept only in current-page memory. It is not written to a database, server session, `localStorage`, or the provider (`store: false`).

## Hermes parity assessment

Verified against Hermes upstream commit `fa7b0fcf5d6e3576a59514ef1e281cd1e0872b8b` dated 2026-07-27.

- Normal chat matches `agent/conversation_loop.py::run_conversation`: it accepts a user message plus optional conversation history, appends assistant output, and treats an assistant response without tool calls as the final response.
- The shared client preserves Hermes' provider message/response flow while translating it to TypeScript and the Responses API.
- Deterministic `chat | sourcing` routing is project-specific. Hermes lets its general agent decide whether to call tools; this project must instead force the complete 1688 workflow for explicit search commands/mode and workbooks. The user explicitly approved this deviation on 2026-07-28.
- Browser-memory-only history and a separate `/api/chat` route are project-specific consequences of the already-approved stateless/no-database scope.

## File map

### Create

- `src/chat/contracts.ts` — bounded chat request/response schemas.
- `src/chat/service.ts` — procurement-chat instructions and Responses call.
- `app/api/chat/route.ts` — same-origin, bounded stateless chat endpoint.
- `src/http/request-safety.ts` — shared same-origin and bounded-body helpers.
- Test branch only: `tests/chat/contracts.test.ts`, `tests/api/chat-route.test.ts`.

### Move and modify

- Move `src/sourcing/structured-model.ts` to `src/providers/responses-model.ts` — shared plain-text, structured JSON, and forced function-call client.
- Modify `src/sourcing/service.ts` and `src/sourcing/workflow.ts` — import the shared provider client without changing sourcing behavior.
- Modify `app/page.tsx` — deterministic mode routing, ephemeral multi-turn messages, chat bubbles, mode-aware status text.
- Modify `app/globals.css` — chat-mode pill and responsive conversation bubbles in the approved blue/ivory palette.
- Modify `src/index.ts` and `README.md` — export/document both modes and their different guarantees.
- Test branch only: update structured-model/workflow/UI imports and add chat routing coverage.

### Delete

- `src/sourcing/structured-model.ts` after the shared provider client is moved.

---

### Task 1: Add bounded chat contracts and shared text completion

**Files:**
- Create: `src/chat/contracts.ts`
- Move: `src/sourcing/structured-model.ts` to `src/providers/responses-model.ts`
- Modify: `src/sourcing/service.ts`
- Modify: `src/sourcing/workflow.ts`
- Test branch only: `tests/chat/contracts.test.ts`
- Test branch only: `tests/sourcing/structured-model.test.ts`

- [x] **Step 1: Define the chat contract**

Create strict Zod schemas with `role: "user" | "assistant"`, content length `1..4000`, `1..24` messages, a required final user message, a total 40,000-character limit, and response `{ reply: string }` with `1..12000` characters.

- [x] **Step 2: Add plain-text Responses completion**

Extend the shared interface with:

```ts
completeText(options: {
  readonly instructions: string;
  readonly input: readonly Record<string, unknown>[];
}): Promise<string>;
```

Send `store: false`, `stream: false`, `tools: []`, `tool_choice: "none"`, and `parallel_tool_calls: false`. Accept visible `output_text`, reject refusals, missing output, and oversized provider responses.

- [x] **Step 3: Preserve sourcing behavior after the move**

Update sourcing imports only; do not change strict JSON schemas, exact named `tool_choice`, `web_search` dispatch, URL provenance, query budget, or exact-count validation.

- [x] **Step 4: Verify production compilation**

Run `npm run typecheck` and `npm run build`. Both must exit 0.

---

### Task 2: Add the stateless chat API

**Files:**
- Create: `src/chat/service.ts`
- Create: `app/api/chat/route.ts`
- Test branch only: `tests/api/chat-route.test.ts`

- [x] **Step 1: Implement dedicated procurement-chat instructions**

The assistant may converse normally and help clarify product names, specifications, materials, units, and procurement requirements. It must not claim it searched 1688, invent product URLs, or collect seller contact details. It tells users to enter `搜索 商品` or select search mode when live product links are needed.

- [x] **Step 2: Validate and execute chat requests**

Reject cross-site requests, non-JSON bodies, bodies over 64 KiB, invalid role order, missing final user messages, too many messages, and excessive total content. Return HTTP 200 `{ reply }`, HTTP 400 for request validation, HTTP 413 for size limits, and HTTP 503 for provider failures.

- [x] **Step 3: Test request boundaries on the test branch**

Cover same-origin success, cross-origin rejection, oversized request, invalid roles, provider failure, `store: false`, no tools, and assistant output parsing.

---

### Task 3: Add deterministic UI routing and chat rendering

**Files:**
- Modify: `app/page.tsx`
- Modify: `app/globals.css`
- Test branch only: `tests/ui/sourcing-page.test.tsx`

- [x] **Step 1: Add explicit input modes**

Default to `chat`. Render two pills: `正常聊天` and `搜索商品`. Selecting a workbook switches to search. Clicking a search example switches to search. `搜索 …` is recognized as sourcing regardless of selected text mode.

- [x] **Step 2: Route submissions deterministically**

For chat, append the user message to in-memory history and POST JSON to `/api/chat`; append the validated reply. For search mode, a `搜索 …` command, or a workbook, submit the existing multipart body to `/api/sourcing`. Never ask the model to classify the route.

- [x] **Step 3: Render the conversation**

Show user/assistant bubbles below the composer, keep the existing search result panel unchanged, clear page-memory history on `新建采购`, and show mode-specific progress/error/helper copy. Do not persist messages.

- [x] **Step 4: Verify responsive behavior**

At desktop and mobile widths, mode pills, upload, count control, composer, bubbles, search results, and error states must not overflow or overlap.

---

### Task 4: Document, test, review, and update the open PR

**Files:**
- Modify: `README.md`
- Modify: `src/index.ts`
- Test branch only: chat/API/UI tests listed above.

- [x] **Step 1: Document distinct guarantees**

Explain that chat is conversational and does not search; search mode, `搜索 …`, and workbook upload always execute the strict 1688 workflow.

- [x] **Step 2: Run production verification**

Run `npm run typecheck`, `npm run build`, and `npm audit --omit=dev --registry=https://registry.npmjs.org`. Expected: all exit 0 and audit reports 0 vulnerabilities.

- [x] **Step 3: Update and run the dedicated test branch**

Merge the latest production commit into `agent/1688-web-sourcing-tests`, add test-only files there, then run `npm run typecheck`, `npm test`, and `npm run build`. Tests must cover ordinary `你好` chat, selected search mode, `搜索 …` auto-routing, and workbook routing.

- [ ] **Step 4: Request code review and update PR #1**

Resolve Critical/Important findings, push both branches, and leave PR #1 open and unmerged until the user explicitly approves merging.
