# 1688 Web Sourcing Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the general-purpose CLI agent with a one-shot web application that accepts `搜索 XX` text or the approved procurement workbook format, force-loads the two project 1688 skills, forces the existing `web_search` tool to run, and succeeds only after returning exactly the requested number of validated 1688 product-detail links.

**Architecture:** Use Next.js App Router as one React + Node.js application. The browser submits text or one workbook to a Node route; a server-owned workflow parses rows, loads and hashes the required skills, forces named `web_search` calls, validates/deduplicates candidate URLs, asks the model for strict JSON selection/explanation, and performs the final authoritative validation. Requests are stateless and are not written to a database.

**Tech Stack:** Node.js 24, TypeScript, Next.js 16.2.12, React 19.2.8, Zod 4.4.3, SheetJS `xlsx` 0.18.5, existing SearXNG `web_search`, OpenAI Responses-compatible providers.

---

## Confirmed product contract

- This is a 1688 product-link application, not a general agent.
- Output contains 1688 product links only. It does not collect phone numbers, contact details, seller profiles, prices, credentials, or business qualifications.
- Do not use Playwright, browser navigation, web extraction, or captcha handling.
- Keep the existing `WEB_SEARCH_SCHEMA`, `webSearchHandler`, and SearXNG request behavior unchanged.
- `requestedCount` is an integer from 1 through 20; the UI default is 20.
- “20 家” means 20 unique 1688 product offers, keyed by normalized `detail.1688.com/offer/<id>.html` URL. It does not mean 20 provably distinct merchants.
- A request for 20 succeeds only with exactly 20 validated product URLs. Nineteen candidates produce `status: "failed"`, with the partial count and reason visible.
- Every sourcing item loads both `1688-identify-product-keywords` and `1688-find-product-links` before model inference or search.
- Every sourcing item executes at least one real `web_search` call. A model-generated URL that did not appear in a tool result is never accepted.
- Search execution is limited to eight distinct queries per procurement item. Exhausting the budget before reaching the requested count is a clear failure, not a partial success.
- Spreadsheet input uses the first worksheet and the exact ordered headers below. Decorative title rows before the header are allowed:

```text
发票种类 | 名称 | 规格型号 | 品牌 | 数量 | 单位 | 备注/附件 | 收货地址
```

- `名称` is required per data row. Blank rows are ignored. Embedded `DISPIMG` formulas and embedded images in `备注/附件` are ignored in this phase; ordinary text in that column is retained.
- No chat history, user accounts, database, saved sessions, or background jobs are included.

## Hermes parity assessment

Verified against upstream Hermes commit `d71033a4077a6dfdcdb42c9e9eeab4c41e4a7012` dated 2026-07-27.

- The structured-completion portion follows the behavior of `agent/plugin_llm.py::complete_structured`, `_build_structured_messages`, `_parse_structured_text`, and `_json_response_format`: request JSON, parse it, validate it against a schema, and fail invalid output.
- The provider/tool loop retains Hermes' general function-call/dispatch/result flow, translated idiomatically to TypeScript.
- The fixed 1688-only workflow, mandatory skill pair, exact result-count gate, workbook contract, product-URL provenance validation, stateless Next.js UI, and removal of the generic CLI are project-specific deviations. Hermes is a general agent and does not impose these rules.
- The user explicitly approved these project-specific deviations on 2026-07-27. The impact is intentional loss of general-agent behavior in exchange for deterministic procurement execution. Main risks are longer requests when repeated searches are required and explicit failures when SearXNG cannot supply enough indexed offer URLs.

## File map

### Create

- `app/layout.tsx` — root HTML layout and metadata.
- `app/page.tsx` — React sourcing form and result view.
- `app/globals.css` — small responsive visual layer.
- `app/api/sourcing/route.ts` — multipart request validation and HTTP response mapping.
- `next-env.d.ts` — Next.js generated type references.
- `src/sourcing/contracts.ts` — Zod schemas and shared TypeScript contracts.
- `src/sourcing/sheet-parser.ts` — exact workbook header discovery and row parsing.
- `src/sourcing/skill-loader.ts` — mandatory skill loading plus SHA-256 audit metadata.
- `src/sourcing/product-url.ts` — normalization, classification, and deduplication for 1688 offer URLs.
- `src/sourcing/structured-model.ts` — stateless structured completion and required named-tool-call interface.
- `src/sourcing/workflow.ts` — the server-owned sourcing state machine.
- `src/sourcing/service.ts` — provider/config construction shared by the API route.
- `next.config.ts` — Next.js configuration.

