# 《腿抖日记》v3.0：AI 摄像头深蹲计数（「AI 镜子」模式）设计方案

> 文档定位：给实现方的完整规格说明。**先评审，确认后再动代码。**
> 依赖基线：当前 v2.0（`www/index.html` 单文件 + Capacitor 6 + GitHub Actions 打包）。

---

## 0. 可行性结论

**可以做，而且能在手机上本地离线跑。**

| 维度 | 结论 |
|---|---|
| 技术路线 | 浏览器 / Android WebView 中用 **MediaPipe Pose Landmarker（WASM + GPU）** 实时识别人体 33 个关键点，用膝关节角度 + 髋部高度判断「蹲下 → 起身」并计数 |
| 精度预期 | 手机放在**侧前方 45°**、全身入镜、光线正常时，标准深蹲计数准确率可做到 **≥ 95%**；正对镜头稍差（约 90%），需要用髋部高度作辅助判断 |
| 性能预期 | 中端安卓机（骁龙 7 系 / 天玑 8000 级）用 `lite` 模型约 **20–30 FPS**；老机型约 10–15 FPS，也够深蹲用（一次深蹲约 2–4 秒） |
| 隐私 | 视频**只在手机本地处理**，不上传、不录像、不保存图像，断网可用 |
| 代价 | APK 增大约 **+12 MB**（模型约 5.6 MB + WASM 运行时）；需要申请**相机权限**；持续推理会发热、耗电 |

> [!IMPORTANT]
> 这是 v3.0 唯一会打破「纯单文件零依赖」原则的地方：**AI 运行时和模型无法内联进 HTML**，要作为 `www/vendor/` 下的本地静态资源随 APK 一起打包。业务代码仍全部留在 `index.html`，并且**只有用户点进「AI 镜子」时才按需加载**，不影响首屏速度和其他功能。

---

## 1. 技术选型

| 方案 | 优点 | 缺点 | 结论 |
|---|---|---|---|
| **MediaPipe Tasks Vision · PoseLandmarker（lite）** | Google 官方维护；33 个关键点含髋/膝/踝；有 GPU 委托；单人场景精度高；带 `visibility` 置信度 | 运行时约 9 MB、模型约 5.6 MB | ✅ **采用** |
| TensorFlow.js + MoveNet Lightning | 速度快 | 需要额外引入 tfjs 核心与后端，总体积更大，只有 17 个关键点 | 备选 |
| 原生 Android ML Kit Pose（写 Capacitor 插件） | 原生性能最好 | 要写 Kotlin 插件，浏览器端无法复用，开发成本高 | 暂不采用 |
| 云端识别 API | 手机不用算 | 要联网、有延迟、涉及隐私、要花钱 | ❌ 否决 |

**选型理由**：MediaPipe 在 Android WebView（Chromium 内核、自动更新）中跑得稳，**浏览器预览和 APK 共用一套代码**，最契合当前架构。

---

## 2. 整体架构

```mermaid
flowchart LR
    CAM["getUserMedia 前置/后置摄像头"] --> VID["video 元素 640x480"]
    VID --> PE["PoseEngine (MediaPipe WASM/GPU)"]
    PE -->|"33 个关键点 + visibility"| FEAT["特征提取 膝角/髋高/躯干倾角"]
    FEAT --> SMOOTH["EMA 平滑 + 置信度过滤"]
    SMOOTH --> RC["RepCounter 状态机"]
    RC -->|"rep 完成 + 质量评分"| SQ["SquatCtrl.add(1,'camera')"]
    RC --> FB["实时反馈 深度条/提示语/音效"]
    PE --> SK["SkeletonRenderer canvas 霓虹骨架"]
    SQ --> STORE["Store / 电池 / 整组休息 / 成就"]
```

### 新增模块（全部在 `index.html` 内，挂在现有模块旁边）

