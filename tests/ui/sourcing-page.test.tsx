// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import HomePage from "../../app/page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("sourcing page", () => {
  it("submits the selected exact count, locks controls, and renders auditable links", async () => {
    const user = userEvent.setup();
    let resolveResponse!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => { resolveResponse = resolve; });
    let submittedForm: FormData | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      submittedForm = init?.body as FormData;
      return await pending;
    }));

    render(<HomePage />);
    await user.click(screen.getByRole("button", { name: /不锈钢保温杯 500ml 带提手/u }));
    await user.selectOptions(screen.getByRole("combobox", { name: "商品链接数量" }), "1");
    await user.click(screen.getByRole("button", { name: "开始搜索" }));

    expect((screen.getByRole("textbox", { name: "商品搜索需求" }) as HTMLTextAreaElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "上传采购表" }) as HTMLButtonElement).disabled).toBe(true);
    expect(submittedForm?.get("query")).toBe("不锈钢保温杯 500ml 带提手");
    expect(submittedForm?.get("requestedCount")).toBe("1");

    resolveResponse(Response.json({
      status: "completed",
      requestedCount: 1,
      itemCount: 1,
      completedCount: 1,
      failedCount: 0,
      items: [{
        status: "completed",
        item: {
          sourceRow: null,
          invoiceType: "",
          name: "不锈钢保温杯",
          specification: "500ml 带提手",
          brand: "",
          quantity: null,
          unit: "",
          notes: "",
          deliveryAddress: "",
        },
        requestedCount: 1,
        skillAudit: [
          { name: "1688-identify-product-keywords", version: "2.0.0", sha256: "a".repeat(64) },
          { name: "1688-find-product-links", version: "2.0.0", sha256: "b".repeat(64) },
        ],
        queriesUsed: ["不锈钢保温杯 site:detail.1688.com"],
        results: [{
          rank: 1,
          sourceResultId: "candidate_123",
          productTitle: "500ml 不锈钢保温杯",
          productUrl: "https://detail.1688.com/offer/123.html",
          matchReason: "名称和规格匹配",
          missingOrUnclear: ["材质牌号"],
        }],
      }],
    }));

    const link = await screen.findByRole("link", { name: /500ml 不锈钢保温杯/u });
    expect(link.getAttribute("href")).toBe("https://detail.1688.com/offer/123.html");
    expect(link.getAttribute("target")).toBe("_blank");
    await user.click(screen.getByText("执行审计"));
    expect(screen.getByText("1688-find-product-links v2.0.0")).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "商品搜索需求" }) as HTMLTextAreaElement).disabled).toBe(false);
  });
});
