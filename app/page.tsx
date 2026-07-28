"use client";

import {
  ArrowSquareOut,
  CaretDown,
  ChatCircleDots,
  CheckCircle,
  FileXls,
  MagnifyingGlass,
  PaperPlaneTilt,
  Plus,
  SidebarSimple,
  SpinnerBall,
  SpinnerGap,
  UploadSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useRef, useState, type FormEvent } from "react";

import type { ChatMessage, ChatResponse } from "../src/chat/contracts";
import type { SourcingResponse } from "../src/sourcing/contracts";

interface RecentTask {
  readonly label: string;
  readonly createdAt: string;
  readonly status: "completed" | "failed";
}

type InputMode = "chat" | "search";

const SEARCH_EXAMPLES = [
  "不锈钢保温杯 500ml 带提手",
  "蓝牙耳机 主动降噪",
  "办公椅 人体工学 可调节",
  "充电宝 20000mAh 快充",
  "无线键盘 静音办公",
  "布艺收纳箱 大号 带盖",
] as const;

const CHAT_HISTORY_MAX_MESSAGES = 23;
const CHAT_HISTORY_MAX_CHARACTERS = 40_000;

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<InputMode>("chat");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [requestedCount, setRequestedCount] = useState(20);
  const [result, setResult] = useState<SourcingResponse | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [recentTasks, setRecentTasks] = useState<RecentTask[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const searchTriggered = Boolean(file) || mode === "search" || isSearchCommand(query);
  const hasInput = Boolean(query.trim() || file);
  const hasOutput = Boolean(result || messages.length > 0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasInput || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      if (searchTriggered) await submitSourcing();
      else await submitChat();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "无法连接服务");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitChat() {
    const userMessage: ChatMessage = { role: "user", content: query.trim() };
    const requestMessages = boundChatHistory([...messages, userMessage]);
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: requestMessages }),
    });
    const payload: unknown = await response.json();
    if (!isChatResponse(payload)) throw new Error(apiError(payload, "对话没有返回有效回复"));
    setResult(null);
    setMessages([...requestMessages, { role: "assistant", content: payload.reply }]);
    setQuery("");
  }

  async function submitSourcing() {
    const form = new FormData();
    form.set("requestedCount", String(requestedCount));
    if (file) form.set("file", file);
    else form.set("query", query.trim());
    const response = await fetch("/api/sourcing", { method: "POST", body: form });
    const payload: unknown = await response.json();
    if (!isSourcingResponse(payload)) throw new Error(apiError(payload, "搜索没有返回有效结果"));
    setMessages([]);
    setResult(payload);
    rememberTask({
      label: file?.name ?? query.trim().replace(/^搜索(?:一下)?\s*/u, ""),
      createdAt: new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date()),
      status: payload.status,
    });
  }

  function rememberTask(task: RecentTask) {
    setRecentTasks((current) => [task, ...current.filter((item) => item.label !== task.label)].slice(0, 8));
  }

  function chooseFile(selected: File | null) {
    setFile(selected);
    if (selected) {
      setMode("search");
      setQuery("");
    }
    setError("");
  }

  function selectMode(nextMode: InputMode) {
    setMode(nextMode);
    setFile(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function reset() {
    setQuery("");
    setFile(null);
    setMode("chat");
    setMessages([]);
    setResult(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="采购任务侧栏">
        <div className="brand-row">
          <a className="brand" href="#top" aria-label="采购智能体首页">
            <span className="brand-mark"><SpinnerBall size={27} weight="fill" /></span>
            <span>采购智能体</span>
          </a>
          <button className="icon-button" type="button" aria-label="收起侧栏" disabled={submitting}><SidebarSimple size={20} /></button>
        </div>
        <button className="new-task-button" type="button" onClick={reset} disabled={submitting}>
          <Plus size={17} weight="bold" />
          新建采购
        </button>

        <div className="history">
          <p className="history-title">{recentTasks.length > 0 ? "最近搜索" : "搜索示例"}</p>
          {recentTasks.length > 0 ? recentTasks.map((task) => (
            <button className="history-item" type="button" key={`${task.label}-${task.createdAt}`} disabled={submitting}>
              <span>{task.label}</span>
              <small>{task.createdAt}</small>
            </button>
          )) : SEARCH_EXAMPLES.map((example) => (
            <button
              className="history-item example"
              type="button"
              key={example}
              disabled={submitting}
              onClick={() => { setQuery(example); setFile(null); setMode("search"); }}
            >
              <span>{example}</span>
              <small>点击进入商品搜索</small>
            </button>
          ))}
        </div>

        <div className="sidebar-note">
          <CheckCircle size={18} weight="fill" />
          <span>正常聊天 · 搜索严格校验</span>
        </div>
      </aside>

      <main className={`main-canvas${hasOutput ? " has-results" : ""}`} id="top">
        <header className="topbar">
          <div className="topbar-center">
            <button className="nav-link" type="button" disabled={submitting} onClick={() => setHelpOpen((open) => !open)}>
              使用说明 <CaretDown size={14} weight="bold" />
            </button>
            <a className="nav-link" href="/api/template">
              表格模板 <CaretDown size={14} weight="bold" />
            </a>
          </div>
          <div className="topbar-actions">
            <button className="plain-action" type="button" disabled={submitting} onClick={() => setHelpOpen((open) => !open)}>帮助</button>
            <button className="settings-button" type="button" disabled={submitting} onClick={() => setHelpOpen((open) => !open)}>设置</button>
          </div>
          {helpOpen ? (
            <div className="help-popover" role="dialog" aria-label="使用说明">
              <button type="button" aria-label="关闭" disabled={submitting} onClick={() => setHelpOpen(false)}><X size={16} /></button>
              <strong>聊天与搜索，按程序明确分流</strong>
              <p>普通文字用于正常对话。选择“搜索商品”、输入“搜索 商品名称”，或上传固定表头采购表时，程序才会强制读取 Skill、调用搜索工具并严格校验链接数量。</p>
            </div>
          ) : null}
        </header>

        <section className="hero" aria-labelledby="hero-title">
          <h1 id="hero-title">
            <span className="hero-mark"><SpinnerBall size={50} weight="fill" /></span>
            <span>能聊天，也能按流程找商品</span>
          </h1>

          <form className="composer" onSubmit={handleSubmit}>
            <div className="composer-inner">
              {file ? (
                <div className="selected-file">
                  <FileXls size={24} weight="duotone" />
                  <span>{file.name}</span>
                  <button type="button" aria-label="移除采购表" disabled={submitting} onClick={() => chooseFile(null)}><X size={16} /></button>
                </div>
              ) : (
                <textarea
                  aria-label="采购对话或商品搜索"
                  value={query}
                  disabled={submitting}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={searchTriggered ? "输入要搜索的商品名称…" : "聊聊采购需求，或输入“搜索 商品名称”…"}
                  maxLength={searchTriggered ? 500 : 4_000}
                  rows={2}
                />
              )}

              <div className="composer-toolbar">
                <div className="input-actions">
                  <button className={`mode-button${mode === "chat" && !file ? " active" : ""}`} type="button" disabled={submitting} onClick={() => selectMode("chat")}>
                    <ChatCircleDots size={18} weight="bold" />
                    正常聊天
                  </button>
                  <button className={`mode-button${mode === "search" || file ? " active" : ""}`} type="button" disabled={submitting} onClick={() => selectMode("search")}>
                    <MagnifyingGlass size={18} weight="bold" />
                    搜索商品
                  </button>
                  <button className="mode-button upload" type="button" disabled={submitting} onClick={() => fileInputRef.current?.click()}>
                    <UploadSimple size={18} weight="bold" />
                    上传采购表
                  </button>
                  <input
                    ref={fileInputRef}
                    hidden
                    type="file"
                    disabled={submitting}
                    accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
                  />
                </div>

                <div className="submit-actions">
                  {searchTriggered ? (
                    <label className="count-control" title="每个商品需要返回的链接数">
                      <span className="sr-only">商品链接数量</span>
                      <select value={requestedCount} disabled={submitting} onChange={(event) => setRequestedCount(Number(event.target.value))}>
                        {Array.from({ length: 20 }, (_, index) => index + 1).map((count) => (
                          <option value={count} key={count}>{count}</option>
                        ))}
                      </select>
                      <CaretDown size={15} weight="bold" />
                    </label>
                  ) : null}
                  <button className="send-button" type="submit" disabled={!hasInput || submitting} aria-label={searchTriggered ? "开始搜索" : "发送消息"}>
                    {submitting ? <SpinnerGap className="spin" size={23} weight="bold" /> : <PaperPlaneTilt size={23} weight="fill" />}
                  </button>
                </div>
              </div>
            </div>
          </form>
          <p className="validation-note">
            {searchTriggered
              ? `强制读取 Skill、调用搜索工具并严格返回 ${requestedCount} 个商品链接`
              : "普通聊天不会调用搜索 · 输入“搜索 商品”可自动触发强制流程"}
          </p>
        </section>

        {submitting ? (
          <section className="progress-card" aria-live="polite">
            <span className="progress-icon"><SpinnerGap className="spin" size={24} /></span>
            {searchTriggered ? (
              <div><strong>正在执行 1688 专属搜索</strong><p>读取指定 Skill、强制调用搜索工具并校验商品链接…</p></div>
            ) : (
              <div><strong>正在回复</strong><p>这次是普通对话，不会调用商品搜索工具…</p></div>
            )}
          </section>
        ) : null}

        {error ? (
          <section className="error-card" role="alert">
            <WarningCircle size={22} weight="fill" />
            <div><strong>请求失败</strong><p>{error}</p></div>
          </section>
        ) : null}

        {messages.length > 0 ? <ChatPanel messages={messages} /> : null}
        {result ? <ResultsPanel result={result} /> : null}
      </main>
    </div>
  );
}

function ChatPanel({ messages }: { readonly messages: readonly ChatMessage[] }) {
  return (
    <section className="chat-panel" aria-live="polite" aria-label="采购对话">
      <div className="chat-heading">
        <span className="status-pill completed">普通对话</span>
        <h2>采购智能体</h2>
      </div>
      <div className="chat-messages">
        {messages.map((message, index) => (
          <article className={`chat-message ${message.role}`} key={`${message.role}-${index}`}>
            <span>{message.role === "user" ? "你" : "采购智能体"}</span>
            <p>{message.content}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function ResultsPanel({ result }: { readonly result: SourcingResponse }) {
  return (
    <section className="results-panel" aria-live="polite">
      <div className="results-heading">
        <div>
          <span className={`status-pill ${result.status}`}>{statusText(result.status)}</span>
          <h2>采购搜索结果</h2>
        </div>
        <p>{result.completedCount} 项完成 · {result.failedCount} 项失败 · 每个成功条目均为 {result.requestedCount} 个唯一商品链接</p>
      </div>

      <div className="item-results">
        {result.items.map((item, itemIndex) => (
          <article className="item-card" key={`${item.item.name}-${item.item.sourceRow ?? itemIndex}`}>
            <div className="item-card-header">
              <div>
                <span className="item-index">{String(itemIndex + 1).padStart(2, "0")}</span>
                <h3>{item.item.name}</h3>
                {item.item.specification ? <p>{item.item.specification}</p> : null}
              </div>
              <span className={`item-status ${item.status}`}>{item.status === "completed" ? `${item.results.length} / ${item.requestedCount}` : `${item.foundCount} / ${item.requestedCount}`}</span>
            </div>

            {item.status === "failed" ? (
              <div className="item-failure"><WarningCircle size={19} weight="fill" /><span>{item.reason}</span></div>
            ) : (
              <ol className="product-list">
                {item.results.map((product) => (
                  <li key={product.sourceResultId}>
                    <span className="rank">{String(product.rank).padStart(2, "0")}</span>
                    <div className="product-copy">
                      <a href={product.productUrl} target="_blank" rel="noreferrer">
                        {product.productTitle ?? "1688 商品详情"}
                        <ArrowSquareOut size={16} weight="bold" />
                      </a>
                      <p>{product.matchReason}</p>
                      {product.missingOrUnclear.length > 0 ? <small>待确认：{product.missingOrUnclear.join("、")}</small> : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}

            <details className="audit-details">
              <summary>执行审计</summary>
              <div>
                <strong>实际搜索词</strong>
                {item.queriesUsed.length > 0 ? (
                  <ol>{item.queriesUsed.map((usedQuery) => <li key={usedQuery}>{usedQuery}</li>)}</ol>
                ) : <p>尚未执行有效搜索</p>}
                {item.status === "completed" ? (
                  <>
                    <strong>强制读取的 Skill</strong>
                    <ul>{item.skillAudit.map((skill) => (
                      <li key={skill.name}><span>{skill.name} v{skill.version}</span><code>{skill.sha256}</code></li>
                    ))}</ul>
                  </>
                ) : null}
              </div>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}

function isSearchCommand(value: string): boolean {
  return /^\s*搜索(?:一下)?\s*\S/u.test(value);
}

function boundChatHistory(messages: ChatMessage[]): ChatMessage[] {
  const bounded = messages.slice();
  while (bounded.length > CHAT_HISTORY_MAX_MESSAGES
    || bounded.reduce((sum, message) => sum + message.content.length, 0) > CHAT_HISTORY_MAX_CHARACTERS) {
    bounded.splice(0, Math.min(2, bounded.length - 1));
  }
  return bounded;
}

function apiError(value: unknown, fallback: string): string {
  return isRecord(value) && typeof value.error === "string" ? value.error : fallback;
}

function isChatResponse(value: unknown): value is ChatResponse {
  return isRecord(value) && typeof value.reply === "string" && Boolean(value.reply.trim());
}

function statusText(status: SourcingResponse["status"]): string {
  return status === "completed" ? "全部完成" : "未达到要求";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSourcingResponse(value: unknown): value is SourcingResponse {
  return isRecord(value)
    && Array.isArray(value.items)
    && (value.status === "completed" || value.status === "failed")
    && typeof value.requestedCount === "number"
    && typeof value.itemCount === "number"
    && typeof value.completedCount === "number"
    && typeof value.failedCount === "number";
}
