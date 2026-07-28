# Design QA — 首页宽版紧凑聊天框

source visual truth path:

- `/var/folders/_y/rd9459rn31v2gf7twqltg8jm0000gn/T/codex-clipboard-73745132-4503-4d2f-8c25-e43b9de46614.png` — 默认宽度参考，2034 × 1082 px
- `/var/folders/_y/rd9459rn31v2gf7twqltg8jm0000gn/T/codex-clipboard-599ee5fb-f42c-4e7c-8636-46ceceb96085.png` — 紧凑高度与工具栏参考，1478 × 181 px

implementation screenshot path:

- `/Users/momo/Documents/Prejects/1688-Agent-Search-JS/home-composer-wide-qa.jpg` — 完整首页
- `/Users/momo/Documents/Prejects/1688-Agent-Search-JS/home-composer-wide-focused.jpg` — 宽版聊天框聚焦对比

viewport: 2560 × 1440 CSS px，device scale factor 1。

source and implementation dimensions:

- width reference composer: 约 1680 px
- implementation composer CSS width: 1680 px
- implementation full view: 2560 × 1440 px
- implementation focused crop: 1725 × 150 px
- 桌面端最大宽度设为 1680px；窗口不足时使用 `calc(100% - 64px)`，窄屏继续使用原响应式边距。

state: 首页普通聊天空输入态，发送按钮禁用。

## Full-view comparison evidence

- 默认聊天框宽度与最新参考图一致，视觉上横向覆盖主工作区。
- 标题仍居中，聊天框扩宽后没有改变标题、侧栏或背景层级。
- 高度继续采用上一轮确认的紧凑形态，没有恢复成宽度参考图中的高框。

## Focused-region comparison evidence

- 字体与排版：输入提示、状态提示的字体、字重和行高保持不变，扩宽后没有拉伸或换行。
- 间距与布局：1680px 桌面宽度匹配参考；内部仍为顶部输入、底部附件/状态/发送按钮结构。
- 颜色与视觉 token：浅白表面、淡蓝边线、灰蓝提示文字和深蓝渐变按钮保持一致。
- 图像与图标：没有新增图片资产；继续使用项目已有 Phosphor 附件与发送图标。
- 文案：普通聊天状态提示保持“普通聊天不会调用商品搜索”。

## Comparison history

1. 上一轮紧凑框最大宽度为 840px；新参考图明确指出默认桌面宽度应约为 1680px，判定为 P2 尺寸偏差。
2. 修复：将 `.hero` 桌面最大宽度由 840px 调整为 1680px，同时保留 64px 安全边距和移动端覆盖规则。
3. 修复后浏览器截图中聊天框为 1680px，和参考宽度一致；未发现新的 P0、P1 或 P2 问题。

## Findings

- 无可执行的 P0、P1 或 P2 问题。
- P3：宽度参考图和紧凑高度参考图来自不同裁切与缩放状态，最终实现按用户连续指令组合两者，而不是完整复刻任一单张截图。

## Interaction checks

- textarea、附件按钮和发送按钮均保持可访问名称。
- 扩宽后底部工具栏没有遮挡、换行或横向溢出。
- `npm run typecheck`: passed
- `npm run build`: passed
- `git diff --check`: passed

## Implementation checklist

- [x] 默认桌面宽度 1680px
- [x] 常规屏幕保留左右 32px 安全边距
- [x] 移动端保持原响应式宽度
- [x] 保留紧凑高度与底部工具栏
- [x] 不改变搜索、附件和发送逻辑

final result: passed
