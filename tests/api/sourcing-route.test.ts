import * as XLSX from "xlsx";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PROCUREMENT_HEADERS } from "../../src/sourcing/sheet-parser";

const { runSourcingRequestMock } = vi.hoisted(() => ({
  runSourcingRequestMock: vi.fn(),
}));

vi.mock("../../src/sourcing/service", async () => {
  const actual = await vi.importActual<typeof import("../../src/sourcing/service")>("../../src/sourcing/service");
  return { ...actual, runSourcingRequest: runSourcingRequestMock };
});

import { POST } from "../../app/api/sourcing/route";

const item = {
  sourceRow: null,
  invoiceType: "",
  name: "不锈钢保温杯",
  specification: "",
  brand: "",
  quantity: null,
  unit: "",
  notes: "",
  deliveryAddress: "",
};

function response(status: "completed" | "failed") {
  const completed = status === "completed";
  return {
    status,
    requestedCount: 1,
    itemCount: 1,
    completedCount: completed ? 1 : 0,
    failedCount: completed ? 0 : 1,
    items: completed ? [{
      status: "completed",
      item,
      requestedCount: 1,
      skillAudit: [
        { name: "1688-identify-product-keywords", version: "2.0.0", sha256: "a".repeat(64) },
        { name: "1688-find-product-links", version: "2.0.0", sha256: "b".repeat(64) },
      ],
      queriesUsed: ["杯子 site:detail.1688.com"],
      results: [{
        rank: 1,
        sourceResultId: "candidate_1",
        productTitle: "杯子",
        productUrl: "https://detail.1688.com/offer/1.html",
        matchReason: "匹配",
        missingOrUnclear: [],
      }],
    }] : [{
      status: "failed",
      item,
      requestedCount: 1,
      foundCount: 0,
      queriesUsed: ["杯子 site:detail.1688.com"],
      reason: "没有足够结果",
    }],
  };
}

function requestWith(form: FormData, headers?: HeadersInit): Request {
  return new Request("http://localhost:3000/api/sourcing", { method: "POST", body: form, headers });
}

function workbookFile(rows: unknown[][]): File {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "采购表");
  const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new File([bytes], "采购表.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

beforeEach(() => {
  runSourcingRequestMock.mockReset();
});

describe("POST /api/sourcing", () => {
  it("maps exact text success to HTTP 200", async () => {
    runSourcingRequestMock.mockResolvedValue(response("completed"));
    const form = new FormData();
    form.set("query", "搜索一下 不锈钢保温杯");
    form.set("requestedCount", "1");
    const result = await POST(requestWith(form));
    expect(result.status).toBe(200);
    expect(runSourcingRequestMock).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ name: "不锈钢保温杯" })],
      requestedCount: 1,
    }));
  });

  it("maps any valid sourcing failure to HTTP 422", async () => {
    runSourcingRequestMock.mockResolvedValue(response("failed"));
    const form = new FormData();
    form.set("query", "杯子");
    form.set("requestedCount", "1");
    const result = await POST(requestWith(form));
    expect(result.status).toBe(422);
    await expect(result.json()).resolves.toMatchObject({ status: "failed", failedCount: 1 });
  });

  it("parses the fixed workbook headers before calling the service", async () => {
    runSourcingRequestMock.mockResolvedValue(response("completed"));
    const form = new FormData();
    form.set("file", workbookFile([[...PROCUREMENT_HEADERS], ["", "工业接头", "DN20", "", 10, "个", "", ""]]));
    form.set("requestedCount", "1");
    const result = await POST(requestWith(form));
    expect(result.status).toBe(200);
    expect(runSourcingRequestMock).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ name: "工业接头", specification: "DN20", sourceRow: 2 })],
    }));
  });

  it.each([0, 21])("rejects requestedCount %i", async (count) => {
    const form = new FormData();
    form.set("query", "杯子");
    form.set("requestedCount", String(count));
    const result = await POST(requestWith(form));
    expect(result.status).toBe(400);
    expect(runSourcingRequestMock).not.toHaveBeenCalled();
  });

  it("rejects neither input, both inputs, duplicate fields, and overlong text", async () => {
    const forms = [new FormData(), new FormData(), new FormData(), new FormData()];
    forms[0]!.set("requestedCount", "1");
    forms[1]!.set("requestedCount", "1");
    forms[1]!.set("query", "杯子");
    forms[1]!.set("file", workbookFile([[...PROCUREMENT_HEADERS], ["", "接头", "", "", 1, "个", "", ""]]));
    forms[2]!.set("requestedCount", "1");
    forms[2]!.append("requestedCount", "2");
    forms[2]!.set("query", "杯子");
    forms[3]!.set("requestedCount", "1");
    forms[3]!.set("query", "x".repeat(501));
    for (const form of forms) {
      const result = await POST(requestWith(form));
      expect(result.status).toBe(400);
    }
  });

  it("rejects a cross-origin browser request", async () => {
    const form = new FormData();
    form.set("query", "杯子");
    form.set("requestedCount", "1");
    const result = await POST(requestWith(form, { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" }));
    expect(result.status).toBe(403);
  });

  it("rejects a declared oversized multipart body before parsing it", async () => {
    const form = new FormData();
    form.set("query", "杯子");
    form.set("requestedCount", "1");
    const result = await POST(requestWith(form, { "Content-Length": String(12 * 1024 * 1024) }));
    expect(result.status).toBe(413);
  });

  it("rejects a workbook with the wrong headers", async () => {
    const form = new FormData();
    form.set("file", workbookFile([["名称", "数量"], ["杯子", 1]]));
    form.set("requestedCount", "1");
    const result = await POST(requestWith(form));
    expect(result.status).toBe(400);
    expect(runSourcingRequestMock).not.toHaveBeenCalled();
  });

  it("maps provider failures to HTTP 503", async () => {
    runSourcingRequestMock.mockRejectedValue(new Error("provider offline"));
    const form = new FormData();
    form.set("query", "杯子");
    form.set("requestedCount", "1");
    const result = await POST(requestWith(form));
    expect(result.status).toBe(503);
  });
});
