# 《腿抖日记》Core & Iron Legs —— 产品与技术设计方案 v1.0

> 交付目标：**单文件 `www/index.html`**（纯 HTML + CSS + JS，零依赖，移动端优先，localStorage 持久化），可直接用手机浏览器打开；同时通过 **Capacitor + GitHub Actions** 自动打包为 Android APK。
> 本文档是给实现方（Gemini）的完整规格说明，实现时请**严格按本文的数值、命名与结构执行**，有歧义处以「验收清单」为准。

---

## 0. 一句话定位

一个会“嘴毒”的健身电池：深蹲给你**充动能**，平板支撑给你**充定力**，充满电就放烟花；偷懒它会阴阳你，坚持它会给你封号。

- App 名：**腿抖日记**（副标题 / 英文名：`Core & Iron Legs`）
- 包名（APK）：`com.legshake.diary`
- 语言：简体中文
- 目标设备：宽 375–430px 的手机竖屏；桌面浏览器打开时内容居中，最大宽度 480px，两侧填充背景色。

---

## 1. 工程结构（为 APK 打包预留）

```
healthLife/
├─ www/
│  └─ index.html                 # ★ 唯一的业务文件（全部 HTML/CSS/JS）
├─ resources/
│  └─ icon.png                   # 1024x1024 App 图标（可选，由实现方用 SVG 导出或留占位）
├─ package.json                  # 仅包含 Capacitor 依赖，用于打包
├─ capacitor.config.json
├─ .github/
│  └─ workflows/
│     └─ build-apk.yml           # 推送即自动构建 APK
├─ .gitignore                    # node_modules/ android/ 等
├─ README.md                     # 使用与打包说明
└─ DESIGN.md                     # 本文档
```

> `android/` 目录**不提交**，在 CI 中由 `npx cap add android` 现场生成，保持仓库干净。

---

## 2. 信息架构

```mermaid
flowchart TD
    A["App 外壳"] --> T1["Tab1 今日打卡"]
    A --> T2["Tab2 数据日历"]
    A --> T3["Tab3 称号 / 设置"]
    T1 --> B1["能量电池 + 双环"]
    T1 --> B2["嘴毒文案卡"]
    T1 --> B3["深蹲计数面板"]
    T1 --> B4["平板支撑入口卡"]
    B3 --> R["节奏引导器 (覆盖在大按钮上)"]
    B4 --> F["专注模式全屏层"]
    T1 --> G["目标编辑底部弹层"]
    T2 --> H["30 天热力图"]
    T2 --> S["统计卡 + 近 7 天柱状图"]
    H --> D["某日详情底部弹层 (心情标签)"]
    T3 --> L["等级卡 + 称号墙"]
    T3 --> ST["设置列表 / 数据导入导出"]
    A --> O["全局层: Toast / 升级弹窗 / 撒花 Canvas"]
```

**层级（z-index）约定**：页面 1 → 底部导航 50 → 底部弹层遮罩 80 / 弹层 90 → 专注模式 100 → 升级弹窗 110 → 撒花 Canvas 120（`pointer-events:none`）→ Toast 130。

---

## 3. 视觉设计系统

### 3.1 色彩 Token（写入 `:root` CSS 变量）

| 变量 | 值 | 用途 |
|---|---|---|
| `--bg` | `#0F1115` | 页面底色（深炭黑） |
| `--bg-2` | `#161A21` | 卡片底色 |
| `--bg-3` | `#1E232C` | 次级块 / 输入框 |
| `--line` | `rgba(255,255,255,.08)` | 描边、分割线 |
| `--text` | `#F2F5F7` | 主文字 |
| `--text-2` | `#9AA3AE` | 次要文字 |
| `--text-3` | `#5C6570` | 弱提示 |
| `--squat` | `#CCFF00` | 荧光绿 = 深蹲 / 动能 |
| `--squat-dim` | `rgba(204,255,0,.15)` | 绿色底晕 |
| `--plank` | `#00E5FF` | 冰蓝 = 平板 / 定力 |
| `--plank-dim` | `rgba(0,229,255,.15)` | 蓝色底晕 |
| `--hot` | `#FF6B1A` | 电光橙：警告、断签、连胜火焰 |
| `--danger` | `#FF3B5C` | 删除 / 重置 |
| `--glass` | `rgba(22,26,33,.72)` | 毛玻璃底 |

- 渐变：`--grad-energy: linear-gradient(135deg, #CCFF00 0%, #00E5FF 100%)`（满电、按钮高亮、等级进度条）。
- 发光：`--glow-squat: 0 0 24px rgba(204,255,0,.45)`；`--glow-plank: 0 0 24px rgba(0,229,255,.45)`。
- 荧光绿按钮上的文字用 `#0F1115`（深色字），保证对比度。

### 3.2 字体

- 字体栈：`-apple-system, BlinkMacSystemFont, "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Microsoft YaHei", sans-serif`。
- 所有数字：`font-variant-numeric: tabular-nums; font-feature-settings: "tnum";`，防止计数跳动时宽度抖动。
- 字号阶梯：超大计数 `64px/800`，计时器 `72px/800`，标题 `22px/700`，正文 `15px/500`，辅助 `12px/500`。
- 大数字可加 `letter-spacing: -0.02em`。

### 3.3 尺寸 & 圆角 & 间距

- 间距基数 4px：常用 8 / 12 / 16 / 20 / 24。
- 页面左右内边距 `16px`；卡片内边距 `16px`；卡片间距 `12px`。
- 圆角：卡片 `20px`，按钮 `16px`，胶囊 `999px`，大圆按钮 `50%`。
- **最小热区 48×48px**；主操作按钮 ≥ 56px 高。

### 3.4 动效规范

| 名称 | 时长 | 曲线 |
|---|---|---|
| 按钮按压 | 120ms | `cubic-bezier(.2,.8,.2,1)`，`scale(.94)` |
| 数字 +1 弹跳 | 260ms | `cubic-bezier(.34,1.56,.64,1)`（回弹） |
| Tab 切换 | 280ms | 透明度 + `translateX(±12px)` |
| 底部弹层 | 320ms | `cubic-bezier(.32,.72,0,1)` 从下滑入 |
| 电池液面 | 800ms | `ease-out` 改变高度；波浪循环 3s/4.5s 两层 |
| 专注背景 | 20s | `ease-in-out infinite alternate` 渐变位移 |

- 只对 `transform` / `opacity` 做动画，避免触发布局。
- 尊重 `@media (prefers-reduced-motion: reduce)`：关闭波浪、背景渐变与撒花，仅保留淡入淡出。

