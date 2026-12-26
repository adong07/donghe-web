'use strict';
// Zero-dependency Node.js server for donghe official website + private download analytics.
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
  const exp = Buffer.from(String(process.env.ADMIN_PASSWORD || cfg.adminPassword || ''));
  return got.length > 0 && got.length === exp.length && crypto.timingSafeEqual(got, exp);
}
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function sanitizePublicFiles(files = {}) {
  const out = {};
  for (const [k, v] of Object.entries(files)) {
    if (!v) continue;
    out[k] = {
      label: v.label || '',
      filename: v.filename || '',
      sizeText: v.sizeText || '',
      sha256: v.sha256 || ''
    };
  }
  return out;
}

function resolveLocalDownload(id, meta) {
  const candidates = [path.basename(meta.filename || '')];
  if (id === 'source') {
    candidates.push('donghe-source-v1.7.0.zip', 'donghe-源码.zip');
  }
  for (const name of candidates) {
    if (!name) continue;
    const p = path.join(DOWNLOADS_DIR, name);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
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

    // Public site metadata ONLY — download counts are NEVER exposed publicly!
    if (req.method === 'GET' && (pathname === '/api/public' || pathname === '/api/stats')) {
      const cfg = readConfig();
      return json(res, 200, {
        version: cfg.version,
        releaseDate: cfg.releaseDate,
        githubUrl: cfg.githubUrl,
        qq: cfg.qq || '',
        xianyu: cfg.xianyu || '',
        files: sanitizePublicFiles(cfg.files)
      });
    }

    // Tracked download endpoint: records silently, prefers local downloads/ file, falls back to externalUrl
    if (req.method === 'GET' && pathname.startsWith('/api/download/')) {
      const id = pathname.slice('/api/download/'.length);
      const cfg = readConfig();
      const meta = cfg.files && cfg.files[id];
      if (!meta) return json(res, 404, { error: '未知的下载包标识' });
      recordDownload(req, id);

      const localPath = resolveLocalDownload(id, meta);
      if (localPath) {
        const stat = fs.statSync(localPath);
        const range = req.headers.range;
        const downloadName = path.basename(meta.filename || localPath);
        const disp = `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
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

      if (meta.externalUrl && /^https?:\/\//i.test(meta.externalUrl)) {
        res.writeHead(302, { Location: meta.externalUrl, 'Cache-Control': 'no-store' });
        return res.end();
      }

      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;max-width:520px;margin:70px auto;padding:0 20px;line-height:1.8;color:#1b353c">
        <h2>下载资源暂时不可用</h2>
        <p>请稍后再试，或前往 GitHub Releases 页面直接获取最新版本。</p>
        <p><a href="/">← 返回官网首页</a></p></body>`);
    }

    // Admin-only download stats endpoint (password required)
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
        localFiles: {
          win64: Boolean(resolveLocalDownload('win64', cfg.files?.win64 || {})),
          source: Boolean(resolveLocalDownload('source', cfg.files?.source || {}))
        },
        config: safeCfg
      });
    }

    // Admin config update
    if (req.method === 'POST' && pathname === '/api/admin/config') {
      const cfg = readConfig();
      if (!checkAdmin(req, cfg)) return json(res, 401, { error: '后台密码错误' });
      const body = await readBody(req);
      if (body.version) cfg.version = String(body.version).slice(0, 32);
      if (typeof body.qq === 'string') cfg.qq = body.qq.trim().slice(0, 32);
      if (typeof body.xianyu === 'string') cfg.xianyu = body.xianyu.trim().slice(0, 40);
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
  console.log(`Private admin dashboard: http://127.0.0.1:${PORT}/admin.html`);
});