| 模块 | 职责 | 依赖 |
|---|---|---|
| `PoseEngine` | 懒加载 MediaPipe、创建 `PoseLandmarker`、GPU 失败自动降级 CPU、逐帧 `detectForVideo` | `www/vendor/pose/*` |
| `CameraCoach` | 「AI 镜子」全屏层：开关相机、帧循环、站位校准、倒计时、结束结算 | `PoseEngine`、`RepCounter`、`SkeletonRenderer` |
| `RepCounter` | **纯函数状态机**，输入每帧特征，输出状态 / 计数事件 / 质量评分（可在 Node 中单测） | 无 |
| `SkeletonRenderer` | 在 canvas 上画镜像视频叠加的霓虹骨架、关节高亮、深度条 | 无 |
| `PoseFeatures` | 关键点 → 膝角、髋高、躯干倾角、可见性等纯计算函数 | 无 |

---

## 3. 核心算法

### 3.1 用到的关键点（MediaPipe 索引）

| 部位 | 左 | 右 |
|---|---|---|
| 肩 | 11 | 12 |
| 髋 | 23 | 24 |
| 膝 | 25 | 26 |
| 踝 | 27 | 28 |

### 3.2 特征计算

1. **膝关节角度**：髋–膝–踝三点夹角（2D，用归一化坐标并按视频宽高比修正 x）。
   ```js
   function angle(a, b, c){ // b 为顶点
     const abx = (a.x - b.x) * aspect, aby = a.y - b.y;
     const cbx = (c.x - b.x) * aspect, cby = c.y - b.y;
     const cos = (abx*cbx + aby*cby) / (Math.hypot(abx,aby) * Math.hypot(cbx,cby) + 1e-6);
     return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
   }
   ```
   - 左右两侧都算，**选 visibility 更高的一侧**；两侧都可靠（> 0.7）时取平均。
2. **髋部下沉比例**（辅助信号，正对镜头时尤其重要）：
   `hipDrop = (hipY - standHipY) / thighLen`，其中 `standHipY`、`thighLen`（髋到膝长度）在**站立校准**阶段测得。
3. **躯干前倾角**：肩–髋连线与竖直方向的夹角，用于提示「别弯腰驼背」。
4. **平滑**：特征做 EMA 平滑（`α = 0.35`）；单帧关键点 visibility < 0.5 的直接丢弃，并沿用上一帧的值，最多沿用 5 帧。

### 3.3 综合「下蹲深度」

把两种信号合成一个 0–1 的深度值，侧拍和正拍都能用：
```
depthByAngle = clamp((170 - kneeAngle) / (170 - 85), 0, 1)
depthByHip   = clamp(hipDrop / 0.55, 0, 1)
depth = 侧拍可信时 0.7*depthByAngle + 0.3*depthByHip
        正拍（左右膝 x 间距大、角度失真）时 0.4*depthByAngle + 0.6*depthByHip
```

### 3.4 RepCounter 状态机

```mermaid
stateDiagram-v2
    [*] --> CALIBRATING
    CALIBRATING --> STANDING: 全身入镜且静止 1.5s
    STANDING --> DESCENDING: depth > 0.25
    DESCENDING --> BOTTOM: depth >= 0.70 (达标深度)
    DESCENDING --> STANDING: depth < 0.15 (半途返回, 不计数, 提示再蹲低)
    BOTTOM --> ASCENDING: depth 开始回落 (< 峰值 - 0.08)
    ASCENDING --> STANDING: depth < 0.15 计数 +1
    STANDING --> LOST: 关键点丢失 > 1s
    DESCENDING --> LOST: 关键点丢失 > 1s
    BOTTOM --> LOST: 关键点丢失 > 1s
    ASCENDING --> LOST: 关键点丢失 > 1s
    LOST --> STANDING: 重新入镜
```

**防误计规则：**
- **滞回阈值**：进入下蹲要 `> 0.25`，回到站立要 `< 0.15`，避免在阈值附近来回抖动。
- **时长约束**：一次完整深蹲耗时须在 **0.6 s – 8 s** 之间，太快视为抖动、太慢视为中途停下。
- **深度分级**（阈值可在设置中选「宽松 / 标准 / 严格」）：