---

## 4. 全局移动端体验规范（必须实现）

```html
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#0F1115">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="mobile-web-app-capable" content="yes">
```

CSS 必需项：
```css
html,body{height:100%;background:var(--bg);overscroll-behavior:none;}
*{-webkit-tap-highlight-color:transparent;box-sizing:border-box;}
body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:manipulation;}
input,textarea{-webkit-user-select:text;user-select:text;}
.app{min-height:100dvh;padding-top:env(safe-area-inset-top);padding-bottom:calc(84px + env(safe-area-inset-bottom));}
```

JS 必需项：
- 阻止 iOS 双指缩放：监听 `gesturestart` 并 `preventDefault()`。
- 阻止双击放大：`touchend` 间隔 < 300ms 时 `preventDefault()`（仅针对非输入元素）。
- 大按钮上 `contextmenu` 事件 `preventDefault()`，防止长按弹出菜单。
- 一律使用 **Pointer Events**（`pointerdown/pointerup/pointercancel/pointerleave`），同时兼容鼠标调试。

---

## 5. 页面详细设计

### 5.1 顶部栏（所有 Tab 共用，高 56px）

```
┌─────────────────────────────────────┐
│ 腿抖日记          🔥 5 天   [🎯 目标] │
│ 12月22日 周二 · Lv.3 铁腿初级生        │
└─────────────────────────────────────┘
```
- 左：App 名（20px/800，文字使用 `--grad-energy` 渐变 + `background-clip:text`），下方一行日期 + 当前等级称号（12px，`--text-2`）。
- 右：连胜胶囊（火焰 SVG + 天数，橙色；连胜 0 时灰色显示“0 天”）；**目标按钮**（靶心 SVG，48px 热区）→ 打开目标编辑弹层。

### 5.2 Tab1【今日打卡】（从上到下）

```
┌──────────── 能量电池卡 ─────────────┐
│   ◯动能环        ▮▮▮▮▮▯ 76%      ◯定力环 │
│   42/60          ⚡电池          90/120s │
└─────────────────────────────────────┘
┌──────────── 嘴毒文案卡 ─────────────┐
│ 💬 “腿在抖，但脂肪在哭！”      [↻]    │
└─────────────────────────────────────┘
┌──────────── 深蹲面板 ───────────────┐
│ 深蹲 · 动能         [节奏引导 ○—]     │
│              ╭──────╮                │
│              │  42  │  ← 180px 大圆钮 │
│              │ 点我+1│                │
│              ╰──────╯                │
│   [+5]   [+10]   [+15]   [↶撤销]     │
└─────────────────────────────────────┘
┌──────────── 平板入口卡 ─────────────┐
│ 平板支撑 · 定力   今日 90s / 120s     │
│ 单次最佳 75s       [ ▶ 开始支撑 ]     │
└─────────────────────────────────────┘
```

#### A. 能量蓄电池（核心视觉）

**结构**：卡片内水平三栏，左右是两个 72px 小进度环，中间是竖立的大电池（宽 96px × 高 150px）。

- **电池外形**：内联 SVG，圆角矩形机身（rx=18，描边 3px `--line` 加亮），顶部小电极帽。
- **液面**：机身内用 `clipPath` 裁切，内部放一个 `<g>` 根据电量 `translateY`；液体用两层 SVG 波浪 path（宽度 2 倍机身，CSS `@keyframes` 水平循环 `translateX(-50%)`，周期 3s 与 4.5s，透明度 1 与 0.5），填充 `--grad-energy`（纵向：底绿顶蓝）。
- **电量公式**：
  `charge = (min(squats/squatGoal,1) + min(plankSec/plankGoal,1)) / 2`，取整显示百分比（字号 28px/800，位于电池中央，`mix-blend-mode: difference` 或在液面上下自动切色）。
- **状态表现**：
  | 电量 | 表现 |
  |---|---|
  | 0% | 电池空，中央显示灰色“没电了”与断电图标，机身边框慢闪 2s |
  | 1–99% | 波浪液面；数值变化时液面过渡 800ms |
  | 100% | 液面满，中央出现闪电 SVG，机身外圈 `--grad-energy` 呼吸发光（2s 循环），触发**满电庆祝**（见 §8.4） |
- **左环（动能）**：SVG 圆环，stroke `--squat`，`stroke-dasharray` 表示 `squats/goal`；中间显示 `42/60`，下方小字“动能”。超过目标后环满并在外侧加一圈细虚线环旋转，表示“超载”。
- **右环（定力）**：同上，`--plank` 色，显示 `90/120s`。
- 点击电池：随机触发一句当前状态文案（彩蛋）+ 轻震 10ms。

#### B. 嘴毒文案卡

- 左侧对话气泡图标，文案 16px/600，最多两行；右侧 ↻ 按钮手动换一句。
- 文案切换动画：旧文案上移淡出 → 新文案自下淡入（200ms + 200ms）。
- 文案来源与触发规则见 §7。

#### C. 深蹲计数面板

- **大按钮**：直径 180px（≤ 360px 屏幕时 160px），背景 `--squat` 径向渐变（中心更亮），深色文字；中央显示**今日深蹲总数**（64px/800），下方小字“点我 +1 · 长按连加”。外层 2 圈装饰光环（`--squat-dim`），点击时从按钮中心扩散一圈涟漪（scale 1→1.6，opacity .6→0，500ms）。
- **点击 +1**：数字弹跳动画、`vibrate(12)`、播放 `tick` 音（§8.1）。
- **长按连加**：
  1. `pointerdown` 后 400ms 未抬起 → 进入连加模式，先 +1；
  2. 初始间隔 220ms，每次触发后间隔 ×0.88，下限 70ms；
  3. 连加时每 +1 播放更短的 tick（音高随连加次数轻微上升，每 10 次回落），震动 8ms；
  4. `pointerup / pointercancel / pointerleave` 立即停止；若触发了连加，则不再额外计这一次的“单击 +1”。
  5. 连加期间按钮外圈显示旋转的绿色弧线表示“高速充电中”。
- **预设按钮**：`+5 / +10 / +15` 三个胶囊（高 48px，`--bg-3` 底，绿色文字/描边），点击直接累加并飘出 “+10” 浮动数字（向上 40px 淡出）。
- **撤销按钮 ↶**：撤销最近一次增量操作（维护本次会话内操作栈，最多 50 步；栈空时按钮置灰）。撤销不允许使数值 < 0。
- 每次计数变化后：防抖 300ms 写入 localStorage；检查目标达成、等级变化、电池满电。
- **达成深蹲目标**的那一刻（从未达标 → 达标）：Toast “动能已充满 ⚡”，播放 `success` 音，`vibrate([30,40,30])`。

