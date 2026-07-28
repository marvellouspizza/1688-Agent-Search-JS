---
name: 1688-identify-product-keywords
description: Identify a Chinese procurement item and produce precise 1688 product-search requirements without collecting seller information.
version: 2.0.0
author: 1688 Agent Search
license: MIT
metadata:
  project: 1688-agent-search-js
  stage: identification
---

# 1688 商品识别与关键词 Skill

## 目标

把文本需求或采购表中的单个商品行，识别为可用于 1688 商品搜索的明确条件。此 Skill 只负责商品识别，不查找商家联系方式，不生成链接。

## 必须读取的采购字段

- 名称：核心商品名，不能为空。
- 规格型号：尺寸、材质、结构、功能、适配型号等硬条件。
- 品牌：有值时作为匹配条件；为空时不得猜测。
- 数量与单位：用于判断批发、定制、包装或起订语义。
- 备注/附件：只提取文字约束；`DISPIMG` 等图片公式不作为文字条件。
- 发票种类、收货地址：可作为采购背景，但不得据此推断商品属性。

## 识别规则

1. 先判断采购名称在 1688 上最常用的商品叫法。
2. 从规格中拆出必须满足的尺寸、材质、工艺、功能和适配对象。
3. 列出容易混淆但应排除的近似品、错误尺寸和错误结构。
4. 保留原始需求中的不确定性，不补造缺失的品牌、材质或型号。
5. 为后续搜索准备商品别名、规格组合和用途词，但不要搜索。

## 结构化输出

程序会强制 JSON Schema。语义必须对应：

```json
{
  "productName": "1688 常用商品名",
  "interpretation": "对采购项的简洁解释",
  "mustHave": ["必须满足的规格或属性"],
  "avoid": ["需要排除的错误商品类型"]
}
```

不得添加商家、店铺、电话、微信、联系人、价格或链接字段。
