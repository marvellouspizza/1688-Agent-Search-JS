---
name: 1688-find-product-links
description: Search and rank only canonical 1688 product-detail links for an identified procurement item, with exact-count and provenance constraints.
version: 2.0.0
author: 1688 Agent Search
license: MIT
metadata:
  project: 1688-agent-search-js
  stage: product-link-search
---

# 1688 商品链接搜索 Skill

## 目标

根据已经识别的商品名称和规格，搜索指定数量的 1688 商品详情链接。只获取商品链接，不获取商家联系方式、店铺主页、联系人、电话、微信、价格或地区。

## 强制流程

1. 必须调用程序提供的 `web_search` 工具；不能仅靠模型知识回答。
2. 每次查询都应限定 `detail.1688.com`，优先组合商品名、别名、核心规格、材质和用途。
3. 如果有效商品链接不足，必须使用不同查询继续搜索，直至达到请求数量或程序规定的搜索上限。
4. 只能使用搜索工具实际返回的候选 ID；不得创建、补全、改写或猜测 URL。
5. 请求 20 个时必须选择 20 个不同商品链接；任何数量不足都应明确失败，不能用店铺链接或其他平台链接凑数。

## URL 约束

唯一允许的链接形态：

```text
https://detail.1688.com/offer/<纯数字商品ID>.html
```

以下全部不合格：

- `shop*.1688.com`、`winport.1688.com` 等店铺或公司页
- `s.1688.com` 搜索结果页
- 淘宝、天猫、拼多多或其他平台链接
- 非数字 offer ID、短链、跳转链接、带追踪参数的未规范化链接

## 排序规则

优先顺序：

1. 商品名称和类别一致。
2. 核心尺寸、材质、结构、功能或适配型号一致。
3. 标题或摘要明确覆盖更多采购条件。
4. 无法从搜索摘要确认的规格必须写入 `missingOrUnclear`，不能声称已核实。

程序负责最终 URL 规范化、去重、候选来源校验和精确数量校验。模型只选择候选 ID并说明匹配理由。