#### D. 节奏引导器（Rhythm Guide）

- 入口：深蹲面板标题右侧开关「节奏引导」。
- 开启后：大按钮外层出现**呼吸灯圈**（独立的圆形元素，直径 = 按钮 + 40px），并在按钮下方显示阶段提示文字与小进度条。
- **状态机**（参数可在设置中调整，默认值如下）：

| 阶段 | 时长 | 呼吸圈 | 文案 | 提示音 |
|---|---|---|---|---|
| `DOWN` 下蹲 | 2.0s | scale 1.0 → 0.78，变暗 | “慢慢蹲下…” | 下行音 660→440Hz |
| `HOLD` 底部停 | 1.0s | 保持 0.78，边缘闪烁 | “停住！” | 短促 520Hz |
| `UP` 起身 | 2.0s | scale 0.78 → 1.0，变亮发光 | “发力起身！” | 上行音 440→880Hz |
| 完成 1 次 | — | 圈外扩涟漪 | — | `tick` 并**自动 +1** |

- 使用 `requestAnimationFrame` + `performance.now()` 驱动，根据经过时间计算阶段和进度（不要用多个 setTimeout 串联，避免漂移）。
- 设置项「引导时自动计数」默认开启；关闭则只引导不计数，用户自己点按钮。
- 引导运行中按钮中央显示本轮次数；再次点开关或切换 Tab → 停止引导。
- 开始前有 3-2-1 倒计时（每秒 `beep`，大字缩放出现）。

#### E. 平板支撑入口卡

- 显示今日累计秒数 / 目标、单次最佳纪录、今日次数。
- 主按钮「▶ 开始支撑」：高 56px，满宽，`--plank` 描边 + 冰蓝渐变底晕，点击进入专注模式。

### 5.3 平板支撑专注模式（全屏覆盖层）

```
┌─────────────────────────────────────┐
│                              [✕]    │
│          ～～～ 波浪圆环 ～～～        │
│         ╭─────────────────╮          │
│         │     01:27.4     │          │
│         │  目标 120s · 73% │          │
│         ╰─────────────────╯          │
│        💬 咬住！别塌腰！               │
│                                     │
│     [ ❚❚ 暂停 ]     [ ■ 结束 ]        │
└─────────────────────────────────────┘
```

- **进入流程**：全屏层淡入（300ms）→ 3-2-1 倒计时（大字 + `beep`，最后一下更高音）→ 开始计时，播放 `start` 音，`vibrate(50)`。
- **背景**：`background: linear-gradient(160deg, #0F1115, #0A2A33, #0F1115, #1A1030); background-size: 400% 400%;` 动画 20s 缓慢位移；整体亮度低，隐藏底部导航与顶部栏。
- **呼吸圆环**（直径 260px）：
  - 外圈：SVG 圆环进度 = `elapsed / plankGoal`，冰蓝色；达到目标后变为 `--grad-energy` 并持续发光，进度从 0 重新以细线绕第二圈（表示“超额”）。
  - 内部：两层 SVG 波浪液面（冰蓝半透明），液面高度随目标进度上升；整体圆环做 4s 呼吸缩放（scale 1 ↔ 1.03），提示均匀呼吸。
  - 圆环下方小字循环提示“吸气…呼气…”（与 4s 呼吸同步）。
- **计时器**：`mm:ss.d`（72px/800，tabular-nums），下方 “目标 120s · 73%”。
- **计时实现（关键）**：基于时间戳，不靠 interval 累加：
  ```
  elapsedMs = accumulatedMs + (running ? now - startedAt : 0)
  ```
  用 rAF 刷新显示；`visibilitychange` 切回前台时自动校正。暂停时把 `now - startedAt` 累加进 `accumulatedMs`。
- **每 15 秒提醒**（间隔可在设置改为 10/15/20/30s）：
  - `vibrate(60)` + 温和 `chime` 音（两音和弦，音量 0.15）；
  - 计时器上方弹出鼓励气泡（缩放弹入，停留 2.5s 后淡出），文案从 `plankCheer` 池随机抽取，且不与上一句重复；
  - **里程碑**额外处理：30s、60s、目标达成、每超过目标 30s —— 用专属文案 + 更明显的 `vibrate([40,60,40])`；达成目标时圆环爆发一次光圈 + 小规模撒花（40 粒子）。
- **暂停**：计时冻结，背景动画暂停（`animation-play-state: paused`），按钮变为「▶ 继续」，显示“已暂停 · 腰还好吗？”。
- **结束**：
  - 时长 < 5s：弹确认“才 3 秒，确定不算数吗？” → [不算了] [继续撑]；
  - 否则：把秒数（向下取整）累加到今日 `plankSec`，`plankSessions +1`，更新 `bestPlank`；退出全屏，显示结果卡（本次时长、是否破纪录“🏆 新纪录！”、今日累计），并刷新电池。
- **右上角 ✕**：等同“结束”，带同样逻辑。
- **防息屏**：进入时尝试 `navigator.wakeLock.request('screen')`，失败静默忽略；退出时释放；`visibilitychange` 回前台时重新申请。
- **意外关闭保护**：计时中每 5s 把 `{startedAt, accumulatedMs, running}` 写入 `localStorage` 的 `session` 字段；下次打开 App 若发现未结束的会话（且距今 < 30 分钟），弹窗询问“检测到未结束的平板支撑（01:12），是否计入？”。

### 5.4 Tab2【数据日历】

```
┌──────────── 统计卡（2×2 网格）─────────┐
│ 🔥 当前连胜 5 天   │ 🏆 最长连胜 12 天  │
│ 🦵 累计深蹲 3,420  │ ⏱ 累计平板 2h13m   │
└─────────────────────────────────────┘
┌──────────── 近 30 天热力图 ──────────┐
│ 一 二 三 四 五 六 日                   │
│ ▢ ▢ ▣ ■ ▣ ▢ ■                        │
│ ...（按星期对齐，共 5 行左右）           │
│ 少 ▢▣▣■■ 多   · 满电日 ⚡              │
└─────────────────────────────────────┘
┌──────────── 近 7 天柱状图 ───────────┐
│ 双柱：绿=深蹲次数 / 蓝=平板秒数（各自归一化）│
└─────────────────────────────────────┘
```

#### 热力图规格