| 档位 | 计数所需最小深度 | 大约对应膝角 |
|---|---|---|
| 宽松 | 0.55 | ≈ 123° |
| 标准（默认） | 0.70 | ≈ 110° |
| 严格（大腿平行地面） | 0.85 | ≈ 97° |

- **半蹲不算**：到达 DESCENDING 但没到 BOTTOM 就站起来，不计数，提示「再蹲低一点 👇」，计入 `partialReps` 统计。

### 3.5 动作质量评分（每次深蹲）

| 指标 | 计算 | 反馈文案 |
|---|---|---|
| 深度 | 本次峰值 depth | ≥ 0.85「深度满分 🔥」/ 0.70–0.85「达标 ✓」 |
| 节奏 | 下蹲时长 vs 起身时长 | 下蹲 < 0.8 s：「慢一点，别砸下去」 |
| 躯干 | 底部躯干前倾角 | > 45°：「挺胸！别弯腰」 |
| 稳定 | 底部髋部左右晃动 | 晃动大：「核心收紧，别晃」 |

每次计数时给出 0–100 分（深度 50% + 节奏 25% + 躯干 25%），结算页显示平均分。提示语沿用现有「嘴毒文案」的毒舌强度设置。

---

## 4. 交互与界面

### 4.1 入口

深蹲卡片标题栏原有 `[揣兜] [节奏]` 旁新增 **`[AI 镜子]`** 胶囊按钮（相机图标，冰蓝高亮）。三种自动计数模式互斥：开启其中一个会自动关闭另外两个。

### 4.2 「AI 镜子」全屏层（复用平板专注层的视觉语言）

```
┌─────────────────────────────────────┐
│ AI 镜子 · 标准深度      [⇄]   [✕]    │  ← 切换前/后摄像头、退出
│ ┌─────────────────────────────────┐ │
│ │                                 │ │
│ │     镜像视频 + 霓虹骨架叠加       │ │
│ │     (膝角数值跟随膝关节显示)      │ │  ▲
│ │                                 │ │  █ ← 右侧竖向深度条
│ │        [站位引导人形虚线框]       │ │  █    绿色线 = 达标深度
│ └─────────────────────────────────┘ │  ▼
│  ✓全身入镜  ✓光线充足  ✓距离合适      │  ← 状态胶囊
│                                     │
│        12          质量 86 分        │  ← 大号计数 + 本次评分
│   💬 深度满分 🔥 再来一个！            │  ← 实时反馈气泡
│                                     │
│   [ ❚❚ 暂停 ]        [ ■ 结束 ]       │
└─────────────────────────────────────┘
```

**进入流程：**
1. 首次使用弹出引导卡：「手机立在地上或靠墙，侧前方 45°，距离约 2–3 米，全身入镜」，配一张内联 SVG 示意图；可勾选「不再提示」。
2. 申请相机权限 → 懒加载 AI 模型（显示「AI 教练加载中…」进度条，首次约 1–3 秒，之后走缓存）。
3. **站位校准**：屏幕中央显示人形虚线框；检测到肩、髋、膝、踝都可见且人静止 1.5 s 后，虚线框变绿、播放提示音，并记录 `standHipY` 与 `thighLen`。
4. 3-2-1 倒计时（复用现有 `runCountdown`）后开始计数。
5. 结束 → 结算弹层。

**骨架绘制规范：**
- 视频水平镜像（前置摄像头）；骨架线 2.5px，腿部用荧光绿 `#CCFF00`、躯干与手臂用冰蓝 `#00E5FF`，关节点为 5px 白色圆点。
- 下蹲达标瞬间腿部骨架闪一下光（`shadowBlur` 脉冲），并播放 `tick` 音效（跟随音效包：科技 / 木鱼 / 街机）+ 轻震动。
- 关键点丢失时骨架变灰，顶部状态胶囊变橙色提示「请退后一点，让全身入镜」。

### 4.3 结算弹层

