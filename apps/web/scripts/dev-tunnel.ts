/**
 * `npm run dev:tunnel` – test the app on a real phone over HTTPS (the camera
 * needs a secure address). Starts the app (database, API, web) and a
 * Cloudflare quick tunnel to the web server, then prints the https address
 * and a QR code to scan with the phone.
 *
 * While it runs the site can be reached from the internet (login is still
 * required) – use demo data only. Ctrl+C stops everything.
 * One-time install: winget install -e --id Cloudflare.cloudflared
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { findTunnelUrl, tunnelBanner } from './tunnel.ts';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const WEB_PORT = 5173;
const isWindows = process.platform === 'win32';

/**
 * cloudflared from PATH, or from its usual install folders (a terminal opened
 * before the installation does not see the new PATH yet).
 */
function findCloudflared(): string | null {
  const candidates = [
    'cloudflared',
    ...(isWindows
      ? [
          join(process.env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', 'cloudflared', 'cloudflared.exe'),
          join(process.env.ProgramFiles ?? 'C:/Program Files', 'cloudflared', 'cloudflared.exe'),
          join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
        ]
      : []),
  ];
  return candidates.find((c) => (c === 'cloudflared' || existsSync(c)) && spawnSync(c, ['--version'], { encoding: 'utf8' }).status === 0) ?? null;
}

const cloudflared = findCloudflared();
if (!cloudflared) {
  console.error('');
  console.error('✖ cloudflared לא נמצא. התקנה חד-פעמית (בטרמינל של VS Code):');
  console.error('    winget install -e --id Cloudflare.cloudflared');
  console.error('  ואחרי ההתקנה סגרו ופתחו מחדש את הטרמינל, והריצו שוב: npm run dev:tunnel');
  console.error('');
  process.exit(1);
}

const children: ChildProcess[] = [];

/** Stops a child and everything it started (on Windows the whole process tree). */
function stop(child: ChildProcess) {
  if (child.exitCode !== null || !child.pid) return;
  if (isWindows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}
let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  console.log('\nעוצרים את השרתים ואת המנהרה…');
  children.forEach(stop);
  process.exit(code);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

// 1. The app (the database first – npm run dev does that), with the tunnel settings for Vite.
const app = spawn('npm', ['run', 'dev'], {
  cwd: root,
  stdio: 'inherit',
  shell: isWindows,
  env: { ...process.env, GALGALOOK_TUNNEL: '1' },
});
children.push(app);
app.on('exit', (code) => {
  if (!stopping) {
    console.error('✖ השרתים נעצרו.');
    stopAll(code ?? 1);
  }
});

// 2. The tunnel to the web server.
const tunnel = spawn(cloudflared, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${WEB_PORT}`], { cwd: root });
children.push(tunnel);
let shown = false;
let output = '';
const onOutput = (chunk: Buffer) => {
  if (shown) return;
  output += chunk.toString();
  const url = findTunnelUrl(output);
  if (!url) return;
  shown = true;
  void QRCode.toString(url, { type: 'terminal', small: true }).then((qr) => console.log(tunnelBanner(url, qr)));
};
tunnel.stdout?.on('data', onOutput);
tunnel.stderr?.on('data', onOutput);
tunnel.on('exit', (code) => {
  if (!stopping) {
    console.error('✖ המנהרה נסגרה' + (shown ? '.' : ' לפני שנוצרה כתובת. בדקו את החיבור לאינטרנט ונסו שוב.'));
    if (!shown) console.error(output.split('\n').slice(-8).join('\n'));
    stopAll(code ?? 1);
  }
});
