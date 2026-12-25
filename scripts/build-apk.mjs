import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const distDir = path.join(root, 'dist');
const isWin = process.platform === 'win32';

const env = { ...process.env };
if (!env.ANDROID_HOME && fs.existsSync('E:\\Android\\Sdk')) {
  env.ANDROID_HOME = 'E:\\Android\\Sdk';
  env.ANDROID_SDK_ROOT = 'E:\\Android\\Sdk';
}
if (!env.JAVA_HOME && fs.existsSync('D:\\config\\jdk\\jbr-17.0.14')) {
  env.JAVA_HOME = 'D:\\config\\jdk\\jbr-17.0.14';
}

if (!env.GRADLE_USER_HOME && fs.existsSync('E:\\Android')) {
  env.GRADLE_USER_HOME = 'E:\\Android\\.gradle';
}

function run(cmd, cwd = root) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd, env, stdio: 'inherit' });
}

function patchManifest() {
  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) return;
  let xml = fs.readFileSync(manifestPath, 'utf8');
  const perms = [
    'android.permission.VIBRATE',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.CAMERA'
  ];
  for (const p of perms) {
    if (!xml.includes(p)) {
      xml = xml.replace(
        '<uses-permission android:name="android.permission.INTERNET" />',
        `<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="${p}" />`
      );
    }
  }
  if (!xml.includes('android.hardware.camera')) {
    xml = xml.replace(
      '<uses-permission android:name="android.permission.CAMERA" />',
      '<uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />'
    );
  }
  if (!xml.includes('android:screenOrientation=')) {
    xml = xml.replace('<activity', '<activity android:screenOrientation="portrait"');
  }
  fs.writeFileSync(manifestPath, xml, 'utf8');
}

function patchGradleMirrors() {
  // 1. 优先使用 E 盘本地缓存的 Gradle 压缩包，否则使用华为云国内镜像
  const wrapProp = path.join(androidDir, 'gradle', 'wrapper', 'gradle-wrapper.properties');
  if (fs.existsSync(wrapProp)) {
    let txt = fs.readFileSync(wrapProp, 'utf8');
    const localZip = 'E:\\Android\\gradle-8.2.1-all.zip';
    const targetUrl = fs.existsSync(localZip)
      ? 'file\\:///E:/Android/gradle-8.2.1-all.zip'
      : 'https\\://repo.huaweicloud.com/gradle/gradle-8.2.1-all.zip';
    txt = txt.replace(/^distributionUrl=.*$/m, `distributionUrl=${targetUrl}`);
    fs.writeFileSync(wrapProp, txt, 'utf8');
  }
  // 2. 在 repositories 中追加阿里云国内 Maven 镜像
  const rootGradle = path.join(androidDir, 'build.gradle');
  if (fs.existsSync(rootGradle)) {
    let txt = fs.readFileSync(rootGradle, 'utf8');
    if (!txt.includes('maven.aliyun.com')) {
      const mirrors = [
        "        maven { url 'https://maven.aliyun.com/repository/google' }",
        "        maven { url 'https://maven.aliyun.com/repository/public' }"
      ].join('\n');
      txt = txt.replace(/repositories\s*\{/g, `repositories {\n${mirrors}`);
      fs.writeFileSync(rootGradle, txt, 'utf8');
    }
  }
}

// 1. 准备 MediaPipe 运行时并执行单元测试
run('npm run pose:assets');
run('npm test');

// 2. 首次初始化 android 目录、权限与定制图标
const firstInit = !fs.existsSync(androidDir);
if (firstInit) {
  run('npx cap add android');
}
patchManifest();
patchGradleMirrors();
if (fs.existsSync(path.join(root, 'resources', 'icon.png'))) {
  run('npx --yes @capacitor/assets generate --android --iconBackgroundColor "#050605" --splashBackgroundColor "#050605" --assetPath resources');
}

// 3. 同步最新 Web 资源到 Android 工程
run('npx cap sync android');

// 4. 自动检测代理参数供 Gradle 使用
const proxyArgs = [];
const proxyUrl = env.HTTPS_PROXY || env.HTTP_PROXY || '';
const m = proxyUrl.match(/^https?:\/\/([^:\/]+):(\d+)/);
if (m) {
  proxyArgs.push(
    `-Dhttp.proxyHost=${m[1]}`, `-Dhttp.proxyPort=${m[2]}`,
    `-Dhttps.proxyHost=${m[1]}`, `-Dhttps.proxyPort=${m[2]}`
  );
}

// 5. 本地编译 Debug APK
const gradlew = isWin ? 'gradlew.bat' : './gradlew';
run(`${gradlew} assembleDebug --no-daemon ${proxyArgs.join(' ')}`, androidDir);

// 6. 复制到 dist/app-debug.apk
const apkSrc = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
fs.mkdirSync(distDir, { recursive: true });
const apkDest = path.join(distDir, 'app-debug.apk');
fs.copyFileSync(apkSrc, apkDest);
const sizeMB = (fs.statSync(apkDest).size / (1024 * 1024)).toFixed(2);
console.log(`\nLOCAL_APK_BUILT: ${apkDest} (${sizeMB} MB)`);