### Modify

- `package.json` / `package-lock.json` — web runtime dependencies and scripts; remove CLI binary and Playwright.
- `tsconfig.json` — enable JSX and Next.js-compatible module resolution.
- `src/config.ts` — retain provider/model/SearXNG settings; remove database, context, iteration, and app-server settings.
- `src/providers/codex-responses.ts` — expose a stateless Responses request used by structured completion and forced calls.
- `src/providers/openai.ts` — use the same stateless structured/forced-call contract instead of disabling tools.
- `src/tools/web/search.ts` — remove registry/browser wiring while leaving `WEB_SEARCH_SCHEMA` and `webSearchHandler` behavior unchanged.
- `src/index.ts` — export sourcing contracts/service instead of the deleted chat runtime.
- `README.md` — document web startup, workbook contract, exact-count semantics, credentials, and failure behavior.

### Delete

- `src/cli.ts`, `src/cli-entry.ts`, `src/runtime.ts`, `src/session-store.ts`, `src/display.ts`, `src/soul.ts`.
- `src/codex-runtime.ts`, `src/providers/codex-app-server.ts`.
- `src/tools/browser/inspect.ts`, `src/tools/web/extract.ts`, `src/tools/mcp-server.ts`, `src/tools/registry.ts`.
- `install.sh`, `uninstall.sh`, `1688-agent-search`.

### Test branch only

Project rules require tests to remain outside the production branch. Create `agent/1688-web-sourcing-tests`, update it from `codex/momo/1688-web-sourcing` before every test run, and keep these files only on the test branch:

- `tests/sourcing/sheet-parser.test.ts`
- `tests/sourcing/product-url.test.ts`
- `tests/sourcing/structured-model.test.ts`
- `tests/sourcing/workflow.test.ts`
- `tests/api/sourcing-route.test.ts`
- `tests/ui/sourcing-page.test.tsx`
- test-only Vitest and Testing Library dependencies/scripts.

---

### Task 1: Establish the web application shell and contracts

**Files:**
- Modify: `package.json`
- Modify: `tsconfig.json`
- Create: `next.config.ts`
- Create: `app/layout.tsx`
- Create: `app/page.tsx`
- Create: `app/globals.css`
- Create: `src/sourcing/contracts.ts`

- [ ] **Step 1: Replace CLI package metadata with the web runtime**

Use this package shape and regenerate the lock file with `npm install`:

```json
{
  "name": "agent-search-1688",
  "version": "2.0.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=24" },
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "next": "16.2.12",
    "react": "19.2.8",
    "react-dom": "19.2.8",
    "xlsx": "0.18.5",
    "zod": "4.4.3"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "typescript": "^6.0.0"
  }
}
```

- [ ] **Step 2: Configure Next.js TypeScript compilation**

Set `jsx: "preserve"`, `module: "ESNext"`, `moduleResolution: "Bundler"`, `allowJs: false`, `noEmit: true`, and include `next-env.d.ts`, `app/**/*.ts`, `app/**/*.tsx`, and `src/**/*.ts`. Preserve `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.

- [ ] **Step 3: Define the authoritative request and response contracts**

Create Zod schemas with these exact public shapes:

```ts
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
  sourceResultId: z.string().regex(/^candidate_\d+$/),
  productTitle: z.string().min(1).nullable(),
  productUrl: z.string().url(),
  matchReason: z.string().min(1),
  missingOrUnclear: z.array(z.string()),
}).strict();

