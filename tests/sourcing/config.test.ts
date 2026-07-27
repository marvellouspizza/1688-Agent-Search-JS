import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { APP_HOME_ENV, loadPurchaseConfig } from "../../src/config";

function configHome(payload: Record<string, unknown>): string {
  const directory = mkdtempSync(join(tmpdir(), "as1688-config-"));
  writeFileSync(join(directory, "config.json"), JSON.stringify(payload));
  return directory;
}

describe("purchase config migration", () => {
  it("rejects removed generic runtime keys instead of silently ignoring them", () => {
    const environ = { [APP_HOME_ENV]: configHome({ openai_runtime: "codex_app_server" }) };
    expect(() => loadPurchaseConfig({ environ })).toThrow(/旧配置项已移除：openai_runtime/u);
  });

  it("rejects unknown keys", () => {
    const environ = { [APP_HOME_ENV]: configHome({ surprise: true }) };
    expect(() => loadPurchaseConfig({ environ })).toThrow(/未知配置项：surprise/u);
  });

  it("rejects malformed values instead of silently selecting defaults", () => {
    const environ = { [APP_HOME_ENV]: configHome({ provider: 1688 }) };
    expect(() => loadPurchaseConfig({ environ })).toThrow(/provider 必须是非空字符串/u);
  });
});
