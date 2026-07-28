// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import HomePage from "../../app/page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function sourcingResponse(name = "不锈钢保温杯") {
  return {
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
        name,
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
      queriesUsed: [`${name} site:detail.1688.com`],
      results: [{
        rank: 1,
        sourceResultId: "candidate_123",
        productTitle: `${name} 1688 商品`,
        productUrl: "https://detail.1688.com/offer/123.html",
        matchReason: "名称和规格匹配",
        missingOrUnclear: ["材质牌号"],
      }],
    }],
  };
}

describe("chat and sourcing page routing", () => {
  it("routes default text to normal chat without sourcing form data", async () => {
    const user = userEvent.setup();
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requestUrl = String(input);
      requestInit = init;
      return Response.json({ reply: "你好，我可以帮你梳理采购需求。" });
    }));

    render(<HomePage />);
    const textbox = screen.getByRole("textbox", { name: "采购对话或商品搜索" });
    await user.type(textbox, "你好");
    await user.click(screen.getByRole("button", { name: "发送消息" }));

    expect(await screen.findByText("你好，我可以帮你梳理采购需求。")).toBeTruthy();
    expect(requestUrl).toBe("/api/chat");
    expect(requestInit?.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(String(requestInit?.body))).toEqual({ messages: [{ role: "user", content: "你好" }] });
    expect(screen.queryByRole("combobox", { name: "商品链接数量" })).toBeNull();
  });

  it("routes selected search mode with the exact count and renders auditable links", async () => {
    const user = userEvent.setup();
    let resolveResponse!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => { resolveResponse = resolve; });
    let requestUrl = "";
    let submittedForm: FormData | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requestUrl = String(input);
      submittedForm = init?.body as FormData;
      return await pending;
    }));

    render(<HomePage />);
    await user.click(screen.getByRole("button", { name: /不锈钢保温杯 500ml 带提手/u }));
    await user.selectOptions(screen.getByRole("combobox", { name: "商品链接数量" }), "1");
    await user.click(screen.getByRole("button", { name: "开始搜索" }));

    expect((screen.getByRole("textbox", { name: "采购对话或商品搜索" }) as HTMLTextAreaElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "上传采购表" }) as HTMLButtonElement).disabled).toBe(true);
    expect(requestUrl).toBe("/api/sourcing");
    expect(submittedForm?.get("query")).toBe("不锈钢保温杯 500ml 带提手");
    expect(submittedForm?.get("requestedCount")).toBe("1");

    resolveResponse(Response.json(sourcingResponse()));

    const link = await screen.findByRole("link", { name: /不锈钢保温杯 1688 商品/u });
    expect(link.getAttribute("href")).toBe("https://detail.1688.com/offer/123.html");
    expect(link.getAttribute("target")).toBe("_blank");
    await user.click(screen.getByText("执行审计"));
    expect(screen.getByText("1688-find-product-links v2.0.0")).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "采购对话或商品搜索" }) as HTMLTextAreaElement).disabled).toBe(false);
  });

  it("routes a 搜索 command to sourcing even while normal chat is selected", async () => {
    const user = userEvent.setup();
    let requestUrl = "";
    let submittedForm: FormData | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requestUrl = String(input);
      submittedForm = init?.body as FormData;
      return Response.json(sourcingResponse("蓝牙耳机"));
    }));

    render(<HomePage />);
    await user.type(screen.getByRole("textbox", { name: "采购对话或商品搜索" }), "搜索 蓝牙耳机");
    expect(screen.getByRole("combobox", { name: "商品链接数量" })).toBeTruthy();
    await user.selectOptions(screen.getByRole("combobox", { name: "商品链接数量" }), "1");
    await user.click(screen.getByRole("button", { name: "开始搜索" }));

    await screen.findByRole("link", { name: /蓝牙耳机 1688 商品/u });
    expect(requestUrl).toBe("/api/sourcing");
    expect(submittedForm?.get("query")).toBe("搜索 蓝牙耳机");
  });

  it("routes even a bare 搜索 prefix to sourcing for deterministic validation", async () => {
    const user = userEvent.setup();
    let requestUrl = "";
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      requestUrl = String(input);
      return Response.json({ error: "请输入要搜索的商品名称" }, { status: 400 });
    }));

    render(<HomePage />);
    await user.type(screen.getByRole("textbox", { name: "采购对话或商品搜索" }), "搜索");
    expect(screen.getByRole("combobox", { name: "商品链接数量" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "开始搜索" }));

    expect(await screen.findByText("请输入要搜索的商品名称")).toBeTruthy();
    expect(requestUrl).toBe("/api/sourcing");
  });

  it("always routes an uploaded procurement workbook to sourcing", async () => {
    const user = userEvent.setup();
    let requestUrl = "";
    let submittedForm: FormData | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requestUrl = String(input);
      submittedForm = init?.body as FormData;
      return Response.json(sourcingResponse("采购表商品"));
    }));

    const { container } = render(<HomePage />);
    const upload = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!upload) throw new Error("missing file input");
    const workbook = new File([new Uint8Array([1, 2, 3])], "采购表.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    await user.upload(upload, workbook);
    await user.selectOptions(screen.getByRole("combobox", { name: "商品链接数量" }), "1");
    await user.click(screen.getByRole("button", { name: "开始搜索" }));

    await screen.findByRole("link", { name: /采购表商品 1688 商品/u });
    expect(requestUrl).toBe("/api/sourcing");
    expect((submittedForm?.get("file") as File | null)?.name).toBe("采购表.xlsx");
    expect(submittedForm?.get("query")).toBeNull();
  });
});