- 范围：**含今天在内的最近 30 天**；按周一开头的 7 列网格对齐（第一行前面空出不在范围内的格子，显示为透明）。格子为正方形，`aspect-ratio:1`，圆角 6px，间距 6px。
- **强度分值**：`score = min(sq/sqGoal,1)*0.5 + min(pl/plGoal,1)*0.5`（使用该日存储的当日目标，见 §9）。
- **等级与配色**（绿→蓝能量渐变）：

| 等级 | 条件 | 颜色 |
|---|---|---|
| L0 | 无任何记录 | `#1A1F27` |
| L1 | 0 < score < 0.35 | `rgba(204,255,0,.25)` |
| L2 | 0.35 ≤ score < 0.7 | `rgba(204,255,0,.55)` |
| L3 | 0.7 ≤ score < 1 | `#B8F000` |
| L4 | score = 1（满电日） | `--grad-energy` + 右上角 6px 小闪电点 + 微发光 |

- 今天的格子加 2px 白色描边；未来日期不显示。
- 格子进场动画：按顺序 `opacity 0→1 + scale .6→1`，每格延迟 15ms。
- **点击格子** → 打开「某日详情」底部弹层：
  - 标题：`12月20日 周日` + 等级徽章（L0–L4 的文字：“躺平 / 热身 / 来劲 / 猛干 / 满电”）；
  - 数据：深蹲 X 个（/目标）、平板 X 分 X 秒（/目标）、平板次数、当日最长一次；
  - **心情/吐槽标签**：单选胶囊组（可再点取消），预置：
    `🔥燃爆了` `😵腿废了` `🥲勉强完成` `😤报复性训练` `🛌被床封印` `🍗吃多了来赎罪` `🧘佛系打卡` `💀明天下不了楼`；
    下方可选 1 行自定义短备注输入框（最多 20 字）。修改即保存。
  - 系统自动生成一条该日“毒舌点评”（灰色小字），按该日强度从 `dayReview` 文案池选取（以日期为随机种子，保证同一天每次看都一样）。
  - 允许**补录/修改**历史 7 天内的数据（“编辑数据”按钮 → 两个步进输入框），避免忘记打卡导致断签；超过 7 天只读。

#### 近 7 天柱状图

- 纯 SVG 绘制，7 组双柱，柱顶圆角，绿柱 = 深蹲 / 当日目标，蓝柱 = 平板 / 当日目标（各自上限 150% 截断），x 轴显示“一 二 三…”，今天高亮。
- 进场动画柱子从 0 长高（`transform: scaleY` + `transform-origin: bottom`）。

### 5.5 Tab3【称号 / 设置】

#### 等级卡（顶部）

```
┌─────────────────────────────────────┐
│  [大徽章 SVG]  Lv.3 铁腿初级生          │
│               “膝盖开始认识你了”        │
│  ▓▓▓▓▓▓▓▓░░░░  1,820 / 3,000 XP       │
│  距 Lv.4 核心防爆盾 还差 ≈ 1,180 个深蹲  │
└─────────────────────────────────────┘
```
- 徽章：每级一个内联 SVG 图标（沙发 / 办公椅 / 腿 / 盾牌 / 千斤顶 …），外圈六边形描边使用 `--grad-energy`。
- 进度条：渐变填充 + 高光扫过动画（3s 循环）。
- “还差”同时给出换算：`≈ N 个深蹲 或 M 分钟平板`。

#### 称号墙

- 网格展示所有等级（2 列），已解锁的彩色 + 解锁日期，未解锁的灰色剪影 + “???” + 所需 XP。
- 另有**成就徽章**（小图标 4 列，见 §6.2），点击显示获取条件。

#### 设置列表（iOS 风格分组列表，每行高 56px）

| 分组 | 项目 | 类型 | 默认 |
|---|---|---|---|
| 目标 | 每日深蹲目标 | 步进器（±5，范围 10–500） | 60 |
| 目标 | 每日平板目标 | 步进器（±10s，范围 20–900s） | 120 |
| 反馈 | 音效 | 开关 | 开 |
| 反馈 | 震动 | 开关 | 开 |
| 反馈 | 音量 | 滑块 0–100 | 70 |
| 深蹲 | 节奏：下蹲 / 停顿 / 起身 秒数 | 三个小步进器（0.5s 步长，范围 0.5–5） | 2 / 1 / 2 |
| 深蹲 | 引导时自动计数 | 开关 | 开 |
| 平板 | 提醒间隔 | 分段选择 10/15/20/30s | 15 |
| 个性 | 毒舌强度 | 分段：温柔 / 正常 / 毒舌 | 正常 |
| 个性 | 昵称 | 文本输入（≤ 8 字，用于文案 `{name}` 占位） | 空 |
| 数据 | 导出数据 | 生成 JSON 并下载（浏览器）/ 复制到剪贴板（兜底） | — |
| 数据 | 导入数据 | 选择 JSON 文件 / 粘贴文本，校验后覆盖，需二次确认 | — |
| 数据 | 重置所有数据 | 红色，需输入“我要躺平”确认 | — |
| 关于 | 版本号、一句 slogan | 只读 | — |

### 5.6 目标编辑底部弹层（顶部 🎯 按钮）

- 两个大步进器：深蹲（±5，长按连续调整）、平板（±10s，显示为 `2分00秒`）。
- 快捷预设胶囊：`轻松 30/60s` `标准 60/120s` `硬核 100/180s` `地狱 200/300s`。
- 说明文字：“修改从今天开始生效，历史记录按当时目标计算。”
- [保存] 按钮：写入 `settings.goals` 并同步到今天的记录 `goal` 字段，刷新电池。

### 5.7 底部毛玻璃导航栏

- 固定底部，高 `64px + env(safe-area-inset-bottom)`，左右各 12px 外边距、底部 12px 悬浮，圆角 24px。
- `background: var(--glass); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: 同; border:1px solid var(--line);`
- 三个 Tab：⚡ 今日打卡 / ▦ 数据日历 / 🏅 称号（全部为内联 SVG 线性图标，24px，描边 2px）。
- 选中态：图标与文字变 `--squat`，图标背后出现一个滑动的胶囊高亮块（`transform: translateX` 过渡 280ms），并 `vibrate(8)`。
- 今日未打卡时，“今日打卡” Tab 右上角显示橙色小红点。

---

## 6. 等级、成就与连胜

### 6.1 经验值与等级

- **XP 公式**：`XP = 累计深蹲次数 × 1 + 累计平板秒数 × 0.5`（平板 2 秒 ≈ 1 个深蹲）。
- 等级表（Lv.1–5 为需求指定，Lv.6–8 为隐藏等级，解锁前在称号墙显示 ???）：