```
AI 镜子训练报告
──────────────────────
有效深蹲   24 个      半蹲未计   3 个
平均质量   82 分      最佳连击   15 个
平均深度   0.78       平均节奏   2.6 秒/个
──────────────────────
💬「24 个全是真蹲，AI 都替你腿酸」
[ 生成战报图 ]   [ 收下战绩 ]
```
- 有效次数在训练过程中已经**实时**通过 `SquatCtrl.add(1, 'camera')` 写入今日记录，因此**整组休息、电池充电、升级、满电撒花全部实时联动**；结算页只做展示。
- 「生成战报图」复用 v2.0 的 `Poster`，额外显示一行「AI 认证 · 平均质量 82 分」。

### 4.4 与现有功能的联动

| 现有功能 | 联动方式 |
|---|---|
| 整组模式 / 组间休息 | AI 计满一组 → 暂停识别并弹出休息悬浮条；休息结束自动恢复识别 |
| 撤销 | AI 计数也进入撤销栈，误计时可以撤回 |
| 音效包 / 震动 | 每次计数沿用当前音效主题 |
| 防息屏 | 进入时调用 `NativeBridge.keepAwake()`，退出时释放 |
| 成就 | 新增 3 枚：「AI 认证」（首次用 AI 镜子完成 20 个）、「标准教科书」（单次训练平均分 ≥ 90）、「深渊凝视者」（严格档完成 50 个） |
| Android 返回键 | AI 镜子打开时，返回键 = 结束并结算 |

---

## 5. 性能与稳定性策略

| 策略 | 细节 |
|---|---|
| 分辨率 | 摄像头约束 `{ width: 640, height: 480, frameRate: { ideal: 30, max: 30 } }` |
| 模型 | 默认 `pose_landmarker_lite`；设置中预留「精准模式」可切换 `full`（体积 +3 MB，可按需提供） |
| 委托 | 优先 `delegate: 'GPU'`，创建失败自动回退 `'CPU'` |
| 节流 | 用 `requestVideoFrameCallback`（不支持时回退 rAF）；如果上一帧推理还没结束就跳过当前帧 |
| 自适应 | 每 2 s 统计 FPS：< 12 时自动关闭骨架发光效果；< 8 时提示「设备性能不足，建议改用揣兜感应」 |
| 后台 | `visibilitychange` 隐藏时立即暂停推理并停止视频轨道，回到前台时重新打开 |
| 释放 | 退出时 `track.stop()`、`landmarker.close()`，释放 GPU 内存 |
| 发热 | 连续使用超过 15 分钟，弹出温和提示「手机有点热，休息一下？」 |

---

## 6. 资源与工程改动

### 6.1 目录结构变化

```
www/
├─ index.html                 # 业务逻辑（新增 PoseEngine / CameraCoach / RepCounter 等）
└─ vendor/
   └─ pose/
      ├─ vision_bundle.mjs              # MediaPipe Tasks Vision ESM 入口（由脚本从 npm 包复制）
      ├─ wasm/                          # WASM 运行时（由脚本从 npm 包复制）
      │  ├─ vision_wasm_internal.js
      │  ├─ vision_wasm_internal.wasm
      │  ├─ vision_wasm_nosimd_internal.js
      │  └─ vision_wasm_nosimd_internal.wasm
      └─ pose_landmarker_lite.task      # 模型文件（约 5.6 MB，提交进仓库）
scripts/
└─ copy-pose-assets.mjs       # 从 node_modules 复制运行时到 www/vendor/pose
tests/
├─ rep-counter.test.mjs       # RepCounter 单元测试（node --test）
└─ fixtures/                  # 合成 / 真实录制的特征序列 JSON
```

### 6.2 资源获取策略（兼顾国内网络）

| 资源 | 来源 | 理由 |
|---|---|---|
| `vision_bundle.mjs` + `wasm/` | `npm install @mediapipe/tasks-vision@<锁定版本>` 后由 `copy-pose-assets.mjs` 复制 | 国内可走 npmmirror 镜像；CI 也能稳定获取 |
| `pose_landmarker_lite.task` | **直接提交进仓库**（`www/vendor/pose/`） | 官方下载地址在 `storage.googleapis.com`，国内本地开发常常访问不了；提交后离线和打包都稳定 |

