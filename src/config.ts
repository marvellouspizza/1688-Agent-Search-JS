import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const APP_HOME_ENV = "AGENT_SEARCH_1688_HOME";
export const SKILL_ROOT_ENV = "AGENT_SEARCH_1688_SKILL_ROOT";
export const MODEL_ENV = "AGENT_SEARCH_1688_MODEL";
export const PROVIDER_ENV = "AGENT_SEARCH_1688_PROVIDER";
export const CODEX_PROVIDER = "local-codex-chatgpt";
export const OPENAI_PROVIDER = "openai-api";
export const DEFAULT_PROVIDER = CODEX_PROVIDER;
export const DEFAULT_MODEL = "gpt-5.6-sol";
export const SUPPORTED_PROVIDERS = Object.freeze([CODEX_PROVIDER, OPENAI_PROVIDER] as const);

export type SupportedProvider = (typeof SUPPORTED_PROVIDERS)[number];

export interface PurchaseConfig {
  readonly provider: SupportedProvider;
  readonly model: string;
  readonly requestTimeoutSeconds: number;
  readonly searxngBaseUrl: string;
  readonly searxngTimeoutSeconds: number;
}

export const DEFAULT_CONFIG: PurchaseConfig = Object.freeze({
  provider: DEFAULT_PROVIDER,
  model: DEFAULT_MODEL,
  requestTimeoutSeconds: 300,
  searxngBaseUrl: "http://127.0.0.1:8888",
  searxngTimeoutSeconds: 30,
});

export class PurchaseConfigError extends Error {
  override readonly name = "PurchaseConfigError";
}

export function getPurchaseHome(environ: Readonly<Record<string, string | undefined>> = process.env): string {
  const configured = environ[APP_HOME_ENV]?.trim();
  return configured ? resolve(/* turbopackIgnore: true */ expandUser(configured)) : join(homedir(), ".1688-agent-search");
}

export function loadPurchaseConfig(options: {
  readonly environ?: Readonly<Record<string, string | undefined>>;
} = {}): PurchaseConfig {
  const environ = options.environ ?? process.env;
  const path = join(getPurchaseHome(environ), "config.json");
  let raw: Record<string, unknown> = {};
  if (existsSync(/* turbopackIgnore: true */ path)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(/* turbopackIgnore: true */ path, "utf8"));
      if (!isRecord(parsed)) throw new Error("顶层不是对象");
      raw = parsed;
    } catch (error) {
      throw new PurchaseConfigError(`配置文件损坏：${path}`, { cause: error });
    }
  }

  assertSupportedConfigKeys(raw);
  assertConfigValueTypes(raw);

  const providerValue = environ[PROVIDER_ENV]?.trim() || stringValue(raw.provider) || DEFAULT_PROVIDER;
  if (!(SUPPORTED_PROVIDERS as readonly string[]).includes(providerValue)) {
    throw new PurchaseConfigError(`不支持的模型供应商：${providerValue}`);
  }
  const provider = providerValue as SupportedProvider;
  const model = environ[MODEL_ENV]?.trim() || stringValue(raw.model) || DEFAULT_MODEL;
  const requestTimeoutSeconds = positiveInteger(raw.request_timeout_seconds, DEFAULT_CONFIG.requestTimeoutSeconds);
  const searxngTimeoutSeconds = positiveInteger(raw.searxng_timeout_seconds, DEFAULT_CONFIG.searxngTimeoutSeconds);
  const searxngBaseUrl = stringValue(raw.searxng_base_url) || DEFAULT_CONFIG.searxngBaseUrl;

  return { provider, model, requestTimeoutSeconds, searxngBaseUrl, searxngTimeoutSeconds };
}

const SUPPORTED_CONFIG_KEYS = new Set([
  "provider",
  "model",
  "request_timeout_seconds",
  "searxng_base_url",
  "searxng_timeout_seconds",
]);

const REMOVED_CONFIG_KEYS = new Set([
  "openai_runtime",
  "database_path",
  "max_context_characters",
  "max_iterations",
  "codex_app_server",
]);

function assertSupportedConfigKeys(raw: Record<string, unknown>): void {
  const removed = Object.keys(raw).filter((key) => REMOVED_CONFIG_KEYS.has(key)).sort();
  if (removed.length > 0) {
    throw new PurchaseConfigError(`旧配置项已移除：${removed.join(", ")}；请从 config.json 删除后重试`);
  }
  const unknown = Object.keys(raw).filter((key) => !SUPPORTED_CONFIG_KEYS.has(key)).sort();
  if (unknown.length > 0) throw new PurchaseConfigError(`配置包含未知配置项：${unknown.join(", ")}`);
}

function assertConfigValueTypes(raw: Record<string, unknown>): void {
  for (const key of ["provider", "model", "searxng_base_url"] as const) {
    if (!(key in raw)) continue;
    if (typeof raw[key] !== "string" || !raw[key].trim()) {
      throw new PurchaseConfigError(`${key} 必须是非空字符串`);
    }
  }
}

function positiveInteger(value: unknown, fallback: number): number {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new PurchaseConfigError("超时配置必须是正整数");
  }
  return value;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function expandUser(path: string): string {
  return path === "~" ? homedir() : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