| 等级 | 称号 | 所需累计 XP | 称号副标语 |
|---|---|---|---|
| Lv.1 | 沙发土豆 | 0 | 沙发已经有你的形状了 |
| Lv.2 | 办公椅逃犯 | 300 | 你成功越狱了半个屁股 |
| Lv.3 | 铁腿初级生 | 1,200 | 膝盖开始认识你了 |
| Lv.4 | 核心防爆盾 | 3,000 | 肚子一拳下去手会疼 |
| Lv.5 | 人形千斤顶 | 6,000 | 能顶车，也能顶住诱惑 |
| Lv.6 | 楼梯粉碎机 | 12,000 | 电梯：你礼貌吗？ |
| Lv.7 | 地心引力叛徒 | 25,000 | 牛顿看了都沉默 |
| Lv.8 | 钢铁下盘·传说 | 50,000 | 你本身就是健身房 |

- **升级触发**：每次数据写入后比较新旧等级，升级时：全屏升级弹窗（徽章从 0 放大旋转入场 + 光芒射线旋转背景 + 大撒花 + `levelup` 音 + `vibrate([50,50,50,50,120])`），显示“Lv.2 → Lv.3 铁腿初级生”与副标语，按钮「收下封号」。记录 `unlockedAt`。
- 撤销导致降级时：静默降级，不弹窗，不清除已解锁日期。

### 6.2 成就徽章（加分项，轻量实现）

| ID | 名称 | 条件 |
|---|---|---|
| `first_blood` | 第一滴汗 | 首次任意打卡 |
| `full_charge` | 首次满电 | 首次单日两项都达标 |
| `streak_3` | 三天不躺 | 连胜 3 天 |
| `streak_7` | 一周铁人 | 连胜 7 天 |
| `streak_30` | 月度狠人 | 连胜 30 天 |
| `squat_100_day` | 百蹲日 | 单日深蹲 ≥ 100 |
| `plank_5min` | 五分钟石像 | 单次平板 ≥ 300s |
| `night_owl` | 夜猫健身 | 23:00 后完成打卡 |
| `early_bird` | 闻鸡起蹲 | 7:00 前完成打卡 |
| `comeback` | 浪子回头 | 断签 ≥ 3 天后重新打卡 |

解锁时 Toast：“🏅 解锁成就：三天不躺”。

### 6.3 打卡与连胜规则

- **有效打卡日**：当日 `squats ≥ 10` 或 `plankSec ≥ 30`（阈值定义成常量 `VALID_MIN_SQUAT=10, VALID_MIN_PLANK=30`）。
- **满电日**：两项都达到当日目标。
- **当前连胜**：从今天往前数连续的有效打卡日；**如果今天还未有效打卡，则从昨天开始数**（今天不算断，直到今天结束）。
- **最长连胜**：遍历全部记录计算，缓存到 `stats.longestStreak`。
- **断签天数**：最近一次有效打卡日距今天的天数 - 1（用于“偷懒检测”文案）。

---

## 7. 嘴毒文案系统（情绪价值核心）

### 7.1 触发场景与优先级

App 根据当前上下文计算一个**场景 key**，从对应文案池随机抽取（不与最近 3 句重复）。打开 App / 切回今日 Tab / 完成一次操作 / 点 ↻ 时刷新。优先级从高到低：

| 优先级 | 场景 key | 条件 |
|---|---|---|
| 1 | `fullCharge` | 今天刚满电（当次会话内触发） |
| 2 | `justDone` | 刚完成一次打卡操作（深蹲 +N 或平板结束） |
| 3 | `comeback` | 今天首次打卡，且之前断签 ≥ 2 天 |
| 4 | `broken` | 今天未打卡，且断签 ≥ 1 天（昨天也没练） |
| 5 | `streakX` | 连胜 3/7/14/30 天里程碑当天 |
| 6 | `streak` | 连胜 ≥ 2 天的日常 |
| 7 | `lazyNight` | 当前时间 ≥ 21:00 且今天电量 < 50% |
| 8 | `halfway` | 今天电量 30%–99% |
| 9 | `morning` / `idle` | 早上 5–10 点 / 其他默认 |

### 7.2 文案池（实现时每池至少保留下列条目，可再扩充；支持 `{n}` 连胜天数、`{left}` 剩余深蹲数、`{name}` 昵称 占位）

- **justDone 刚打卡**
  - 腿在抖，但脂肪在哭！
  - 这一下，是对卡路里的物理超度。
  - 你刚刚又把沙发甩远了一米。
  - 膝盖：我还行。脂肪：我不行了。
  - 恭喜，你的屁股正在升级为 Pro 版。
- **fullCharge 满电**
  - ⚡ 电池已满！今天的你可以合法躺平了。
  - 满电达成！腹肌和大腿正在击掌。
  - 今日 KPI 完成，脂肪已提交辞职信。
  - 你现在的状态：插电即可发光。
- **streak 连胜（{n} 天）**
  - 连续 {n} 天，你的膝盖和腹肌正在开庆功宴。
  - {n} 天不断！沙发开始怀疑人生了。
  - 第 {n} 天，懒惰已经找不到你的家庭住址。
  - 坚持 {n} 天，你已经是小区里最难被推倒的人。
- **streakX 里程碑**：3 天“三天不躺，有点东西”、7 天“一周铁人！床垫已申请调岗”、14 天“两周了，你的腿已经有自己的想法”、30 天“三十天！建议给自己颁发一个‘钢铁下盘’锦旗”。
- **broken 断签**
  - 床垫把你封印了吗？快做 10 个深蹲解封。
  - 已经 {gap} 天没见你了，你的大腿正在悄悄发面。
  - 沙发：谢谢你这几天的陪伴，我很温暖。
  - 你的连胜纪录在风中哭泣，10 个深蹲就能扶它起来。
  - 偷懒检测：⚠️ 发现一只野生躺平用户。
- **comeback 回归**
  - 欢迎回来！脂肪以为你不会回来了，它们太天真了。
  - 浪子回头金不换，深蹲一个顶十个。
- **lazyNight 夜间催促**
  - 都 {time} 了，电量才 {pct}%，你是打算让电池过夜饿着吗？
  - 睡前 {left} 个深蹲，梦里都是马甲线。
  - 再不练，今天就要被记成“躺平日”了。
- **halfway 半程**
  - 电量 {pct}%，再来 {left} 个就能满电。
  - 半程了，别停，你的腿只是在假装很累。
  - 差一点点，就差你那不想动的倔强。
- **morning 早晨**
  - 早起蹲一蹲，一天腰不疼。
  - 晨间充电，今天的你比咖啡更提神。
