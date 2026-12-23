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

const sandbox = {
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  Math
};
vm.createContext(sandbox);
vm.runInContext(code.slice(sIdx, eIdx) + '\nglobalThis.EXPORTS = { PoseFeatures, RepCounter };', sandbox);
const { PoseFeatures, RepCounter } = sandbox.EXPORTS;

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

  // 2) 连续丢失超过 1 秒进入 LOST
  const f2 = [{ t: 0, depth: 0.1, trunkAngle: 10, valid: true }];
  for (let t = 100; t <= 1300; t += 100) {
    f2.push({ t, depth: 0, trunkAngle: 0, valid: false });
  }
  const r2 = feedSeries(f2, opts);
  assert.equal(r2.st.phase, 'LOST');
  assert.ok(r2.events.some(e => e.type === 'lost'));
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
