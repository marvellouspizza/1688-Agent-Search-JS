"use client";

import {
  ArrowSquareOut,
  CaretDown,
  CheckCircle,
  FileXls,
  MagnifyingGlass,
  PaperPlaneTilt,
  Plus,
  SidebarSimple,
  SpinnerGap,
  SpinnerBall,
  UploadSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useRef, useState, type FormEvent } from "react";

import type { SourcingResponse } from "../src/sourcing/contracts";

interface RecentTask {
  readonly label: string;
  readonly createdAt: string;
  readonly status: "completed" | "failed";
}

const SEARCH_EXAMPLES = [
  "不锈钢保温杯 500ml 带提手",
  "蓝牙耳机 主动降噪",
  "办公椅 人体工学 可调节",
  "充电宝 20000mAh 快充",
  "无线键盘 静音办公",
  "布艺收纳箱 大号 带盖",
] as const;

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [requestedCount, setRequestedCount] = useState(20);
  const [result, setResult] = useState<SourcingResponse | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [recentTasks, setRecentTasks] = useState<RecentTask[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasInput = Boolean(query.trim() || file);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasInput || submitting) return;
    setSubmitting(true);
    setError("");
    setResult(null);
    const form = new FormData();
    form.set("requestedCount", String(requestedCount));
    if (file) form.set("file", file);
    else form.set("query", query.trim());
    try {
      const response = await fetch("/api/sourcing", { method: "POST", body: form });
      const payload: unknown = await response.json();
      if (isSourcingResponse(payload)) {
        setResult(payload);
        rememberTask({
          label: file?.name ?? query.trim().replace(/^搜索\s*/u, ""),
          createdAt: new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date()),
          status: payload.status,
        });
      } else {
        setError(isRecord(payload) && typeof payload.error === "string" ? payload.error : "请求没有返回有效结果");
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "无法连接服务");
    } finally {
      setSubmitting(false);
    }
  }

  function rememberTask(task: RecentTask) {
    setRecentTasks((current) => {
      return [task, ...current.filter((item) => item.label !== task.label)].slice(0, 8);
    });
  }

  function chooseFile(selected: File | null) {
    setFile(selected);
    if (selected) setQuery("");
    setError("");
  }

  function reset() {
    setQuery("");
    setFile(null);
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
          <p className="history-title">{recentTasks.length > 0 ? "最近任务" : "搜索示例"}</p>
          {recentTasks.length > 0 ? recentTasks.map((task) => (
            <button className="history-item" type="button" key={`${task.label}-${task.createdAt}`} disabled={submitting}>
              <span>{task.label}</span>
              <small>{task.createdAt}</small>
            </button>
          )) : (
            SEARCH_EXAMPLES.map((example) => (
              <button className="history-item example" type="button" key={example} disabled={submitting} onClick={() => { setQuery(example); setFile(null); }}>
                <span>{example}</span>
                <small>点击填入搜索框</small>
              </button>
            ))
          )}
        </div>

        <div className="sidebar-note">
          <CheckCircle size={18} weight="fill" />
          <span>仅输出经校验的 1688 商品链接</span>
        </div>
      </aside>

      <main className={`main-canvas${result ? " has-results" : ""}`} id="top">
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
              <strong>两种方式，结果规则相同</strong>
              <p>输入“搜索 商品名称”，或上传固定 8 列表头的采购表。每个商品必须返回你指定数量的不同 1688 商品详情链接，否则明确标记失败。</p>
            </div>
          ) : null}
        </header>

        <section className="hero" aria-labelledby="hero-title">
          <h1 id="hero-title">
            <span className="hero-mark"><SpinnerBall size={50} weight="fill" /></span>
            <span>一句话，找到准确的商品链接</span>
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
                  aria-label="商品搜索需求"
                  value={query}
                  disabled={submitting}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="输入商品名称，或上传采购表…"
                  maxLength={500}
                  rows={2}
                />
              )}

              <div className="composer-toolbar">
                <div className="input-actions">
                  <button className="mode-button active" type="button" disabled={submitting} onClick={() => { setFile(null); fileInputRef.current?.focus(); }}>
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
                  <label className="count-control" title="每个商品需要返回的链接数">
                    <span className="sr-only">商品链接数量</span>
                    <select value={requestedCount} disabled={submitting} onChange={(event) => setRequestedCount(Number(event.target.value))}>
                      {Array.from({ length: 20 }, (_, index) => index + 1).map((count) => (
                        <option value={count} key={count}>{count}</option>
                      ))}
                    </select>
                    <CaretDown size={15} weight="bold" />
                  </label>
                  <button className="send-button" type="submit" disabled={!hasInput || submitting} aria-label="开始搜索">
                    {submitting ? <SpinnerGap className="spin" size={23} weight="bold" /> : <PaperPlaneTilt size={23} weight="fill" />}
                  </button>
                </div>
              </div>
            </div>
          </form>
          <p className="validation-note">只返回经程序校验的 1688 商品详情链接 · 每项严格 {requestedCount} 个</p>
        </section>

        {submitting ? (
          <section className="progress-card" aria-live="polite">
            <span className="progress-icon"><SpinnerGap className="spin" size={24} /></span>
            <div><strong>正在执行 1688 专属搜索</strong><p>读取指定 Skill、强制调用搜索工具并校验商品链接…</p></div>
          </section>
        ) : null}

        {error ? (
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
                  <ol>{item.queriesUsed.map((query) => <li key={query}>{query}</li>)}</ol>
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
