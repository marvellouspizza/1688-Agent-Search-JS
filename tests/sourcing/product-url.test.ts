import { describe, expect, it } from "vitest";

import {
  candidateIdFromUrl,
  candidatesFromSearchResult,
  normalize1688ProductUrl,
} from "../../src/sourcing/product-url";

describe("1688 product URL validation", () => {
  it("canonicalizes only numeric detail offer URLs", () => {
    expect(normalize1688ProductUrl("http://detail.1688.com/offer/12345.html?spm=x#top"))
      .toBe("https://detail.1688.com/offer/12345.html");
    expect(candidateIdFromUrl("//detail.1688.com/offer/12345.html")).toBe("candidate_12345");
    expect(normalize1688ProductUrl("https://shop123.1688.com/")).toBeNull();
    expect(normalize1688ProductUrl("https://s.1688.com/selloffer/offer_search.htm?q=x")).toBeNull();
    expect(normalize1688ProductUrl("https://detail.1688.com/offer/not-a-number.html")).toBeNull();
  });

  it("keeps provenance only for accepted search results", () => {
    const candidates = candidatesFromSearchResult({
      results: [
        { title: "商品 A", url: "https://detail.1688.com/offer/77.html?x=1", snippet: "摘要" },
        { title: "店铺", url: "https://shop.1688.com/" },
      ],
    }, "保温杯 site:detail.1688.com");
    expect(candidates).toEqual([expect.objectContaining({
      id: "candidate_77",
      url: "https://detail.1688.com/offer/77.html",
      sourceQuery: "保温杯 site:detail.1688.com",
      sourceIndex: 0,
    })]);
  });
});
