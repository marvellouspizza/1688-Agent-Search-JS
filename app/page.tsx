"use client";

import {
  ArrowSquareOut,
  ArrowLeft,
  CaretDown,
  ChatCircleText,
  ClipboardText,
  ClockCounterClockwise,
  Cube,
  FileXls,
  MagnifyingGlass,
  Paperclip,
  PaperPlaneTilt,
  Plus,
  SidebarSimple,
  Sparkle,
  SpinnerGap,
  UserCircle,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";

import type { ChatMessage, ChatResponse } from "../src/chat/contracts";
import type { SourcingResponse } from "../src/sourcing/contracts";

const CHAT_HISTORY_MAX_MESSAGES = 23;
const CHAT_HISTORY_MAX_CHARACTERS = 40_000;
const SAMPLE_CHAT_MESSAGES: ChatMessage[] = [
  { role: "user", content: "你好" },
  { role: "assistant", content: "你好！有什么我可以帮你的吗？" },
  { role: "user", content: "今天天气" },
  { role: "assistant", content: "你想查看哪个城市的天气？告诉我城市名称，我可以帮你查询。" },
];

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [requestedCount, setRequestedCount] = useState(20);
  const [result, setResult] = useState<SourcingResponse | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [chatStarted, setChatStarted] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const searchTriggered = isSearchCommand(query);
  const hasInput = Boolean(query.trim());
  const hasConversation = chatStarted;
  const hasOutput = Boolean(result || hasConversation);
  const recentChatTitle = messages.filter((message) => message.role === "user").at(-1)?.content.trim() || "今天天气";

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
    setResult(null);
    setChatStarted(true);
    setMessages([...messages, userMessage]);
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: requestMessages }),
    });
    const payload: unknown = await response.json();
    if (!isChatResponse(payload)) throw new Error(apiError(payload, "对话没有返回有效回复"));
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
    setChatStarted(false);
    setMessages([]);
    setResult(payload);
  }

  function chooseFile(selected: File | null) {
    setFile(selected);
    setError("");
  }

  function returnToWorkbench() {
    setQuery("");
    setFile(null);
    setError("");
    setChatStarted(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function openRecentChat() {
    if (messages.length === 0) setMessages([...SAMPLE_CHAT_MESSAGES]);
    setQuery("");
    setFile(null);
    setResult(null);
    setError("");
    setChatStarted(true);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function reset() {
    setQuery("");
    setFile(null);
    setMessages([]);
    setResult(null);
    setError("");
    setChatStarted(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <div className={`app-shell${hasConversation ? " chat-active" : ""}${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <input
        ref={fileInputRef}
        hidden
        type="file"
        disabled={submitting}
        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
      />
      <aside className="sidebar" aria-label="采购任务侧栏">
        <div className="brand-row">
          <a className="brand" href="#top" aria-label="Procurement AI 首页">
            <span>PROCUREMENT AI</span>
          </a>
          <button
            className="icon-button"
            type="button"
            aria-label="收起侧栏"
            aria-expanded={!sidebarCollapsed}
            disabled={submitting}
            onClick={() => setSidebarCollapsed(true)}
          >
            <SidebarSimple size={20} />
          </button>
        </div>

        <button className="sidebar-new-chat" type="button" disabled={submitting} onClick={reset}>
          <Plus size={17} weight="bold" />
          <span>新聊天</span>
        </button>

        <div className="sidebar-recent-heading">
          <ClockCounterClockwise size={17} />
          <span>最近聊天</span>
        </div>

        <button
          className="sidebar-recent-chat"
          type="button"
          aria-label={`打开最近聊天：${recentChatTitle}`}
          disabled={submitting}
          onClick={openRecentChat}
        >
          <ChatCircleText size={17} />
          <span>
            <strong>{recentChatTitle}</strong>
            <small>{messages.length > 0 ? "继续上次对话" : "示例对话"}</small>
          </span>
        </button>

        <nav className="sidebar-navigation" aria-label="采购示例页面">
          <div className="sidebar-nav-item">
            <Cube size={18} />
            <span>采购批次</span>
          </div>

          <div className="sidebar-nav-group">
            <div className="sidebar-nav-item sidebar-nav-parent">
              <ClipboardText size={18} weight="bold" />
              <span>采购清单</span>
              <CaretDown className="sidebar-nav-caret" size={15} weight="bold" />
            </div>
            <div className="sidebar-nav-children">
              <div className="sidebar-nav-child active">物料明细</div>
              <div className="sidebar-nav-child">清单梳理</div>
            </div>
          </div>

          <div className="sidebar-nav-item">
            <MagnifyingGlass size={18} />
            <span>搜索结果</span>
          </div>
        </nav>
      </aside>

      <button
        className="sidebar-reopen"
        type="button"
        aria-label="展开侧栏"
        aria-expanded={!sidebarCollapsed}
        disabled={submitting}
        onClick={() => setSidebarCollapsed(false)}
      >
        <SidebarSimple size={20} />
      </button>

      <main className={`main-canvas${hasOutput ? " has-results" : ""}${hasConversation ? " chat-mode" : ""}`} id="top">
        <header className={`topbar${hasConversation ? " chat-topbar" : ""}`}>
          {hasConversation ? (
            <div className="chat-topbar-content">
              <button className="chat-back-button" type="button" disabled={submitting} onClick={returnToWorkbench}>
                <ArrowLeft size={17} weight="bold" />
                返回工作台
              </button>
              <div className="chat-topbar-title">
                <span>采购智能体</span>
                <small>1688 采购对话</small>
              </div>
              <button className="chat-new-button" type="button" disabled={submitting} onClick={reset}>
                <Plus size={16} weight="bold" />
                新对话
              </button>
            </div>
          ) : (
            <>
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
                  <p>默认是普通聊天。只有文字以“搜索”开头时才执行 1688 搜索；上传采购表后仍需输入“搜索表格商品”。</p>
                </div>
              ) : null}
            </>
          )}
        </header>

        <section className={`hero${hasConversation ? " conversation-hero" : ""}`} aria-labelledby={hasConversation ? "conversation-title" : "hero-title"}>
          {hasConversation ? (
            <ConversationComposer
              error={error}
              file={file}
              messages={messages}
              onAttach={() => fileInputRef.current?.click()}
              onChange={setQuery}
              onCountChange={setRequestedCount}
              onRemoveFile={() => chooseFile(null)}
              onSubmit={handleSubmit}
              requestedCount={requestedCount}
              searchTriggered={searchTriggered}
              submitting={submitting}
              value={query}
            />
          ) : (
            <>
              <h1 id="hero-title">
                <span className="hero-title-copy">
                  <span className="hero-title-lead">Chat naturally.</span>
                  <span className="hero-title-accent"> Source products.</span>
                </span>
              </h1>

              <form className="composer" onSubmit={handleSubmit}>
                <div className="composer-inner">
                  <textarea
                    aria-label="采购对话或商品搜索"
                    value={query}
                    disabled={submitting}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={submitOnEnter}
                    placeholder="输入消息，或输入“搜索 商品名称”…"
                    maxLength={searchTriggered ? 500 : 4_000}
                    rows={2}
                  />

                  {file ? (
                    <div className="selected-file">
                      <FileXls size={18} weight="duotone" />
                      <span>{file.name}</span>
                      <small>输入“搜索表格商品”后开始搜索</small>
                      <button type="button" aria-label="移除采购表" disabled={submitting} onClick={() => chooseFile(null)}><X size={14} /></button>
                    </div>
                  ) : null}

                  <div className="composer-toolbar">
                    <div className="input-actions">
                      <button className="attachment-button" type="button" disabled={submitting} aria-label="添加采购表附件" onClick={() => fileInputRef.current?.click()}>
                        <Paperclip size={19} weight="bold" />
                      </button>
                      {file || searchTriggered ? (
                        <span className="composer-hint">
                          <span className="online-dot" />
                          {file && !searchTriggered ? "已附加表格，输入“搜索表格商品”后搜索" : "将执行 1688 强制搜索流程"}
                        </span>
                      ) : null}
                    </div>

                    <div className="submit-actions">
                      {searchTriggered ? (
                        <label className="count-control compact" title="每个商品需要返回的链接数">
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
            </>
          )}
        </section>

        {!hasConversation && submitting ? (
          <section className="progress-card" aria-live="polite">
            <span className="progress-icon"><SpinnerGap className="spin" size={24} /></span>
            {searchTriggered ? (
              <div><strong>正在执行 1688 专属搜索</strong><p>读取指定 Skill、强制调用搜索工具并校验商品链接…</p></div>
            ) : (
              <div><strong>正在回复</strong><p>这次是普通对话，不会调用商品搜索工具…</p></div>
            )}
          </section>
        ) : null}

        {!hasConversation && error ? (
          <section className="error-card" role="alert">
            <WarningCircle size={22} weight="fill" />
            <div><strong>请求失败</strong><p>{error}</p></div>
          </section>
        ) : null}

        {result ? <ResultsPanel result={result} /> : null}
      </main>
    </div>
  );
}

function ConversationComposer({
  error,
  file,
  messages,
  onAttach,
  onChange,
  onCountChange,
  onRemoveFile,
  onSubmit,
  requestedCount,
  searchTriggered,
  submitting,
  value,
}: {
  readonly error: string;
  readonly file: File | null;
  readonly messages: readonly ChatMessage[];
  readonly onAttach: () => void;
  readonly onChange: (value: string) => void;
  readonly onCountChange: (count: number) => void;
  readonly onRemoveFile: () => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly requestedCount: number;
  readonly searchTriggered: boolean;
  readonly submitting: boolean;
  readonly value: string;
}) {
  return (
    <form className="conversation-frame" onSubmit={onSubmit}>
      <div className="conversation-heading">
        <div className="conversation-agent">
          <span className="agent-avatar"><Sparkle size={19} weight="fill" /></span>
          <div>
            <div className="conversation-title-row">
              <h1 id="conversation-title">采购智能体</h1>
              <span className="status-pill completed">在线</span>
            </div>
            <p>自然对话，也可以随时进入商品搜索</p>
          </div>
        </div>
        <span className="conversation-mode">{searchTriggered ? "1688 搜索" : "普通对话"}</span>
      </div>

      <div className="conversation-messages" aria-live="polite" aria-label="采购对话">
        {messages.map((message, index) => (
          <article className={`conversation-message ${message.role}`} key={`${message.role}-${index}`}>
            <span className="message-avatar" aria-hidden="true">
              {message.role === "user" ? <UserCircle size={22} weight="fill" /> : <Sparkle size={19} weight="fill" />}
            </span>
            <div className="message-body">
              <span className="message-author">{message.role === "user" ? "你" : "采购智能体"}</span>
              <div className="message-bubble">{message.content}</div>
            </div>
          </article>
        ))}
        {submitting ? (
          <article className="conversation-message assistant typing-message">
            <span className="message-avatar" aria-hidden="true"><Sparkle size={19} weight="fill" /></span>
            <div className="message-body">
              <span className="message-author">采购智能体</span>
              <div className="message-bubble typing-bubble"><SpinnerGap className="spin" size={17} weight="bold" />{searchTriggered ? "正在按流程搜索 1688 商品…" : "正在思考…"}</div>
            </div>
          </article>
        ) : null}
        {error ? (
          <div className="conversation-error" role="alert">
            <WarningCircle size={17} weight="fill" />
            <span>{error}</span>
          </div>
        ) : null}
      </div>

      <div className="conversation-input">
        <textarea
          aria-label="继续采购对话"
          value={value}
          disabled={submitting}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={submitOnEnter}
          placeholder="继续聊天，或输入“搜索 商品名称”…"
          maxLength={searchTriggered ? 500 : 4_000}
          rows={1}
        />
        {file ? (
          <div className="selected-file conversation-file">
            <FileXls size={16} weight="duotone" />
            <span>{file.name}</span>
            <small>输入“搜索表格商品”后开始搜索</small>
            <button type="button" aria-label="移除采购表" disabled={submitting} onClick={onRemoveFile}><X size={13} /></button>
          </div>
        ) : null}
        <div className="conversation-input-footer">
          <div className="conversation-tools">
            <button className="attachment-button" type="button" disabled={submitting} aria-label="添加采购表附件" onClick={onAttach}>
              <Paperclip size={17} weight="bold" />
            </button>
            {file || searchTriggered ? (
              <span className="conversation-hint">
                <span className="online-dot" />
                {file && !searchTriggered ? " 已附加表格，输入“搜索表格商品”后搜索" : " 将执行 1688 强制搜索流程"}
              </span>
            ) : null}
          </div>
          <div className="submit-actions">
            {searchTriggered ? (
              <label className="count-control compact" title="每个商品需要返回的链接数">
                <span className="sr-only">商品链接数量</span>
                <select value={requestedCount} disabled={submitting} onChange={(event) => onCountChange(Number(event.target.value))}>
                  {Array.from({ length: 20 }, (_, index) => index + 1).map((count) => (
                    <option value={count} key={count}>{count}</option>
                  ))}
                </select>
                <CaretDown size={13} weight="bold" />
              </label>
            ) : null}
            <button className="conversation-send" type="submit" disabled={!value.trim() || submitting} aria-label={searchTriggered ? "开始搜索" : "发送消息"}>
              {submitting ? <SpinnerGap className="spin" size={20} weight="bold" /> : <PaperPlaneTilt size={20} weight="fill" />}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

function submitOnEnter(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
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
  return /^\s*搜索/u.test(value);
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
