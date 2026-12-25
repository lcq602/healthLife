import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// 直接从 www/index.html 提取生产环境的 PoseFeatures 与 RepCounter，确保测试与代码一致
const html = fs.readFileSync(new URL('../www/index.html', import.meta.url), 'utf8');
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, 'www/index.html 中未找到 <script>');
const code = scriptMatch[1];

const startMark = '/* ===== 10.5 AI 镜子纯函数引擎（PoseFeatures & RepCounter） ===== */';
const endMark = '/* ===== 10.6 SkeletonRenderer & PoseEngine & CameraCoach ===== */';
const sIdx = code.indexOf(startMark);
const eIdx = code.indexOf(endMark);
assert.ok(sIdx !== -1 && eIdx !== -1 && eIdx > sIdx, '未找到 PoseFeatures / RepCounter 区块标记');

const pocketStart = '/* ===== 8.9 揣兜传感器纯函数引擎（PocketDetector） ===== */';
const pocketEnd = '/* ===== 8.9.1 PocketSensor 控制器 ===== */';
const psIdx = code.indexOf(pocketStart);
const peIdx = code.indexOf(pocketEnd);
assert.ok(psIdx !== -1 && peIdx !== -1 && peIdx > psIdx, '未找到 PocketDetector 区块标记');

const sandbox = {
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  Math
};
vm.createContext(sandbox);
vm.runInContext(
  code.slice(sIdx, eIdx) + '\n' +
  code.slice(psIdx, peIdx) + '\n' +
  'globalThis.EXPORTS = { PoseFeatures, RepCounter, PocketDetector };',
  sandbox
);
const { PoseFeatures, RepCounter, PocketDetector } = sandbox.EXPORTS;

function feedSeries(frames, opts) {
  let st = RepCounter.create(opts);
  const events = [];
  for (const f of frames) {
    const res = RepCounter.step(st, f, opts);
    st = res.st;
    if (res.event) events.push(res.event);
  }
  return { st, events };
}

function makeSquatCycle(startT, durMs, peakDepth, trunkAngle = 22, stepMs = 50) {
  const frames = [];
  const half = durMs / 2;
  for (let dt = 0; dt <= durMs; dt += stepMs) {
    const ratio = dt <= half ? dt / half : (durMs - dt) / half;
    const depth = peakDepth * Math.sin(ratio * Math.PI / 2);
    frames.push({ t: startT + dt, depth, trunkAngle, valid: true });
  }
  return frames;
}

test('标准 10 次深蹲精确计数', () => {
  const opts = RepCounter.presetOpts('normal'); // minDepth = 0.70
  const frames = [];
  let t = 0;
  for (let i = 0; i < 10; i++) {
    frames.push(...makeSquatCycle(t, 2500, 0.9, 20));
    t += 2800;
  }
  const { st, events } = feedSeries(frames, opts);
  assert.equal(st.count, 10);
  assert.equal(st.partial, 0);
  assert.equal(events.filter(e => e.type === 'rep').length, 10);
});

test('半蹲（峰值 0.50 < 标准档 0.70）不计数且记为 partial', () => {
  const opts = RepCounter.presetOpts('normal');
  const frames = makeSquatCycle(0, 2200, 0.5, 18);
  const { st, events } = feedSeries(frames, opts);
  assert.equal(st.count, 0);
  assert.equal(st.partial, 1);
  assert.equal(events.filter(e => e.type === 'partial').length, 1);
});

test('阈值附近高频抖动（0.12 - 0.28）不误计', () => {
  const opts = RepCounter.presetOpts('normal');
  const frames = [];
  for (let i = 0; i < 60; i++) {
    frames.push({ t: i * 50, depth: i % 2 === 0 ? 0.12 : 0.28, trunkAngle: 15, valid: true });
  }
  const { st } = feedSeries(frames, opts);
  assert.equal(st.count, 0);
});

test('过快完成（300ms < 600ms）视为抖动不计数', () => {
  const opts = RepCounter.presetOpts('normal');
  const frames = makeSquatCycle(0, 300, 0.9, 20, 30);
  const { st } = feedSeries(frames, opts);
  assert.equal(st.count, 0);
});