export const ItemSuccessSchema = z.object({
  status: z.literal("completed"),
  item: ProcurementItemSchema,
  requestedCount: z.number().int().min(1).max(20),
  skillAudit: z.array(z.object({ name: z.string(), sha256: z.string().length(64) })).length(2),
  queriesUsed: z.array(z.string()).min(1),
  results: z.array(ProductResultSchema),
}).strict();

export const ItemFailureSchema = z.object({
  status: z.literal("failed"),
  item: ProcurementItemSchema,
  requestedCount: z.number().int().min(1).max(20),
  foundCount: z.number().int().nonnegative(),
  queriesUsed: z.array(z.string()),
  reason: z.string().min(1),
}).strict();
```

Add `assertExactSuccessCount(result)` so `completed` is rejected unless `results.length === requestedCount` and all product URLs are unique.

- [ ] **Step 4: Add the minimal React shell**

Render one `<main>` containing a heading, text input, `.xlsx/.xls` file picker, requested-count number input (`min=1`, `max=20`, default `20`), submit button, error region, and result region. The form becomes interactive in Task 7.

- [ ] **Step 5: Verify the production build and commit**

Run:

```bash
npm install
npm run typecheck
npm run build
```

Expected: dependency installation succeeds; TypeScript and Next.js builds exit 0.

Commit:

```bash
git add package.json package-lock.json tsconfig.json next.config.ts next-env.d.ts app src/sourcing/contracts.ts
git commit -m "feat: scaffold 1688 sourcing web app"
```

---

### Task 2: Parse the approved procurement workbook exactly

**Files:**
- Create: `src/sourcing/sheet-parser.ts`
- Test branch only: `tests/sourcing/sheet-parser.test.ts`

- [ ] **Step 1: On the test branch, add failing workbook parser cases**

Create `agent/1688-web-sourcing-tests` from the latest production commit, install the test-only runner, and add the test script:

```bash
git switch -c agent/1688-web-sourcing-tests codex/momo/1688-web-sourcing
npm install --save-dev vitest @testing-library/react @testing-library/user-event jsdom
npm pkg set scripts.test="vitest run"
```

Use this fixture helper in the parser test file, then add the cases below:

```ts
import * as XLSX from "xlsx";

function fixtureWithRows(rows: unknown[][]): ArrayBuffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

function dispimgFixture(): ArrayBuffer {
  const rows = [
    EXPECTED_HEADERS,
    ["13%专票", "尼龙滑芯", "45mm", "", 600, "套", "=DISPIMG(\"image-id\",1)", ""],
    ["13%专票", "PVC管", "DN50*2.2mm", "", 1000, "米", "包装需防水", ""],
  ];
  return fixtureWithRows(rows);
}
```

Add tests covering:

```ts
const EXPECTED_HEADERS = [
  "发票种类", "名称", "规格型号", "品牌",
  "数量", "单位", "备注/附件", "收货地址",
];

it("finds the exact header after two decorative title rows", async () => {
  const rows = await parseProcurementWorkbook(fixtureWithRows([
    ["采购信息汇总表"],
    ["已有信息"],
    EXPECTED_HEADERS,
    ["13%专票", "袖标", "9×10CM,印字安全员，带别针", "", 500, "个", "", ""],
  ]));
  expect(rows).toEqual([expect.objectContaining({ sourceRow: 4, name: "袖标", quantity: 500 })]);
});

it("rejects reordered or missing headers", async () => {
  await expect(parseProcurementWorkbook(fixtureWithRows([["名称", "规格型号"]])))
    .rejects.toThrow("表头必须按固定顺序包含 8 列");
});

it("ignores blank rows and rejects a populated row without 名称", async () => {
  await expect(parseProcurementWorkbook(fixtureWithRows([
    EXPECTED_HEADERS,
    ["13%专票", "", "DN50", "", 100, "米", "", ""],
  ]))).rejects.toThrow("第 2 行缺少名称");
});

