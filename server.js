'use strict';
// Zero-dependency Node.js server for donghe official website + persistent download counter + admin dashboard.
// Run: node server.js   (or PORT=8080 node server.js)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DOWNLOADS_DIR = path.join(ROOT, 'downloads');
const DATA_DIR = path.join(ROOT, 'data');
const CONFIG_FILE = path.join(ROOT, 'config.json');
const STATS_FILE = path.join(DATA_DIR, 'stats.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.zip': 'application/zip'
};

function readConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
}
function writeConfig(cfg) {
  const tmp = CONFIG_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
  fs.renameSync(tmp, CONFIG_FILE);
}
function readStats() {
  if (!fs.existsSync(STATS_FILE)) {
    return { total: 0, byFile: { win64: 0, source: 0 }, byDay: {}, uniqueHashes: [], recent: [] };
  }
  try { return JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')); }
  catch { return { total: 0, byFile: { win64: 0, source: 0 }, byDay: {}, uniqueHashes: [], recent: [] }; }
}
function writeStats(st) {
  const tmp = STATS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(st, null, 2), 'utf8');
  fs.renameSync(tmp, STATS_FILE);
}

function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function clientIp(req) {
  const fwd = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = fwd || req.socket.remoteAddress || '0.0.0.0';
  return raw.replace(/^::ffff:/, '');
}
function maskIp(ip) {
  if (ip.includes('.')) {
    const p = ip.split('.');
    return p.length === 4 ? `${p[0]}.${p[1]}.*.*` : ip;
  }
  return ip.slice(0, 10) + '::*';
}
function detectOs(ua = '') {
  if (/Windows NT 10|Windows NT 11/i.test(ua)) return 'Windows 10/11';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad/i.test(ua)) return 'iOS';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return '其他设备';
}
function checkAdmin(req, cfg) {
  const got = Buffer.from(String(req.headers['x-admin-password'] || ''));
  const exp = Buffer.from(String(cfg.adminPassword || ''));
  return got.length > 0 && got.length === exp.length && crypto.timingSafeEqual(got, exp);
}
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function recordDownload(req, id) {
  const st = readStats();
  const now = new Date();
  const day = todayKey(now);
  const ip = clientIp(req);
  const ipHash = crypto.createHash('sha256').update('donghe:' + ip).digest('hex').slice(0, 16);
  st.total = (st.total || 0) + 1;
  st.byFile = st.byFile || {};
  st.byFile[id] = (st.byFile[id] || 0) + 1;
  st.byDay = st.byDay || {};
  st.byDay[day] = (st.byDay[day] || 0) + 1;
  st.uniqueHashes = st.uniqueHashes || [];
  if (!st.uniqueHashes.includes(ipHash)) {
    st.uniqueHashes.push(ipHash);
    if (st.uniqueHashes.length > 100000) st.uniqueHashes.shift();
  }
  st.recent = st.recent || [];
  st.recent.unshift({
    time: `${day} ${now.toTimeString().slice(0, 8)}`,
    file: id === 'win64' ? 'Windows x64 正式版' : '完整源码包',
    maskedIp: maskIp(ip),
    os: detectOs(req.headers['user-agent'] || ''),
    referer: String(req.headers.referer || '').slice(0, 120)
  });
  st.recent = st.recent.slice(0, 100);
  writeStats(st);
  return st;
}