- **idle 默认**
  - 今天的电池还空着，第一下最难，点它！
  - 准备好让大腿开始抖了吗？
  - 平板支撑 60 秒 = 人生暂停 60 秒，很划算。
- **plankCheer 平板气泡**（专注模式每 15s）
  - 咬住！别塌腰！
  - 屁股别撅！你又不是滑梯。
  - 呼吸！你不是在憋气潜水。
  - 核心收紧，想象有人要挠你痒痒。
  - 手肘发抖是正常的，那是力量在加载。
  - 再撑一下，脂肪正在融化中…
  - 你现在就是一块会呼吸的钢板。
  - 坚持住，地板会为你骄傲的。
- **plankMilestone**：30s“30 秒！热身结束，真正的考验开始”、60s“一分钟！你已经打败了 70% 的懒人”、goal“🎯 目标达成！再撑就是额外利息”、超额“超额 +{over}s，你是想把地板撑穿吗？”。
- **dayReview 某日点评**：L0“这天你和床签了一天的合同”、L1“象征性动了动，聊胜于无”、L2“认真了，但没完全认真”、L3“差一口气满电，可惜了”、L4“满电日！这天的你闪闪发光”。

### 7.3 毒舌强度

- 每条文案标注 `level: 1|2|3`（1 温柔、2 正常、3 毒舌），设置“温柔”只抽 1 级，“正常”抽 1–2 级，“毒舌”抽全部且 3 级权重 ×2。实现时以 `{t:'文案', lv:2}` 结构存储。

---

## 8. 反馈引擎

### 8.1 Web Audio 音效（零外部文件）

- 单例 `AudioEngine`：首次用户手势（任意 `pointerdown`）时创建/`resume()` `AudioContext`；主音量 `GainNode` 由设置控制；音效关闭时所有方法直接返回。
- 基础函数 `tone({freq, freqEnd?, type='sine', dur, vol=0.3, attack=0.005, release})`：振荡器 + 包络（`linearRampToValueAtTime` 快起，`exponentialRampToValueAtTime` 到 0.0001 衰减），可选频率滑音。

| 音效 | 合成方式 |
|---|---|
| `tick` | triangle 1200Hz，40ms，vol .25（连加时 freq = 1200 + (k%10)*40） |
| `pop`（预设 +N） | sine 600→900Hz 滑音，90ms |
| `beep`（倒计时） | square 880Hz 80ms vol .15；最后一声 1320Hz 160ms |
| `down` / `hold` / `up`（节奏） | sine 660→440 / 520 / 440→880，时长对应阶段的 25% 左右（最长 300ms） |
| `chime`（平板提醒） | sine 880 + 1320 同时，各 400ms，vol .15，长 release |
| `start` | 上行三连音 523/659/784Hz，每个 90ms |
| `success`（单项达标） | 659 → 988Hz 两音，各 120ms |
| `fullCharge` | 琶音 C5-E5-G5-C6（523/659/784/1047），每 80ms，最后一个 400ms，再叠一个 white-noise 短“嘶”声增加电感 |
| `levelup` | 琶音上行 + 最后和弦（C 大三和弦）600ms |
| `error`（撤销到底/无效） | sawtooth 200Hz 120ms，vol .1 |

### 8.2 震动 Haptics

- 统一封装 `haptic(pattern)`：设置关闭则跳过；优先调用 `window.Capacitor?.Plugins?.Haptics`（APK 内，若安装了插件），否则 `navigator.vibrate?.(pattern)`；全部 `try/catch`，iOS Safari 不支持时静默。
- 预设：`light=10`、`tap=12`、`medium=30`、`success=[30,40,30]`、`plankTick=60`、`milestone=[40,60,40]`、`levelup=[50,50,50,50,120]`。

### 8.3 Toast

- 顶部安全区下方滑入的胶囊，2.2s 后自动消失，队列化（同时最多 1 个，后续排队）。

### 8.4 满电庆祝 & 撒花粒子

- 触发条件：今日 `charge` 从 < 1 变为 1，且今天尚未庆祝过（`day.celebrated=true` 防止重复）。
- 效果组合：电池闪电出现 + 外发光 → 全屏 Canvas 撒花 → `fullCharge` 音 → `haptic(success)` → 文案切换到 `fullCharge` 池 → Toast“⚡ 今日满电！”。
- **撒花实现**：一个全屏 `<canvas>`（按 `devicePixelRatio` 缩放），默认隐藏；触发时生成 140 个粒子，从电池位置向上扇形喷射：
  - 属性：`x,y,vx,vy,rot,vr,size(6–10),color(从 #CCFF00/#00E5FF/#FF6B1A/#FFFFFF 随机),shape(矩形/圆/闪电小三角)`；
  - 每帧：`vy += 0.25`（重力），`vx *= 0.99`，旋转，生命周期 ~2.5s 后淡出；
  - 全部粒子消失后停止 rAF、清空并隐藏 Canvas；
  - `prefers-reduced-motion` 时跳过撒花。

---

## 9. 数据模型（localStorage）

### 9.1 存储键

- 主键：`legshake_diary_v1`，值为 JSON 字符串。
- 任何读写都包裹 `try/catch`；解析失败时把原始内容备份到 `legshake_diary_backup_<时间戳>` 后用默认值初始化，并 Toast 提示。

### 9.2 结构

```json
{
  "version": 1,
  "createdAt": 1766388000000,
  "settings": {
    "goals": { "squat": 60, "plank": 120 },
    "sound": true,
    "vibrate": true,
    "volume": 70,
    "rhythm": { "down": 2, "hold": 1, "up": 2, "autoCount": true },
    "plankInterval": 15,
    "roastLevel": 2,
    "nickname": ""
  },
  "days": {
    "2026-12-22": {
      "squats": 42,
      "plankSec": 90,
      "plankSessions": 2,
      "plankBest": 60,
      "goal": { "squat": 60, "plank": 120 },
      "mood": "😵腿废了",
      "note": "楼梯好可怕",
      "celebrated": false,
      "firstAt": 1766388123000,
      "lastAt": 1766390000000
    }
  },
  "stats": {
    "bestPlank": 75,
    "longestStreak": 12
  },
  "levels": { "1": 1766388000000, "2": 1766400000000 },
  "achievements": { "first_blood": 1766388123000 },
  "session": null
}
```

- `session`（平板未结束会话）：`{ "startedAt": number, "accumulatedMs": number, "running": boolean, "savedAt": number }`。
- 累计总数（深蹲总数、平板总秒数、XP）**不单独存储**，每次从 `days` 汇总计算（数据量很小，30–1000 条无压力），避免不一致。
- 每天的 `goal` 在当天首次产生记录时从 `settings.goals` 快照；修改目标时同步更新**今天**的快照。

