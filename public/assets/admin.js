'use strict';
const $ = s => document.querySelector(s);
let API_MODE = 'node';
let adminPass = sessionStorage.getItem('donghe_admin_pass') || '';

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(showToast.t);
  showToast.t = setTimeout(() => { el.hidden = true; }, 2600);
}

// Q弹 click physics
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.jelly');
  if (!el) return;
  const cls = el.classList.contains('bubbleCard') ? 'is-card-boing' : 'is-boing';
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  clearTimeout(el._boingTimer);
  el._boingTimer = setTimeout(() => el.classList.remove(cls), 620);
});

if (localStorage.getItem('donghe_theme') === 'dark') document.documentElement.classList.add('dark');
$('#themeBtn')?.addEventListener('click', () => {
  const d = document.documentElement.classList.toggle('dark');
  localStorage.setItem('donghe_theme', d ? 'dark' : 'light');
});

async function detectApi() {
  try {
    const r = await fetch('/api/public', { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) { API_MODE = 'node'; return; }
  } catch {}
  API_MODE = 'php';
}

async function adminReq(route, method = 'GET', body = null) {
  const url = API_MODE === 'php' ? '/api.php?action=' + encodeURIComponent(route) : '/api/' + route;
  const headers = { 'X-Admin-Password': adminPass };
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || ('请求失败 HTTP ' + r.status));
  return data;
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderDashboard(d) {
  const fmt = n => Number(n || 0).toLocaleString('zh-CN');
  $('#kTotal').textContent = fmt(d.total);
  $('#kToday').textContent = fmt(d.today);
  $('#k7d').textContent = fmt(d.last7Days);
  $('#kUnique').textContent = fmt(d.uniqueIps);
  $('#kWin64').textContent = fmt(d.byFile?.win64 || 0);
  $('#kSource').textContent = fmt(d.byFile?.source || 0);
  $('#lastRefresh').textContent = '最近刷新：' + new Date().toLocaleTimeString('zh-CN');

  // Hosting mode indicator pills
  if (d.localFiles && $('#fileStatusRow')) {
    const wMode = d.localFiles.win64 ? '正式版：服务器本地直链' : '正式版：GitHub 外链跳转';
    const sMode = d.localFiles.source ? '源码包：服务器本地直链' : '源码包：GitHub 外链跳转';
    $('#fileStatusRow').innerHTML = `
      <span class="bubblePill accent"><i class="pulseDot"></i>${esc(wMode)}</span>
      <span class="bubblePill">${esc(sMode)}</span>
      <span class="bubblePill">公开页隐藏统计：已开启</span>
    `;
  }

  // 14-day chart
  const series = d.daily14 || [];
  const maxVal = Math.max(1, ...series.map(x => x.count));
  $('#chartBox').innerHTML = series.map(x => {
    const h = Math.max(8, Math.round((x.count / maxVal) * 138));
    return `<div class="barCol" title="${esc(x.date)}：${x.count} 次"><span class="barVal">${x.count}</span><div class="bar" style="height:${h}px"></div><span class="barLbl">${esc(x.date.slice(5))}</span></div>`;
  }).join('');

  // Recent rows
  const rows = d.recent || [];
  $('#recentBody').innerHTML = rows.length
    ? rows.map(r => `<tr><td>${esc(r.time)}</td><td><b>${esc(r.file)}</b></td><td><code>${esc(r.maskedIp)}</code></td><td>${esc(r.os)}</td><td>${esc(r.referer || '直接访问')}</td></tr>`).join('')
    : '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:26px">暂无下载记录，去官网点击一次下载即可在此私密查看实时统计！</td></tr>';

  // Config form
  if (d.config) {
    $('#cVersion').value = d.config.version || '';
    $('#cQq').value = d.config.qq || '';
    $('#cGithub').value = d.config.githubUrl || '';
    $('#cXianyu').value = d.config.xianyu || '';
    $('#cWinUrl').value = d.config.files?.win64?.externalUrl || '';
    $('#cSrcUrl').value = d.config.files?.source?.externalUrl || '';
    $('#cNewPass').value = '';
  }
}

async function loadDashboard() {
  const data = await adminReq('admin/stats');
  $('#loginView').hidden = true;
  $('#dashView').hidden = false;
  $('#logoutBtn').hidden = false;
  renderDashboard(data);
}

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  adminPass = $('#passInput').value;
  try {
    await detectApi();
    await loadDashboard();
    sessionStorage.setItem('donghe_admin_pass', adminPass);
    showToast('验证通过，已进入私密后台');
  } catch (err) {
    adminPass = '';
    showToast(err.message || '密码错误');
  }
});

$('#logoutBtn').addEventListener('click', () => {
  adminPass = '';
  sessionStorage.removeItem('donghe_admin_pass');
  $('#dashView').hidden = true;
  $('#logoutBtn').hidden = true;
  $('#loginView').hidden = false;
  $('#passInput').value = '';
});

$('#refreshBtn').addEventListener('click', () => loadDashboard().then(() => showToast('数据已刷新')).catch(e => showToast(e.message)));

$('#exportCsvBtn').addEventListener('click', async () => {
  try {
    const data = await adminReq('admin/stats');
    const lines = ['时间,文件,访客IP(脱敏),系统环境,来源'];
    for (const r of (data.recent || [])) {
      lines.push([r.time, r.file, r.maskedIp, r.os, r.referer || ''].map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'donghe-downloads-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    showToast('已导出 CSV');
  } catch (e) { showToast(e.message); }
});

$('#cfgForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const payload = {
      version: $('#cVersion').value.trim(),
      qq: $('#cQq').value.trim(),
      githubUrl: $('#cGithub').value.trim(),
      xianyu: $('#cXianyu').value.trim(),
      win64ExternalUrl: $('#cWinUrl').value.trim(),
      srcExternalUrl: $('#cSrcUrl').value.trim(),
      newPassword: $('#cNewPass').value
    };
    await adminReq('admin/config', 'POST', payload);
    if (payload.newPassword) {
      adminPass = payload.newPassword;
      sessionStorage.setItem('donghe_admin_pass', adminPass);
    }
    showToast('站点配置已保存生效');
    await loadDashboard();
  } catch (err) { showToast(err.message); }
});

(async () => {
  await detectApi();
  if (adminPass) {
    try { await loadDashboard(); } catch { sessionStorage.removeItem('donghe_admin_pass'); adminPass = ''; }
  }
})();
