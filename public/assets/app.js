'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// Auto-detect Node.js (/api/...) vs PHP (api.php?action=...) backend
let API_MODE = 'node';
function apiUrl(route) {
  if (API_MODE === 'php') return '/api.php?action=' + encodeURIComponent(route);
  return '/api/' + route;
}

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast.t);
  showToast.t = setTimeout(() => { el.hidden = true; }, 2600);
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制 ' + label);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('已复制 ' + label);
  }
}

// Theme toggle
const savedTheme = localStorage.getItem('donghe_theme');
if (savedTheme === 'dark') document.documentElement.classList.add('dark');
$('#themeBtn')?.addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('donghe_theme', dark ? 'dark' : 'light');
});

// Interactive Preview Gallery
$('#previewTabs')?.addEventListener('click', e => {
  const btn = e.target.closest('button[data-img]');
  if (!btn) return;
  $$('#previewTabs button').forEach(b => b.classList.toggle('on', b === btn));
  $('#previewImg').src = '/assets/' + btn.dataset.img;
  $('#previewCap').textContent = btn.dataset.cap || '';
});

// Lightbox zoom
$('#previewImg')?.addEventListener('click', () => {
  $('#lightImg').src = $('#previewImg').src;
  $('#lightbox').hidden = false;
});
$('#lightbox')?.addEventListener('click', () => { $('#lightbox').hidden = true; });

// Copy buttons
let siteConfig = { qq: '', xianyu: '东禾OoO', githubUrl: '' };
$('#copyQqHero')?.addEventListener('click', () => copyText(siteConfig.qq, 'QQ 号 ' + siteConfig.qq));
$('#copyQqBtn')?.addEventListener('click', () => copyText(siteConfig.qq, 'QQ 号 ' + siteConfig.qq));
$('#copyXianyuBtn')?.addEventListener('click', () => copyText(siteConfig.xianyu, '闲鱼昵称 ' + siteConfig.xianyu));
$$('[data-copy-el]').forEach(btn => {
  btn.addEventListener('click', () => {
    const target = $('#' + btn.dataset.copyEl);
    if (target) copyText(target.textContent.trim(), 'SHA-256 校验值');
  });
});

// Fetch live download stats and public config
async function loadStats() {
  let data = null;
  try {
    const r = await fetch('/api/stats', { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
      API_MODE = 'node';
      data = await r.json();
    }
  } catch {}
  if (!data) {
    try {
      const r2 = await fetch('/api.php?action=stats', { cache: 'no-store' });
      if (r2.ok) {
        API_MODE = 'php';
        data = await r2.json();
      }
    } catch {}
  }
  if (!data) return;
  applyPublicData(data);
}

function applyPublicData(d) {
  const fmt = n => Number(n || 0).toLocaleString('zh-CN');
  const _td=$('#totalDownloads'); if(_td)_td.textContent = fmt(d.total);
  const _sd=$('#stripDownloads'); if(_sd)_sd.textContent = fmt(d.total);
  const _wd=$('#win64Downloads'); if(_wd)_wd.textContent = fmt(d.byFile?.win64 || 0);
  const _srcd=$('#srcDownloads'); if(_srcd)_srcd.textContent = fmt(d.byFile?.source || 0);

  if (d.version) {
    $('#heroVersion').textContent = `${d.version} 正式版 · Windows x64`;
    $('#dlVersion').textContent = d.version;
  }
  if (d.githubUrl) {
    siteConfig.githubUrl = d.githubUrl;
    ['#navGithub', '#heroGithubBtn', '#contactGithubBtn', '#footGithub'].forEach(sel => {
      const el = $(sel);
      if (el) el.href = d.githubUrl;
    });
  }
  if (d.qq) {
    siteConfig.qq = d.qq;
    $$('.qqNum').forEach(el => { el.textContent = d.qq; });
    if ($('#openQqBtn')) $('#openQqBtn').href = `tencent://message/?uin=${encodeURIComponent(d.qq)}&Site=donghe&Menu=yes`;
  }
  if (d.xianyu) {
    siteConfig.xianyu = d.xianyu;
    if ($('#xianyuName')) $('#xianyuName').textContent = d.xianyu;
  }
  if (d.files?.win64) {
    $('#win64Name').textContent = d.files.win64.filename;
    $('#win64Size').textContent = d.files.win64.sizeText;
    $('#heroFileSize').textContent = d.files.win64.sizeText;
    $('#win64Sha').textContent = d.files.win64.sha256;
  }
  if (d.files?.source) {
    $('#srcName').textContent = d.files.source.filename;
    $('#srcSize').textContent = d.files.source.sizeText;
    $('#srcSha').textContent = d.files.source.sha256;
  }
  const winUrl = API_MODE === 'php' ? '/api.php?action=download&id=win64' : '/api/download/win64';
  const srcUrl = API_MODE === 'php' ? '/api.php?action=download&id=source' : '/api/download/source';
  $('#dlWin64Btn').href = winUrl;
  $('#heroDownloadBtn').href = winUrl;
  $('#dlSrcBtn').href = srcUrl;
}

// Refresh download counter shortly after clicking download
['#dlWin64Btn', '#heroDownloadBtn', '#dlSrcBtn'].forEach(sel => {
  $(sel)?.addEventListener('click', () => {
    showToast('正在准备下载，计数已自动统计…');
    setTimeout(loadStats, 1600);
  });
});

loadStats();