function buildDaily14(byDay = {}) {
  const arr = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const k = todayKey(d);
    arr.push({ date: k, count: byDay[k] || 0 });
  }
  return arr;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => { data += chunk; if (data.length > 65536) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { reject(new Error('JSON 格式错误')); } });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(u.pathname);

    // Public stats + public site config
    if (req.method === 'GET' && pathname === '/api/stats') {
      const cfg = readConfig();
      const st = readStats();
      return json(res, 200, {
        total: st.total || 0,
        byFile: st.byFile || {},
        version: cfg.version,
        releaseDate: cfg.releaseDate,
        githubUrl: cfg.githubUrl,
        qq: cfg.qq,
        xianyu: cfg.xianyu,
        files: cfg.files
      });
    }

    // Tracked download endpoint
    if (req.method === 'GET' && pathname.startsWith('/api/download/')) {
      const id = pathname.slice('/api/download/'.length);
      const cfg = readConfig();
      const meta = cfg.files && cfg.files[id];
      if (!meta) return json(res, 404, { error: '未知的下载包标识' });
      recordDownload(req, id);

      if (meta.externalUrl && /^https?:\/\//i.test(meta.externalUrl)) {
        res.writeHead(302, { Location: meta.externalUrl, 'Cache-Control': 'no-store' });
        return res.end();
      }
      const localPath = path.join(DOWNLOADS_DIR, path.basename(meta.filename));
      if (!fs.existsSync(localPath)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;max-width:560px;margin:60px auto;padding:0 20px;line-height:1.8">
          <h2>下载文件尚未上传至服务器</h2>
          <p>本次下载次数已记录成功。请站长完成以下任一步骤即可正常下载：</p>
          <ol>
            <li>将 <code>${meta.filename}</code> 上传到服务器网站目录的 <code>downloads/</code> 文件夹中；</li>
            <li>或者登录 <a href="/admin.html">下载统计后台</a>，直接填写 GitHub Release 直链（省服务器带宽）。</li>
          </ol>
          <p><a href="/">← 返回官网</a></p></body>`);
      }
      const stat = fs.statSync(localPath);
      const range = req.headers.range;
      const disp = `attachment; filename*=UTF-8''${encodeURIComponent(meta.filename)}`;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (m) {
          const start = m[1] ? parseInt(m[1], 10) : 0;
          const end = m[2] ? Math.min(parseInt(m[2], 10), stat.size - 1) : stat.size - 1;
          if (start <= end && start < stat.size) {
            res.writeHead(206, {
              'Content-Type': 'application/zip',
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': end - start + 1,
              'Content-Disposition': disp
            });
            return fs.createReadStream(localPath, { start, end }).pipe(res);
          }
        }
      }
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': stat.size,
        'Accept-Ranges': 'bytes',
        'Content-Disposition': disp
      });
      return fs.createReadStream(localPath).pipe(res);
    }

    // Admin stats endpoint
    if (req.method === 'GET' && pathname === '/api/admin/stats') {
      const cfg = readConfig();
      if (!checkAdmin(req, cfg)) return json(res, 401, { error: '后台密码错误' });
      const st = readStats();
      const daily14 = buildDaily14(st.byDay);
      const last7Days = daily14.slice(-7).reduce((a, x) => a + x.count, 0);
      const safeCfg = { ...cfg };
      delete safeCfg.adminPassword;
      return json(res, 200, {
        total: st.total || 0,
        today: (st.byDay && st.byDay[todayKey()]) || 0,
        last7Days,
        uniqueIps: (st.uniqueHashes || []).length,
        byFile: st.byFile || {},
        daily14,
        recent: st.recent || [],
        config: safeCfg
      });
    }

    // Admin config update
    if (req.method === 'POST' && pathname === '/api/admin/config') {
      const cfg = readConfig();
      if (!checkAdmin(req, cfg)) return json(res, 401, { error: '后台密码错误' });
      const body = await readBody(req);
      if (body.version) cfg.version = String(body.version).slice(0, 32);
      if (body.qq) cfg.qq = String(body.qq).slice(0, 32);
      if (body.xianyu) cfg.xianyu = String(body.xianyu).slice(0, 40);
      if (typeof body.githubUrl === 'string' && (!body.githubUrl || /^https?:\/\//i.test(body.githubUrl))) cfg.githubUrl = body.githubUrl.slice(0, 260);
      if (typeof body.win64ExternalUrl === 'string' && (!body.win64ExternalUrl || /^https?:\/\//i.test(body.win64ExternalUrl))) cfg.files.win64.externalUrl = body.win64ExternalUrl.slice(0, 500);
      if (typeof body.srcExternalUrl === 'string' && (!body.srcExternalUrl || /^https?:\/\//i.test(body.srcExternalUrl))) cfg.files.source.externalUrl = body.srcExternalUrl.slice(0, 500);
      if (body.newPassword && String(body.newPassword).length >= 6) cfg.adminPassword = String(body.newPassword).slice(0, 128);
      writeConfig(cfg);
      return json(res, 200, { ok: true });
    }

    // Static file serving from public/
    const rel = pathname === '/' ? '/index.html' : pathname;
    const filePath = path.resolve(PUBLIC_DIR, '.' + rel);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 Not Found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    json(res, 500, { error: err.message || 'Server error' });
  }
});

const PORT = Number(process.env.PORT || readConfig().port || 3000);
server.listen(PORT, '0.0.0.0', () => {
  console.log(`donghe official website running at http://127.0.0.1:${PORT}`);
  console.log(`Admin stats dashboard: http://127.0.0.1:${PORT}/admin.html`);
});
