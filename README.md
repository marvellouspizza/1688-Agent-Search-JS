# 1688 商品链接助手

这是一个专属的 1688 采购智能体：既能正常聊天和梳理采购需求，也能在明确触发时执行严格的 1688 商品链接搜索。前端使用 Next.js + React，服务端使用 Node.js；没有后端数据库。

同一个输入框支持三种用法：

- 默认“正常聊天”：不调用搜索工具，可多轮讨论商品名称、规格、材质、数量单位和验收条件。
- 选择“搜索商品”或输入“搜索 商品名称”：进入强制 1688 搜索流程。
- 上传固定表头的 `.xlsx` / `.xls` 采购表：无条件进入强制 1688 搜索流程。

每个被触发的采购搜索商品都会经过同一条受控流程：

```text
识别输入
→ 程序强制读取两个项目 Skill，并记录版本与 SHA-256
→ 模型输出严格 JSON 的商品识别结果
→ 程序只暴露 web_search，并用指定 tool_choice 强制模型调用
→ 执行现有 SearXNG 搜索工具
→ 只接收 detail.1688.com/offer/<数字>.html
→ 程序规范化、去重并绑定搜索来源
→ 模型只能从候选 ID 中排序和解释
→ 程序校验最终结构和精确数量
```

如果要求 20 个链接，成功结果就必须包含 20 个不同、可追溯到搜索工具结果的 1688 商品详情链接。达到搜索上限后仍不足 20 个，会明确失败，不会用店铺页、搜索页或其他平台链接凑数。

## 运行

要求 Node.js 24 或更高版本。

```bash
npm ci
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)。生产构建使用：

```bash
npm run typecheck
npm run build
npm start
```

## 模型凭证

默认复用本机 Codex 的 ChatGPT 登录，并调用 Codex Responses 后端：

```bash
codex login
```

默认模型是 `gpt-5.6-sol`。也可切换到 OpenAI API：

```bash
export AGENT_SEARCH_1688_PROVIDER=openai-api
export AGENT_SEARCH_1688_MODEL=gpt-5.6
export OPENAI_API_KEY=...
npm run dev
```

网页不会显示或保存 API Key；OpenAI API 模式只从服务端环境变量读取。对话历史只由当前页面携带，服务端请求使用 `store: false`。

## 搜索后端

`web_search` 的实现和搜索能力保持不变，默认连接本机 SearXNG：

```text
http://127.0.0.1:8888
```

SearXNG 必须允许 JSON 输出：

```yaml
search:
  formats:
    - html
    - json
```

非秘密配置可放在 `~/.1688-agent-search/config.json`：

```json
{
  "provider": "local-codex-chatgpt",
  "model": "gpt-5.6-sol",
  "request_timeout_seconds": 300,
  "searxng_base_url": "http://127.0.0.1:8888",
  "searxng_timeout_seconds": 30
}
```

项目 Skill 默认从仓库的 `skills/` 读取；部署时可用 `AGENT_SEARCH_1688_SKILL_ROOT` 指定目录。缺少任意必读 Skill、版本或文件内容时，请求会失败。

## 采购表格式

只读取第一个工作表，并在前 20 行中寻找以下 8 个按固定顺序排列的表头：

| 发票种类 | 名称 | 规格型号 | 品牌 | 数量 | 单位 | 备注/附件 | 收货地址 |
|---|---|---|---|---|---|---|---|

规则：

- 表头上方可以有标题和说明行。
- `名称` 不能为空。
- H 列之后不允许出现额外内容。
- `DISPIMG` 附件公式会忽略，不作为搜索文字。
- 单文件最大 10 MiB，最多 500 个有内容的商品行。
- 网页右上角“表格模板”可直接下载标准模板。

## 边界

- 只输出 1688 商品详情链接，不获取商家联系方式或店铺主页。
- 不使用 Playwright、网页抓取或登录态浏览器采集 1688 信息。
- 搜索索引不能证明实时库存、价格、发票能力或商品规格已由商家确认；未能从标题/摘要确认的内容会放入 `missingOrUnclear`。
- 普通聊天不会调用搜索工具，也不得声称已经搜索 1688；需要真实商品链接时应切换搜索模式、输入“搜索 商品”，或上传采购表。
- 服务端不保存对话、任务、采购表或结果。当前对话和左侧最近搜索仅存在于页面内存，刷新后即清空。

## 代码结构

```text
app/
├── page.tsx                  对话式采购界面
├── globals.css              视觉样式与响应式布局
└── api/
    ├── chat/route.ts         无状态普通对话接口
    ├── sourcing/route.ts     文本/表格采购接口
    └── template/route.ts     标准采购表模板

src/chat/
├── contracts.ts             有界多轮消息契约
└── service.ts               采购对话提示词与模型调用

src/providers/
└── responses-model.ts       文本、严格 JSON 与强制命名工具调用

src/sourcing/
├── contracts.ts             Zod 输入输出契约与精确数量校验
├── sheet-parser.ts          固定表头解析
├── skill-loader.ts          必读 Skill 与版本/哈希审计
├── product-url.ts           1688 商品 URL 规范化与来源 ID
├── workflow.ts              搜索、续跑、排序和失败状态机
└── service.ts               多采购项编排
```

## Hermes 一致性说明

仓库保留 Hermes 的“Skill 指导 + 模型工具调用 + 程序执行工具 + 程序继续编排”基本分层，并使用 Responses API 的标准函数工具结构。

普通聊天重新采用 Hermes 的“用户消息 + 对话历史 → 助手最终回复”行为；对话历史只保存在页面内存。项目仍明确偏离通用 Hermes Agent：程序确定性地把搜索模式、`搜索 …` 指令和采购表路由到专属 1688 状态机，并在其中强制 Skill、工具调用和精确数量校验。具体评估见 `docs/superpowers/plans/2026-07-28-chat-and-sourcing-routing.md`。

## 测试分支

仓库规则要求测试代码与生产分支分离。本功能的测试保存在 `agent/1688-web-sourcing-tests`，测试前需先合入对应生产分支的最新提交。