test('中途短暂丢帧（<= 5 帧）沿用有效状态仍可计数；丢失 > 1s 进入 LOST', () => {
  const opts = RepCounter.presetOpts('normal');
  // 1) 底部丢 3 帧（150ms），正常计数
  const f1 = makeSquatCycle(0, 2400, 0.88, 20, 50);
  const mid = Math.floor(f1.length / 2);
  f1[mid] = { t: f1[mid].t, depth: 0, trunkAngle: 0, valid: false };
  f1[mid + 1] = { t: f1[mid + 1].t, depth: 0, trunkAngle: 0, valid: false };
  f1[mid + 2] = { t: f1[mid + 2].t, depth: 0, trunkAngle: 0, valid: false };
  const r1 = feedSeries(f1, opts);
  assert.equal(r1.st.count, 1);

  // 2) 连续丢失超过 2 秒且超过 12 帧进入 LOST
  const f2 = [{ t: 0, depth: 0.1, trunkAngle: 10, valid: true }];
  for (let t = 150; t <= 2300; t += 150) {
    f2.push({ t, depth: 0, trunkAngle: 0, valid: false });
  }
  const r2 = feedSeries(f2, opts);
  assert.equal(r2.st.phase, 'LOST');
  assert.ok(r2.events.some(e => e.type === 'lost'));
});

test('蹲到底部后短暂丢帧超过 2 秒再站起，仍保留 peak 正常计 +1', () => {
  const opts = RepCounter.presetOpts('normal');
  const frames = [
    { t: 0, depth: 0.1, trunkAngle: 10, valid: true },
    { t: 400, depth: 0.4, trunkAngle: 18, valid: true },
    { t: 900, depth: 0.85, trunkAngle: 22, valid: true }, // 进入 BOTTOM
  ];
  for (let t = 1050; t <= 3200; t += 150) {
    frames.push({ t, depth: 0, trunkAngle: 0, valid: false }); // 模拟蹲太低短暂丢帧
  }
  frames.push({ t: 3500, depth: 0.35, trunkAngle: 15, valid: true });
  frames.push({ t: 3900, depth: 0.08, trunkAngle: 10, valid: true }); // 起身完成
  const { st } = feedSeries(frames, opts);
  assert.equal(st.count, 1);
});

test('PoseFeatures 3D 膝角计算不受正拍 2D 透视畸变影响', () => {
  // 正对镜头深蹲：2D x/y 几乎垂直，但 3D z 轴膝盖前伸，真实夹角约 90°
  const wHip = { x: 0, y: 0, z: 0 };
  const wKnee = { x: 0, y: 0, z: -0.4 };
  const wAnkle = { x: 0, y: 0.4, z: -0.4 };
  const ang3d = PoseFeatures.angle3D(wHip, wKnee, wAnkle);
  assert.ok(Math.abs(ang3d - 90) < 0.5, `期望 90°，实际 ${ang3d}`);
});

test('脚踝被遮挡（vis=0.1）时自动切换躯干接管模式，不判出框且深度正常', () => {
  const mk = (x, y, v = 0.9) => ({ x, y, visibility: v });
  const lm = Array.from({ length: 33 }, () => mk(0, 0, 0));
  lm[11] = mk(0.45, 0.44, 0.9);
  lm[12] = mk(0.55, 0.44, 0.9);
  lm[23] = mk(0.46, 0.72, 0.9);
  lm[24] = mk(0.54, 0.72, 0.9);
  lm[25] = mk(0.45, 0.78, 0.8);
  lm[26] = mk(0.55, 0.78, 0.8);
  // 脚踝被遮挡
  lm[27] = mk(0.45, 0.98, 0.1);
  lm[28] = mk(0.55, 0.98, 0.1);
  const calib = { standHipY: 0.52, standShY: 0.24, torsoLen: 0.28 };
  const feat = PoseFeatures.extract(lm, 0.75, calib, null);
  assert.equal(feat.valid, true);
  assert.equal(feat.mode, 'torso');
  assert.ok(feat.depth >= 0.70, `期望躯干接管深度 >= 0.70，实际 ${feat.depth}`);
});

test('档位切换：峰值 0.60 宽松档计 1 次，标准档计 0 次', () => {
  const frames = makeSquatCycle(0, 2400, 0.60, 20);
  const loose = feedSeries(frames, RepCounter.presetOpts('loose'));
  const normal = feedSeries(frames, RepCounter.presetOpts('normal'));
  assert.equal(loose.st.count, 1);
  assert.equal(normal.st.count, 0);
});

test('动作质量评分：深度 0.9、下蹲 ~1.2s、躯干 20° 得分 >= 85', () => {
  const opts = RepCounter.presetOpts('normal');
  const frames = makeSquatCycle(0, 2400, 0.9, 20);
  const { events } = feedSeries(frames, opts);
  const rep = events.find(e => e.type === 'rep');
  assert.ok(rep, '应触发 rep 事件');
  assert.ok(rep.score >= 85, `期望得分 >= 85，实际 ${rep.score}`);
});