`.gitignore` 增加 `www/vendor/pose/wasm/` 与 `www/vendor/pose/vision_bundle.mjs`（构建时生成），**模型文件不忽略**。

### 6.3 [MODIFY] `package.json`

```json
"dependencies": {
  "@mediapipe/tasks-vision": "0.10.x（实现时锁定具体版本）"
},
"scripts": {
  "pose:assets": "node scripts/copy-pose-assets.mjs",
  "test": "node --test tests/"
}
```

### 6.4 [MODIFY] `.github/workflows/build-apk.yml`

在 `npm install` 之后、`npx cap sync` 之前增加：
```yaml
- name: Copy pose assets
  run: npm run pose:assets

- name: Unit tests
  run: npm test
```
在权限注入步骤中幂等追加：
```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-feature android:name="android.hardware.camera" android:required="false" />
```
> Capacitor 6 的 `BridgeWebChromeClient` 会把 WebView 的 `getUserMedia` 权限请求自动转成 Android 运行时相机权限弹窗，manifest 中声明 `CAMERA` 即可，不需要额外插件。

### 6.5 [MODIFY] `www/index.html`

1. **懒加载**（只有点进 AI 镜子才加载）：
   ```js
   const PoseEngine = {
     landmarker: null,
     async load(onProgress){
       if(this.landmarker) return this.landmarker;
       const { FilesetResolver, PoseLandmarker } = await import('./vendor/pose/vision_bundle.mjs');
       const fileset = await FilesetResolver.forVisionTasks('./vendor/pose/wasm');
       const opts = (delegate) => ({
         baseOptions: { modelAssetPath: './vendor/pose/pose_landmarker_lite.task', delegate },
         runningMode: 'VIDEO', numPoses: 1,
         minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5
       });
       try{ this.landmarker = await PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
       catch(_){ this.landmarker = await PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
       return this.landmarker;
     }
   };
   ```
2. **数据模型**（在 `defaultState().settings` 中增量合并，兼容 v1 / v2 数据）：
   ```js
   camera: { facing: 'user', strictness: 'normal', showSkeleton: true, guideSeen: false }
   ```
   日记录新增可选字段（老数据缺省为 0）：
   ```js
   cameraReps: 0, cameraPartial: 0, cameraBestScore: 0, cameraAvgScore: 0
   ```
3. **新增模块**：`PoseFeatures`、`RepCounter`、`SkeletonRenderer`、`PoseEngine`、`CameraCoach`。
4. **`SquatCtrl.add`** 新增 `source === 'camera'` 分支（音效、震动、木鱼飘字与 `sensor` 一致）。
5. **设置页**新增「AI 镜子」分组：深度标准（宽松 / 标准 / 严格）、显示骨架开关、默认摄像头（前置 / 后置）、重新查看站位引导。
6. **能力检测与降级**：

| 情况 | 处理 |
|---|---|
| 不支持 `navigator.mediaDevices.getUserMedia` | 按钮置灰，提示「当前环境不支持摄像头」 |
| 用户拒绝相机权限 | 提示去系统设置开启，并给出「改用揣兜感应」快捷按钮 |
| 通过 `file://` 直接打开 HTML | WASM 无法加载 → 提示「AI 镜子需要用 `npx serve www` 或安装 APK 后使用」 |
| 模型加载失败 / FPS 持续 < 8 | 友好提示并自动退出，引导改用其他计数方式 |

### 6.6 RepCounter 接口（方便单测）

```js
// 纯函数式：不碰 DOM、不调用音效
const RepCounter = {
  create(opts){            // opts: { minDepth, minRepMs: 600, maxRepMs: 8000 }
    return { phase: 'STANDING', peak: 0, startTs: 0, count: 0, partial: 0 };
  },
  step(st, frame, opts){   // frame: { t, depth, trunkAngle, valid }
    // 返回 { st, event: null | { type: 'rep', score, depth, durMs } | { type: 'partial' } | { type: 'lost' } }
  }
};
```