it("drops DISPIMG attachment formulas but preserves ordinary notes", async () => {
  const rows = await parseProcurementWorkbook(dispimgFixture());
  expect(rows[0]?.notes).toBe("");
  expect(rows[1]?.notes).toBe("包装需防水");
});
```

Run `npm test -- tests/sourcing/sheet-parser.test.ts`; expect failures because the parser does not exist.

- [ ] **Step 2: Implement exact header discovery and row mapping on the production branch**

Use the first worksheet, scan only the first 20 rows for the exact eight headers, and map subsequent nonblank rows:

```ts
export const PROCUREMENT_HEADERS = [
  "发票种类", "名称", "规格型号", "品牌",
  "数量", "单位", "备注/附件", "收货地址",
] as const;

export async function parseProcurementWorkbook(bytes: ArrayBuffer): Promise<ProcurementItem[]> {
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("工作簿没有工作表");
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error("无法读取第一个工作表");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "" });
  const headerIndex = rows.slice(0, 20).findIndex(isExactHeaderRow);
  if (headerIndex < 0) throw new Error("表头必须按固定顺序包含 8 列：发票种类、名称、规格型号、品牌、数量、单位、备注/附件、收货地址");
  return rows.slice(headerIndex + 1).flatMap((row, offset) => mapProcurementRow(row, headerIndex + offset + 2));
}
```

Limit uploads to 10 MiB and 500 populated items in the API layer. Reject extra populated columns after column H so accidental template changes are visible.

- [ ] **Step 3: Commit production code, update the test branch, and verify**

Commit production code with `feat: parse procurement workbook template`. Merge the latest production commit into `agent/1688-web-sourcing-tests`, run the focused test, and expect all parser cases to pass. Keep the fixture builders and test dependencies only on the test branch.

---

### Task 3: Load mandatory skills and validate 1688 product URLs

**Files:**
- Create: `src/sourcing/skill-loader.ts`
- Create: `src/sourcing/product-url.ts`
- Test branch only: `tests/sourcing/product-url.test.ts`

- [ ] **Step 1: Add failing URL and provenance tests on the test branch**

Cover accepted canonical links, query/hash removal, protocol-relative links, rejection of shop/search/Taobao links, offer-ID deduplication, and rejection of invented source IDs:

```ts
expect(normalize1688ProductUrl("https://detail.1688.com/offer/123.html?spm=x#top"))
  .toBe("https://detail.1688.com/offer/123.html");
expect(normalize1688ProductUrl("//detail.1688.com/offer/123.html"))
  .toBe("https://detail.1688.com/offer/123.html");
expect(normalize1688ProductUrl("https://shop123.1688.com/")).toBeNull();
expect(normalize1688ProductUrl("https://s.1688.com/selloffer/offer_search.htm")).toBeNull();
expect(normalize1688ProductUrl("https://detail.1688.com/offer/not-a-number.html")).toBeNull();
```

- [ ] **Step 2: Implement mandatory skill loading on the production branch**

Read both full files directly through the existing `SkillCatalog`; do not ask the model whether they are relevant:

```ts
const REQUIRED_SKILLS = [
  "1688-identify-product-keywords",
  "1688-find-product-links",
] as const;

export function loadRequiredSkills(catalog: SkillCatalog): LoadedSkill[] {
  return REQUIRED_SKILLS.map((name) => {
    const content = catalog.read(name, "SKILL.md");
    return {
      name,
      content,
      sha256: createHash("sha256").update(content, "utf8").digest("hex"),
    };
  });
}
```

Fail the request if either skill is missing or unreadable. Include only `{name, sha256}` in the public response; keep full skill contents server-side.

- [ ] **Step 3: Implement URL normalization and candidate IDs**

Accept only URLs whose hostname is exactly `detail.1688.com` and whose pathname matches `^/offer/(\d+)\.html$`. Normalize to HTTPS, remove query/hash, and assign `candidate_<offerId>` as the immutable source ID. A candidate stores the search-result title, normalized URL, source query, and original result index.

- [ ] **Step 4: Verify and commit**

Run typecheck/build on production, commit with `feat: enforce 1688 skill and URL policies`, update the test branch from production, and expect the URL tests to pass.

---

### Task 4: Add strict model JSON and forced named-tool calls

**Files:**
- Create: `src/sourcing/structured-model.ts`
- Modify: `src/providers/codex-responses.ts`
- Modify: `src/providers/openai.ts`
- Test branch only: `tests/sourcing/structured-model.test.ts`

- [ ] **Step 1: Define the stateless model boundary**

Use one interface for both providers:

```ts
export interface StructuredModelClient {
  completeJson<T>(options: {
    instructions: string;
    input: readonly Record<string, unknown>[];
    schemaName: string;
    schema: Record<string, unknown>;
    parse: (value: unknown) => T;
  }): Promise<T>;