test('PoseFeatures 膝关节夹角计算准确', () => {
  // 垂直伸直 180°
  const straight = PoseFeatures.angle({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.8 }, 1);
  assert.ok(Math.abs(straight - 180) < 0.5);
  // 直角 90°
  const right = PoseFeatures.angle({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.5 }, 1);
  assert.ok(Math.abs(right - 90) < 0.5);
});

function feedPocket(samples, opts) {
  let st = PocketDetector.create();
  let reps = 0;
  for (const s of samples) {
    const res = PocketDetector.step(st, s, opts);
    st = res.st;
    if (res.rep) reps += 1;
  }
  return { st, reps };
}

function makeCalibSamples(g = 9.8, startT = 0, durMs = 700, stepMs = 50) {
  const arr = [];
  for (let t = startT; t <= startT + durMs; t += stepMs) {
    arr.push({ x: 0, y: g, z: 0, t });
  }
  return arr;
}

function makeTiltCycle(startT, peakDeg, downMs = 2000, holdMs = 1500, upMs = 2000, g = 9.8, stepMs = 50) {
  const arr = [];
  const total = downMs + holdMs + upMs;
  for (let dt = 0; dt <= total; dt += stepMs) {
    let deg = 0;
    if (dt < downMs) deg = peakDeg * (dt / downMs);
    else if (dt < downMs + holdMs) deg = peakDeg;
    else deg = peakDeg * (1 - (dt - downMs - holdMs) / upMs);
    const rad = deg * Math.PI / 180;
    arr.push({ x: 0, y: g * Math.cos(rad), z: g * Math.sin(rad), t: startT + dt });
  }
  return arr;
}

test('PocketDetector 裤兜倾角慢蹲（下蹲2s+停顿1.5s+起身2s）精确计数 3 次', () => {
  const opts = PocketDetector.presetOpts(2);
  const samples = [...makeCalibSamples(9.8, 0, 700)];
  let t = 800;
  for (let i = 0; i < 3; i++) {
    samples.push(...makeTiltCycle(t, 65, 2000, 1500, 2000, 9.8));
    t += 6300;
  }
  const { reps } = feedPocket(samples, opts);
  assert.equal(reps, 3);
});

test('PocketDetector 手持垂直深蹲（加速度先跌 -1.4 再升 +1.3 m/s²）精确计数 2 次', () => {
  const opts = PocketDetector.presetOpts(2);
  const samples = [...makeCalibSamples(9.8, 0, 700)];
  let t = 800;
  for (let i = 0; i < 2; i++) {
    for (let dt = 0; dt < 400; dt += 50) samples.push({ x: 0, y: 9.8 - 1.4, z: 0, t: t + dt });
    for (let dt = 400; dt < 800; dt += 50) samples.push({ x: 0, y: 9.8 + 1.3, z: 0, t: t + dt });
    for (let dt = 800; dt < 1500; dt += 50) samples.push({ x: 0, y: 9.8, z: 0, t: t + dt });
    t += 1600;
  }
  const { reps } = feedPocket(samples, opts);
  assert.equal(reps, 2);
});

test('PocketDetector 静态偏移机型（10.3 m/s²）校准后正常计数', () => {
  const opts = PocketDetector.presetOpts(2);
  const samples = [...makeCalibSamples(10.3, 0, 700)];
  samples.push(...makeTiltCycle(800, 60, 1500, 800, 1500, 10.3));
  for (let dt = 0; dt < 400; dt += 50) samples.push({ x: 0, y: 10.3 - 1.4, z: 0, t: 5400 + dt });
  for (let dt = 400; dt < 850; dt += 50) samples.push({ x: 0, y: 10.3 + 1.3, z: 0, t: 5400 + dt });
  const { st, reps } = feedPocket(samples, opts);
  assert.ok(st.baseMag > 10.1, `校准基准应接近 10.3，实际 ${st.baseMag}`);
  assert.equal(reps, 2);
});

test('PocketDetector 走路/手持微抖动（倾角 < 12°、加速度 ±0.5）不误计', () => {
  const opts = PocketDetector.presetOpts(2);
  const samples = [...makeCalibSamples(9.8, 0, 700)];
  for (let i = 0; i < 80; i++) {
    const t = 800 + i * 50;
    const deg = 10 * Math.sin(i * 0.45);
    const rad = deg * Math.PI / 180;
    const g = 9.8 + 0.5 * Math.sin(i * 0.9);
    samples.push({ x: 0, y: g * Math.cos(rad), z: g * Math.sin(rad), t });
  }
  const { reps } = feedPocket(samples, opts);
  assert.equal(reps, 0);
});

