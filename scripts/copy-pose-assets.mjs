import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkgDir = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision');
const destDir = path.join(root, 'www', 'vendor', 'pose');
const destWasm = path.join(destDir, 'wasm');

if (!fs.existsSync(pkgDir)) {
  console.error('未找到 @mediapipe/tasks-vision，请先执行 npm install');
  process.exit(1);
}

fs.mkdirSync(destWasm, { recursive: true });

// 1. 复制 ESM 入口文件
const srcBundle = path.join(pkgDir, 'vision_bundle.mjs');
if (!fs.existsSync(srcBundle)) {
  console.error('未找到 vision_bundle.mjs:', srcBundle);
  process.exit(1);
}
fs.copyFileSync(srcBundle, path.join(destDir, 'vision_bundle.mjs'));

// 2. 复制 WASM 运行时目录
const srcWasm = path.join(pkgDir, 'wasm');
if (!fs.existsSync(srcWasm)) {
  console.error('未找到 wasm 目录:', srcWasm);
  process.exit(1);
}
const wasmFiles = fs.readdirSync(srcWasm);
for (const f of wasmFiles) {
  const from = path.join(srcWasm, f);
  if (fs.statSync(from).isFile()) {
    fs.copyFileSync(from, path.join(destWasm, f));
  }
}

// 3. 校验离线模型存在
const modelFile = path.join(destDir, 'pose_landmarker_lite.task');
if (!fs.existsSync(modelFile)) {
  console.error('缺少离线姿态模型文件:', modelFile);
  process.exit(1);
}

console.log('POSE_ASSETS_READY', {
  wasmCount: wasmFiles.length,
  modelBytes: fs.statSync(modelFile).size
});