  requireToolCall(options: {
    instructions: string;
    input: readonly Record<string, unknown>[];
    tool: FunctionToolDefinition;
  }): Promise<{ callId: string; name: string; arguments: Record<string, unknown> }>;
}
```

`completeJson` must send a strict JSON-schema response format, parse JSON, and call the supplied Zod parser. `requireToolCall` must expose only `web_search`, set exact named `tool_choice`, reject text-only responses, reject zero/multiple function calls, and reject any returned name other than `web_search`.

- [ ] **Step 2: Send explicit provider controls**

For Responses requests use:

```ts
const payload = {
  model,
  instructions,
  input,
  store: false,
  stream: false,
  tools: [{
    type: "function",
    name: "web_search",
    description: WEB_SEARCH_DESCRIPTION,
    parameters: WEB_SEARCH_SCHEMA,
    strict: true,
  }],
  tool_choice: { type: "function", name: "web_search" },
  parallel_tool_calls: false,
};
```

For structured final output, omit tools and send this Responses payload fragment:

```ts
text: {
  format: {
    type: "json_schema",
    name: schemaName,
    strict: true,
    schema,
  },
}
```

Also include the schema text in the instruction, following Hermes `_build_structured_messages`, so providers that mishandle native structured output still receive an explicit contract. Local Zod validation remains authoritative in all cases.

- [ ] **Step 3: Add bounded provider tests on the test branch**

Mock provider responses and assert:

- exact `tool_choice` is present;
- only `web_search` is exposed;
- text-only output fails;
- two tool calls fail;
- malformed tool arguments fail;
- fenced or prose-wrapped JSON fails rather than being silently accepted;
- valid strict JSON passes Zod validation;
- schema-invalid JSON fails before workflow completion.

- [ ] **Step 4: Verify and commit**

Run production typecheck/build, commit `feat: require structured model and search calls`, update the test branch, and run `tests/sourcing/structured-model.test.ts` to green.

---

### Task 5: Implement the exact-count sourcing state machine

**Files:**
- Create: `src/sourcing/workflow.ts`
- Modify: `src/tools/web/search.ts`
- Test branch only: `tests/sourcing/workflow.test.ts`

- [ ] **Step 1: Preserve the existing search tool implementation**

Remove Browser/registry construction from `src/tools/web/search.ts`, but do not change `WEB_SEARCH_SCHEMA`, argument validation, `webSearchHandler`, `searchSearxng`, limits, timeouts, or result parsing. Export one definition object referencing the unchanged handler/schema so the model and dispatcher share the same contract.

- [ ] **Step 2: Write failing workflow tests on the test branch**

Use fake model and fake search adapters. Cover these exact outcomes:

```ts
it("loads both skills before the first model/search operation", ...);
it("forces at least one web_search call even when the model could answer directly", ...);
it("continues distinct forced searches until exactly requestedCount offers exist", ...);
it("deduplicates the same offer URL across queries", ...);
it("rejects shop and search URLs without counting them", ...);
it("returns failed when eight searches produce only 19 of 20 requested offers", ...);
it("never accepts a selected candidate ID absent from tool output", ...);
it("returns exactly 20 ranked results when 20 were requested", ...);
```

- [ ] **Step 3: Implement the explicit workflow phases**

Use a server-owned enum and never infer completion from model prose:

```ts
type WorkflowPhase =
  | "load_skills"
  | "identify_item"
  | "search"
  | "rank"
  | "validate"
  | "completed"
  | "failed";