test('PocketDetector 灵敏度档位：30° 浅蹲在高灵敏度计数 1 次，在低灵敏度不计数', () => {
  const samples = [...makeCalibSamples(9.8, 0, 700)];
  samples.push(...makeTiltCycle(800, 30, 1200, 500, 1200, 9.8));
  const high = feedPocket(samples, PocketDetector.presetOpts(3));
  const low = feedPocket(samples, PocketDetector.presetOpts(1));
  assert.equal(high.reps, 1);
  assert.equal(low.reps, 0);
});

test('面对镜头防作弊：仅弯腰点头或原地单腿抬膝（重心未下蹲）不计数', () => {
  const mk = (x, y, z = 0, v = 0.92) => ({ x, y, z, visibility: v });
  const calib = { standHipY: 0.52, standShY: 0.24, torsoLen: 0.28 };

  // 1) 仅弯腰低头（肩下沉，但髋部未下蹲）
  const bowLm = Array.from({ length: 33 }, () => mk(0, 0, 0, 0));
  bowLm[11] = mk(0.45, 0.36); bowLm[12] = mk(0.55, 0.36);
  bowLm[23] = mk(0.46, 0.525); bowLm[24] = mk(0.54, 0.525);
  const bowFeat = PoseFeatures.extract(bowLm, 0.75, calib, null);
  assert.ok(bowFeat.depth < 0.15, `仅弯腰不应触发下蹲深度，实际 ${bowFeat.depth}`);

  // 2) 原地抬单腿（3D 膝角 95°，但肩髋未下沉）
  const liftLm = Array.from({ length: 33 }, () => mk(0, 0, 0, 0));
  liftLm[11] = mk(0.45, 0.245); liftLm[12] = mk(0.55, 0.245);
  liftLm[23] = mk(0.46, 0.525); liftLm[24] = mk(0.54, 0.525);
  liftLm[25] = mk(0.46, 0.62);  liftLm[26] = mk(0.54, 0.72);
  liftLm[27] = mk(0.46, 0.78);  liftLm[28] = mk(0.54, 0.92);
  const worldLm = Array.from({ length: 33 }, () => mk(0, 0, 0, 0));
  worldLm[23] = mk(0, 0, 0); worldLm[25] = mk(0, 0, -0.4); worldLm[27] = mk(0, 0.4, -0.37);
  worldLm[24] = mk(0, 0, 0); worldLm[26] = mk(0, 0.4, 0);   worldLm[28] = mk(0, 0.8, 0);
  const liftFeat = PoseFeatures.extract(liftLm, 0.75, calib, worldLm);
  assert.ok(liftFeat.depth < 0.15, `原地抬腿不应算作深蹲，实际 ${liftFeat.depth}`);
});

test('面对镜头完整蹲起动作：只蹲不起身计 0 次，真实蹲下并站起计 1 次', () => {
  const mk = (x, y, v = 0.92) => ({ x, y, visibility: v });
  const calib = { standHipY: 0.52, standShY: 0.24, torsoLen: 0.28 };
  const opts = RepCounter.presetOpts('normal');

  const frameAt = (dropRatio) => {
    const lm = Array.from({ length: 33 }, () => mk(0, 0, 0));
    const drop = dropRatio * 0.21;
    lm[11] = mk(0.45, 0.24 + drop); lm[12] = mk(0.55, 0.24 + drop);
    lm[23] = mk(0.46, 0.52 + drop); lm[24] = mk(0.54, 0.52 + drop);
    return PoseFeatures.extract(lm, 0.75, calib, null);
  };

  // 1) 只蹲到底部不起身 -> 0 次
  let stDownOnly = RepCounter.create(opts);
  for (let i = 0; i <= 20; i++) {
    const f = frameAt(i / 20);
    stDownOnly = RepCounter.step(stDownOnly, { t: i * 60, depth: f.depth, trunkAngle: f.trunkAngle, valid: f.valid }, opts).st;
  }
  assert.equal(stDownOnly.count, 0);

  // 2) 蹲下 + 站起 -> 1 次
  let stFull = RepCounter.create(opts);
  for (let i = 0; i <= 40; i++) {
    const ratio = i <= 20 ? (i / 20) : ((40 - i) / 20);
    const f = frameAt(ratio);
    stFull = RepCounter.step(stFull, { t: i * 50, depth: f.depth, trunkAngle: f.trunkAngle, valid: f.valid }, opts).st;
  }
  assert.equal(stFull.count, 1);
});
