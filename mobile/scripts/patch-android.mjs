import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileDir, '..');
const androidDir = path.join(mobileDir, 'android');
const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
const assetsResDir = path.join(mobileDir, 'assets', 'android-res');
const signingKeystoreSrc = path.join(mobileDir, 'signing', 'debug.keystore');

if (!fs.existsSync(androidDir)) {
  console.error('[patch-android] mobile/android does not exist. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Enable LAN HTTP cleartext relay in AndroidManifest.xml (Android 9+)
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  const xml = fs.readFileSync(manifestPath, 'utf-8');
  if (!xml.includes('android:usesCleartextTraffic')) {
    const patched = xml.replace(
      '<application',
      '<application android:usesCleartextTraffic="true"'
    );
    fs.writeFileSync(manifestPath, patched, 'utf-8');
  }
}

// 2. Replace default Capacitor launcher icons & splash screens with ge-fēra brand assets
if (fs.existsSync(assetsResDir) && fs.existsSync(resDir)) {
  // Remove Capacitor's default blue vector icon drawables to avoid duplicate resource names
  for (const stale of [
    path.join(resDir, 'drawable', 'ic_launcher_background.xml'),
    path.join(resDir, 'drawable-v24', 'ic_launcher_foreground.xml'),
  ]) {
    if (fs.existsSync(stale)) fs.rmSync(stale, { force: true });
  }

  // Copy all mipmap-* density icon PNGs
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    const srcDir = path.join(assetsResDir, `mipmap-${density}`);
    const dstDir = path.join(resDir, `mipmap-${density}`);
    if (!fs.existsSync(srcDir)) continue;
    fs.mkdirSync(dstDir, { recursive: true });
    for (const file of fs.readdirSync(srcDir)) {
      if (file.endsWith('.png')) {
        fs.copyFileSync(path.join(srcDir, file), path.join(dstDir, file));
      }
    }
  }

  // Write warm-paper adaptive icon background color (unique name avoids any conflict with template colors.xml)
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'gf_launcher_bg.xml'),
    [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<resources>',
      '    <color name="gf_launcher_bg">#FAF6F2</color>',
      '</resources>',
      '',
    ].join('\n'),
    'utf-8'
  );

  const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpiDir, { recursive: true });
  const adaptiveXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <background android:drawable="@color/gf_launcher_bg" />',
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />',
    '</adaptive-icon>',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf-8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf-8');

  // Replace Capacitor default blue splash across drawable & drawable-port-*/drawable-land-*
  const portSplash = path.join(assetsResDir, 'drawable', 'splash.png');
  const landSplash = path.join(assetsResDir, 'drawable-land', 'splash.png');
  if (fs.existsSync(portSplash)) {
    for (const entry of fs.readdirSync(resDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name === 'drawable' || entry.name.startsWith('drawable-port')) {
        const target = path.join(resDir, entry.name, 'splash.png');
        if (entry.name === 'drawable' || fs.existsSync(target)) {
          fs.copyFileSync(portSplash, target);
        }
      } else if (entry.name.startsWith('drawable-land') && fs.existsSync(landSplash)) {
        const target = path.join(resDir, entry.name, 'splash.png');
        if (fs.existsSync(target)) {
          fs.copyFileSync(landSplash, target);
        }
      }
    }
  }
}

// 3. Configure deterministic signing keystore + monotonic versionCode for seamless in-place APK upgrades
const appBuildGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(appBuildGradlePath)) {
  let gradle = fs.readFileSync(appBuildGradlePath, 'utf-8');

  // Sync versionName from root package.json and bump versionCode monotonically in CI
  let versionName = '0.4.3';
  try {
    const rootPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8'));
    if (typeof rootPkg.version === 'string' && rootPkg.version.trim()) {
      versionName = rootPkg.version.trim();
    }
  } catch {
    // fallback to default versionName
  }
  const runNum = Number.parseInt(process.env.GITHUB_RUN_NUMBER ?? '', 10);
  const versionCode = Number.isFinite(runNum) && runNum > 0 ? 100 + runNum : 101;

  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  if (fs.existsSync(signingKeystoreSrc)) {
    const copiedKeystore = path.join(androidDir, 'app', 'gefera-debug.keystore');
    fs.copyFileSync(signingKeystoreSrc, copiedKeystore);

    if (!gradle.includes('gefera-debug.keystore')) {
      const signingBlock = [
        '    signingConfigs {',
        '        debug {',
        "            storeFile file('gefera-debug.keystore')",
        "            storePassword System.getenv('ANDROID_STORE_PASSWORD') ?: 'android'",
        "            keyAlias System.getenv('ANDROID_KEY_ALIAS') ?: 'androiddebugkey'",
        "            keyPassword System.getenv('ANDROID_KEY_PASSWORD') ?: 'android'",
        '        }',
        '    }',
        '',
        '    buildTypes {',
      ].join('\n');
      gradle = gradle.replace(/\n\s*buildTypes\s*\{/, `\n${signingBlock}`);
    }
  }

  fs.writeFileSync(appBuildGradlePath, gradle, 'utf-8');
  console.log(
    `[patch-android] Configured persistent signing keystore & versionCode=${versionCode}, versionName=${versionName}.`
  );
}

console.log('[patch-android] Applied LAN cleartext config, ge-fēra adaptive launcher icons, splash screens, and signing.');