const MAX_SEARCH_ATTEMPTS = 8;
```

The sequence is fixed:

1. Load/hash both skills.
2. `completeJson` produces product interpretation and search constraints.
3. `requireToolCall` produces one valid `web_search` call.
4. Dispatch that call through the unchanged `webSearchHandler`.
5. Normalize/deduplicate tool-returned URLs.
6. If fewer than `requestedCount`, give the model only previous queries plus the remaining gap and force another distinct `web_search` call.
7. Stop with failure after eight distinct searches if the exact count is unavailable.
8. When enough candidates exist, ask the model for exactly `requestedCount` unique candidate IDs and explanations using a dynamic schema with `minItems === maxItems === requestedCount`.
9. Hydrate titles/URLs from the server candidate map; the model never authors `productUrl`.
10. Run `assertExactSuccessCount` and return success.

The ranking schema must have this shape; the runtime substitutes the requested count into both array bounds:

```ts
const rankingSchema = {
  type: "object",
  additionalProperties: false,
  required: ["selections"],
  properties: {
    selections: {
      type: "array",
      minItems: requestedCount,
      maxItems: requestedCount,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["sourceResultId", "matchReason", "missingOrUnclear"],
        properties: {
          sourceResultId: { type: "string", enum: [...candidateMap.keys()] },
          matchReason: { type: "string", minLength: 1 },
          missingOrUnclear: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;
```

- [ ] **Step 4: Define duplicate-query recovery**

If the model repeats a normalized query, make one corrective required-tool-call request stating the duplicate query and requiring a different query. If the retry also duplicates or is invalid, count the attempt and continue until the eight-attempt boundary. Tool errors are recorded as attempted queries and may be followed by another query; no tool error can be converted into a success.

- [ ] **Step 5: Verify and commit**

Run production typecheck/build, commit `feat: enforce exact 1688 sourcing workflow`, update the test branch, and run the workflow suite. Expected: all exact-count, provenance, order, and failure tests pass.

---

### Task 6: Add the stateless HTTP sourcing endpoint

**Files:**
- Create: `src/sourcing/service.ts`
- Create: `app/api/sourcing/route.ts`
- Modify: `src/config.ts`
- Test branch only: `tests/api/sourcing-route.test.ts`

- [ ] **Step 1: Simplify server configuration**

Retain provider, model, request timeout, SearXNG base URL, SearXNG timeout, skill root, and existing secure credential loading. Remove database path, maximum context, generic maximum iterations, and `codex_app_server`. Reject an old config that explicitly asks for app-server with a migration message instead of silently using it.

- [ ] **Step 2: Implement multipart validation**

Accept these fields:

```text
query: optional string, maximum 500 characters
file: optional .xlsx or .xls file, maximum 10 MiB
requestedCount: required integer, 1..20
```

Require exactly one of `query` or `file`. Convert text into one `ProcurementItem` whose `name` is the trimmed search phrase after removing an optional leading `搜索`. Convert the workbook into items through `parseProcurementWorkbook`. Reject more than 500 items.

- [ ] **Step 3: Return one stable API response**

Use HTTP 200 when every item completes exactly, HTTP 422 when input is structurally valid but one or more items fail to reach the count, HTTP 400 for input/template errors, and HTTP 503 for provider/SearXNG configuration failures:

```json
{
  "status": "completed|failed",
  "requestedCount": 20,
  "itemCount": 1,
  "completedCount": 1,
  "failedCount": 0,
  "items": []
}
```

Process workbook rows sequentially in this phase to avoid unbounded model/search concurrency. Do not store request data after the response is returned.

- [ ] **Step 4: Add route tests and verify**

Cover text-only success, workbook success, both-input rejection, neither-input rejection, count 0/21 rejection, oversize file rejection, wrong headers, partial item failure mapped to 422, and absence of database writes. Run production build, commit `feat: expose stateless sourcing endpoint`, update the test branch, and run route tests.

---

### Task 7: Complete the React sourcing experience

**Files:**
- Modify: `app/page.tsx`
- Modify: `app/globals.css`
- Test branch only: `tests/ui/sourcing-page.test.tsx`

- [ ] **Step 1: Implement form state and submission**

Use a client component with mutually exclusive query/file inputs. Submit `FormData` to `/api/sourcing`, disable controls while pending, and render the server's JSON response without interpreting success from text.

- [ ] **Step 2: Render exact-count outcomes clearly**

For completed items show item name, queries used, skill hashes in a collapsed audit block, and a numbered table with `商品标题`, `1688 商品链接`, `匹配说明`, and `待确认`. Open product links in a new tab with `rel="noreferrer"`.

For failed items show `找到 foundCount / 要求 requestedCount`, the explicit reason, and queries used. Do not label partial candidates as completed results.

- [ ] **Step 3: Add focused UI tests**

Verify input exclusivity, count min/max, multipart fields, pending disabled state, 20-row success rendering, 19-of-20 failure rendering, and clickable `detail.1688.com/offer/...` links. Do not add Playwright; use Vitest with jsdom and Testing Library on the test branch.

- [ ] **Step 4: Build and commit**

Run production typecheck/build and commit `feat: add 1688 sourcing interface`. Update the test branch and run the UI suite.

---

### Task 8: Remove the general-agent/CLI surface and document operation

**Files:**
- Delete the obsolete files listed in the File map.
- Modify: `src/index.ts`
- Modify: `README.md`
- Modify: `.gitignore` if Next build artifacts are not already ignored.

- [ ] **Step 1: Remove unreachable general-agent code**

Delete CLI commands, session/database storage, SOUL prompt, generic runtime, app-server/MCP bridge, browser/extract tools, install wrappers, and Playwright dependency. Use `rg` to verify no imports or docs still reference them:

```bash
rg -n "cli-entry|runPurchaseCli|PurchaseAgentRuntime|PurchaseSessionStore|playwright|browser_|web_extract|codex_app_server|mcp-server|SOUL.md" . \
  -g '!docs/superpowers/plans/**' -g '!package-lock.json'
```

Expected: no production-code or README matches.

- [ ] **Step 2: Rewrite README around the web application**

Document:

- `npm install`, `npm run dev`, and `npm run build && npm start`;
- existing provider credential/config locations;
- local SearXNG requirement;
- text and workbook inputs;
- exact eight-column workbook header;
- `requestedCount` range 1..20 and exact-count failure semantics;
- product-link-only scope;
- no database/history/contact collection/browser automation;
- mandatory skill audit and URL provenance behavior.

- [ ] **Step 3: Run final production verification**

Run:

```bash
npm ci
npm run typecheck
npm run build
git status --short
```

Expected: all commands exit 0 and status shows only intentional production changes.

- [ ] **Step 4: Run all tests against the exact production commit**

Commit production cleanup/docs with `refactor: remove general agent CLI`. Update `agent/1688-web-sourcing-tests` so it contains that exact production commit, then run the complete test suite. Confirm the tests branch contains test-only files/dependencies and the production branch does not.

- [ ] **Step 5: Open the production pull request**

Push `codex/momo/1688-web-sourcing` and open a PR targeting `main`. Include the Hermes parity assessment, production build results, test-branch commit hash, exact-count behavior, and known SearXNG indexing limitation. Do not merge until the user explicitly approves the merge.

---

## Final acceptance checklist

- [ ] Text `搜索 XX` results in both mandatory skills being loaded and hashed.
- [ ] The approved workbook parses the exact eight headers after its two title rows.
- [ ] Workbook rows preserve all text fields and ignore embedded `DISPIMG` formulas.
- [ ] Every item has at least one recorded `web_search` invocation.
- [ ] Existing SearXNG search implementation and schema are unchanged.
- [ ] No Playwright/browser/web-extract path remains.
- [ ] Every successful URL came from a current-request tool result and matches the canonical 1688 offer pattern.
- [ ] Requesting 20 yields either exactly 20 unique product links or a failed status.
- [ ] No seller contact information or seller verification is produced.
- [ ] Model identification/ranking outputs pass strict JSON-schema and local Zod validation.
- [ ] Web app handles text and workbook input without a database.
- [ ] Production branch builds cleanly; the updated test branch passes all tests.
- [ ] PR targets `main` and remains unmerged pending explicit user approval.