---

## 7. 隐私与合规

- 首次打开 AI 镜子的引导卡中明确写明：「画面仅在手机本地实时分析，不录像、不上传、不保存」。
- 代码中**不调用** `MediaRecorder`，也不把 canvas 导出为图片（战报图只用统计数据绘制，不包含任何相机画面）。
- 退出 AI 镜子、切到后台、熄屏时立即 `track.stop()`，手机系统的摄像头占用指示灯随之熄灭。

---

## 8. 测试与验收

### 8.1 自动化测试（`npm test`，CI 中同样执行）

| 用例 | 输入（合成 depth 序列） | 期望 |
|---|---|---|
| 标准 10 次深蹲 | 0→0.9→0 循环 10 次，每次 2.5 s | count = 10 |
| 半蹲 | 峰值只到 0.5（标准档） | count = 0，partial = 1 |
| 阈值抖动 | 在 0.12–0.28 之间高频抖动 | count = 0 |
| 太快 | 一次完整深蹲只用 0.3 s | 不计数 |
| 中途丢失 | 底部丢帧 0.5 s 后恢复 | 正常计数（不超过 5 帧沿用上一帧，超过 1 s 进入 LOST） |
| 档位切换 | 同一序列峰值 0.6，分别用宽松 / 标准 | 宽松计 1，标准计 0 |
| 评分 | 深度 0.9、下蹲 1.2 s、躯干 20° | score ≥ 85 |

### 8.2 真机测试矩阵

| 维度 | 取值 |
|---|---|
| 机位 | 侧面 90° / 侧前方 45° / 正面 |
| 距离 | 1.5 m / 2.5 m / 3.5 m |
| 光线 | 白天室内 / 夜间台灯 / 逆光 |
| 服装 | 紧身运动服 / 宽松睡衣 |
| 机型 | 中端机 1 台 + 3 年以上老机 1 台 |

**验收标准：**
- [ ] 侧前方 45°、正常光线下连续 50 次标准深蹲，**误差 ≤ 2 次**
- [ ] 半蹲（膝角 > 130°）不计数，并且有提示
- [ ] 中端机 FPS ≥ 20，老机型 ≥ 10 且计数仍然正确
- [ ] 计数实时联动电池、整组休息、满电撒花、升级弹窗
- [ ] 退出后摄像头指示灯熄灭，内存不持续上涨
- [ ] 拒绝权限、`file://` 打开、低性能三种降级提示都正常
- [ ] v2.0 老数据升级后无丢失，其他功能回归正常
- [ ] CI 构建通过，APK 体积增量 ≤ 15 MB

---

## 9. 分阶段交付

| 阶段 | 内容 | 产出 |
|---|---|---|
| **P1 · MVP** | 资源接入、相机 + 骨架、站位校准、RepCounter 计数、写入今日记录、降级处理、单元测试、CI 改造 | 能稳定用 AI 数深蹲的 APK |
| **P2 · 教练反馈** | 深度条、质量评分、毒舌纠错提示、结算报告、与整组休息联动、3 枚新成就 | 「有教练感」的完整体验 |
| **P3 · 进阶（可选）** | 精准模式（full 模型）、自适应性能、发热提醒、战报图加「AI 认证」标识 | 打磨版 |

---

## 10. 需要你确认的问题

> [!IMPORTANT]
> 1. **APK 体积增加约 12 MB**（变成约 17 MB）可以接受吗？如果不行，可以改为首次使用时再下载模型，但国内网络可能下载失败，**不推荐**。
> 2. **默认深度标准**用「标准（膝角约 110°）」还是「严格（大腿平行地面）」？
> 3. 交付节奏：一次做完 P1 + P2，还是先交付 P1 给你真机实测、调好阈值后再做 P2？（推荐后者，因为阈值需要用你的真实动作来校准。）