### 9.3 日期处理（易错点）

- 日期 key 必须使用**本地时区**：
  ```js
  const dayKey = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  ```
  **禁止**使用 `toISOString()`（UTC 会导致中国用户早上 8 点前日期错位）。
- 跨零点：App 保持打开时，每分钟以及 `visibilitychange` 回前台时检查 `dayKey()` 是否变化，变化则刷新整个 UI（新的一天电池清空、文案切换）。

### 9.4 导入导出

- 导出：`JSON.stringify(data, null, 2)` → `Blob` → `<a download="腿抖日记备份_YYYYMMDD.json">`；在 APK WebView 中下载可能无效，**同时提供“复制到剪贴板”**（`navigator.clipboard.writeText`，失败则用隐藏 textarea + `execCommand('copy')` 兜底）。
- 导入：文件选择或粘贴文本；校验 `version` 与 `days` 字段类型，非法则提示“这不是腿抖日记的备份”；合法则二次确认后覆盖并刷新。

---

## 10. 代码组织（单文件内部结构）

```
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  meta / title / <style>
    1. :root 变量  2. reset & 全局移动端规则  3. 布局(app/header/page/nav)
    4. 组件(card/btn/chip/ring/battery/stepper/switch/sheet/toast/modal)
    5. 各页面专属样式  6. 专注模式  7. @keyframes  8. reduced-motion
  </style>
</head>
<body>
  <div class="app">
    <header id="topbar">…</header>
    <main>
      <section id="tab-today"  class="page active">…</section>
      <section id="tab-stats"  class="page">…</section>
      <section id="tab-me"     class="page">…</section>
    </main>
    <nav id="tabbar">…</nav>
  </div>
  <div id="focus-mode">…</div>         <!-- 平板专注层 -->
  <div id="sheet-mask"></div><div id="sheet">…</div>   <!-- 通用底部弹层容器 -->
  <div id="levelup-modal">…</div>
  <canvas id="confetti"></canvas>
  <div id="toast"></div>
  <script>
    'use strict';
    // ===== 0. 常量 & SVG 图标表 (ICONS = {...}) =====
    // ===== 1. 工具函数: dayKey, $, clamp, fmtTime, seededRandom, debounce =====
    // ===== 2. Store: load/save/getDay/updateDay/migrate/export/import =====
    // ===== 3. Calc: totals, xp, level, streak, gapDays, charge, heatLevel =====
    // ===== 4. AudioEngine =====
    // ===== 5. Haptics =====
    // ===== 6. Copy (文案池 + pick(sceneKey)) =====
    // ===== 7. FX: confetti, ripple, floatText, toast =====
    // ===== 8. UI 渲染: renderHeader/renderBattery/renderSquat/renderPlankCard/renderStats/renderHeatmap/renderMe =====
    // ===== 9. Squat 控制器: tap/longpress/preset/undo =====
    // ===== 10. Rhythm 控制器 (状态机 + rAF) =====
    // ===== 11. Plank 控制器 (计时/提醒/暂停/结束/会话恢复/wakeLock) =====
    // ===== 12. Sheets: 目标编辑 / 日详情 / 确认框 =====
    // ===== 13. Progress 检查: afterChange() → 达标/满电/升级/成就/文案 =====
    // ===== 14. Router: Tab 切换 + Android 返回键 =====
    // ===== 15. init(): 加载数据 → 恢复会话 → 渲染 → 绑定事件 → 跨天检查定时器 =====
  </script>
</body>
</html>
```

关键约定：
- 所有数据变更只能走 `Store.updateDay(key, mutator)` → 内部 `save()`（防抖）→ 调用 `afterChange(prevSnapshot)`，由它统一处理达标、满电、升级、成就与文案，**避免各处重复判断**。
- 局部渲染：计数时只更新数字、环与电池，不重绘整个页面；热力图仅在进入 Tab2 或数据变化后重建。
- 图标集中放在 `ICONS` 对象中（字符串形式 SVG，`stroke="currentColor"`），通过 `innerHTML` 注入，颜色跟随 CSS。
- 不使用任何外部字体、CDN、图片；文件可离线运行。

---

## 11. Android APK 打包方案（GitHub Actions + Capacitor）

### 11.1 思路

Capacitor 把 `www/index.html` 装进 Android WebView 壳；GitHub Actions（海外 runner，无需国内镜像）在每次推送时自动构建 **debug APK**，在 Actions 页面的 Artifacts 中下载安装。

### 11.2 `package.json`

```json
{
  "name": "legshake-diary",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "cap:add": "cap add android",
    "cap:sync": "cap sync android"
  },
  "dependencies": {
    "@capacitor/android": "^6.1.0",
    "@capacitor/core": "^6.1.0",
    "@capacitor/haptics": "^6.0.0",
    "@capacitor/app": "^6.0.0"
  },
  "devDependencies": {
    "@capacitor/cli": "^6.1.0"
  }
}
```
> 使用 Capacitor 6（要求 JDK 17、Node ≥ 18）。若改用 Capacitor 7，需要把 workflow 中 JDK 改为 21。

### 11.3 `capacitor.config.json`

```json
{
  "appId": "com.legshake.diary",
  "appName": "腿抖日记",
  "webDir": "www",
  "backgroundColor": "#0F1115",
  "android": { "allowMixedContent": false }
}
```

### 11.4 `.github/workflows/build-apk.yml`

```yaml
name: Build Android APK

on:
  push:
    branches: [ main ]
  workflow_dispatch:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 20

      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17

      - name: Install deps
        run: npm install

      - name: Add Android platform
        run: npx cap add android

      - name: Add VIBRATE permission & keep screen portrait
        run: |
          MANIFEST=android/app/src/main/AndroidManifest.xml
          sed -i 's#<uses-permission android:name="android.permission.INTERNET" />#<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.VIBRATE" />#' $MANIFEST
          sed -i 's#<activity#<activity android:screenOrientation="portrait"#' $MANIFEST

      - name: Generate icons (optional)
        if: hashFiles('resources/icon.png') != ''
        run: npx @capacitor/assets generate --android --iconBackgroundColor '#0F1115' --assetPath resources || true

      - name: Sync web assets
        run: npx cap sync android

      - name: Build debug APK
        working-directory: android
        run: |
          chmod +x gradlew
          ./gradlew assembleDebug --no-daemon

      - uses: actions/upload-artifact@v4
        with:
          name: legshake-diary-debug-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
```

> **可选：签名 Release 包**。在仓库 Settings → Secrets 中添加 `KEYSTORE_BASE64 / KEYSTORE_PASSWORD / KEY_ALIAS / KEY_PASSWORD`，在 workflow 中解码 keystore 并执行 `./gradlew assembleRelease` + `apksigner` 签名；再配合 `softprops/action-gh-release` 在打 tag 时自动发布到 Releases。v1 先只做 debug 包即可安装使用。

### 11.5 `.gitignore`

```
node_modules/
android/
ios/
*.keystore
.DS_Store
```

### 11.6 Web 代码中的 APK 适配点（实现在 index.html 内，浏览器环境下自动跳过）

- `const isNative = !!window.Capacitor?.isNativePlatform?.();`
- **震动**：`isNative && Capacitor.Plugins.Haptics` 时使用 `Haptics.vibrate({duration})` / `Haptics.impact({style:'LIGHT'})`，否则 `navigator.vibrate`。
- **返回键**：`Capacitor.Plugins.App?.addListener('backButton', …)` —— 依次：关闭升级弹窗 → 关闭底部弹层 → 平板进行中则弹“确定结束吗？” → 不在 Tab1 则回到 Tab1 → 否则 `App.exitApp()`（可加“再按一次退出”Toast，2 秒内二次按下退出）。
- **防息屏**：继续用 Wake Lock API，失败静默（可选后续接 `@capacitor-community/keep-awake`）。
- localStorage 在 WebView 中持久保存；卸载 App 会清空，故设置页需提示“卸载前请先导出数据”。

### 11.7 本地开发（国内网络）

```powershell
# 可选：使用国内镜像
npm config set registry https://registry.npmmirror.com
npm install
# 直接预览：双击 www/index.html，或
npx serve www   # 手机与电脑同一 WiFi，用手机访问电脑 IP:3000
```
本地打 APK 需安装 Android Studio + JDK 17；推荐直接走 GitHub Actions。

---

## 12. 性能 & 健壮性要求

- 首屏无阻塞：CSS 内联、JS 置于 body 末尾；首屏渲染 < 100ms（中端机）。
- 所有循环动画使用 CSS `@keyframes` 或单一 rAF 循环；页面不可见时（`document.hidden`）暂停 rAF 驱动的动画（平板计时逻辑仍基于时间戳正确）。
- 写入 localStorage 防抖 300ms，并在 `pagehide` / `visibilitychange(hidden)` 时立即 flush。
- 计数上限保护：单日深蹲最大 9999，平板单日最大 24h。
- 所有用户输入（昵称、备注）渲染时使用 `textContent`，禁止拼接进 `innerHTML`（防 XSS）。
- 不打印敏感信息，不发起任何网络请求。

---

## 13. 验收清单（实现完成后逐项自测）

**基础**
- [ ] 单个 `www/index.html` 直接用手机浏览器打开即可使用，断网可用，无控制台报错。
- [ ] 375 / 390 / 414 / 430px 宽度下无横向滚动、无文字溢出；桌面浏览器居中显示。
- [ ] 无法双指缩放、双击不放大、长按按钮不弹菜单、文字不可被选中（输入框除外）。
- [ ] 底部导航毛玻璃效果可见，适配 iPhone 底部安全区。

**深蹲**
- [ ] 单击 +1，有数字弹跳、涟漪、tick 音、轻震。
- [ ] 长按 400ms 后开始加速连加，松手立即停止，且不会多算 1 次。
- [ ] +5 / +10 / +15 正确累加并有浮动数字；撤销可逐步回退，不会小于 0。
- [ ] 节奏引导 3-2-1 后按 2s/1s/2s 循环，呼吸圈缩放与提示音同步，自动计数可开关。

**平板**
- [ ] 进入专注模式隐藏导航，背景缓慢渐变；倒计时后开始计时。
- [ ] 每 15s 震动 + 提示音 + 鼓励气泡；30s/60s/目标达成有里程碑反馈。
- [ ] 暂停/继续准确；切到后台再回来时间正确；结束后写入今日记录、刷新最佳纪录。
- [ ] < 5s 结束会二次确认；意外关闭后重新打开能提示恢复会话。

**电池 & 庆祝**
- [ ] 电量按公式计算，液面波浪动画流畅；两项都达标时 100% 满电，触发撒花 + 震动 + 音效，同一天只庆祝一次。

**日历 & 统计**
- [ ] 近 30 天热力图按星期对齐，颜色深浅符合 L0–L4；今天有描边。
- [ ] 点击任一天弹出详情，可选心情标签和备注并持久化；7 天内可补录。
- [ ] 连胜：今天未练时不算断签；补录后连胜正确重算。
- [ ] 近 7 天双柱图正确。

**等级 & 文案**
- [ ] XP 与等级按表计算，升级弹窗正常；称号墙已解锁/未解锁状态正确。
- [ ] 文案随场景变化（刚打卡 / 满电 / 连胜 / 断签 / 夜间），不连续重复；毒舌强度设置生效；`{n}` 等占位被正确替换。

**设置 & 数据**
- [ ] 修改目标即时生效，历史日按当时目标显示。
- [ ] 音效/震动开关生效；导出 JSON、复制、导入、重置（需输入确认文字）均可用。
- [ ] 刷新页面后所有数据保留；跨零点后自动切换到新的一天。

**APK**
- [ ] 推送到 GitHub main 分支后 Actions 构建成功，Artifacts 中可下载 `app-debug.apk`。
- [ ] 安装后：震动可用、返回键逻辑正确、竖屏锁定、启动背景为深色无白屏闪烁。

---

## 14. 给实现方（Gemini）的执行指令

1. 按 §1 创建全部文件：`www/index.html`、`package.json`、`capacitor.config.json`、`.github/workflows/build-apk.yml`、`.gitignore`、`README.md`。
2. `index.html` 必须**完整可运行**，不得出现 “此处省略 / TODO / 自行补充” 等占位；文案池按 §7.2 全部写入。
3. 严格使用 §3 的颜色变量与 §9 的数据结构及存储键名。
4. 代码注释使用简体中文，文件编码 UTF-8（无 BOM）。
5. 实现顺序建议：数据层(Store/Calc) → 外壳与 Tab 路由 → 今日页(电池+深蹲) → 平板专注模式 → 音效/震动/撒花 → 日历热力图 → 等级/设置 → 文案系统 → APK 适配与打包文件 → 按 §13 自测。
6. `README.md` 包含：功能简介、直接使用方法、GitHub Actions 打包步骤（推送 → Actions → 下载 Artifact → 安装）、数据备份提醒。
