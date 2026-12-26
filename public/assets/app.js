'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

let API_MODE = 'node';
let siteConfig = { qq: '201880645', xianyu: '东禾OoO', githubUrl: 'https://github.com/adong07/DongheToolbox' };

/* ==========================================================================
   Toast Notification (Q弹 Bubble)
   ========================================================================== */
function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(showToast.t);
  showToast.t = setTimeout(() => { el.hidden = true; }, 2400);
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

/* ==========================================================================
   Dynamic Q弹 (Jelly Spring) Click Physics + Card Gloss Tracking
   ========================================================================== */
function triggerBoing(el) {
  if (!el) return;
  const cls = el.classList.contains('bubbleCard') ? 'is-card-boing' : 'is-boing';
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  clearTimeout(el._boingTimer);
  el._boingTimer = setTimeout(() => el.classList.remove(cls), 620);
}

document.addEventListener('pointerdown', e => {
  const target = e.target.closest('.jelly');
  if (target) triggerBoing(target);
});

// Cursor-tracking specular highlight on bubble cards
$$('.bubbleCard').forEach(card => {
  card.addEventListener('pointermove', e => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
});

// Staggered spring scroll-reveal ONLY for elements currently below the viewport
const revealEls = $$('.reveal');
if ('IntersectionObserver' in window) {
  const vh = window.innerHeight || 900;
  const io = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (en.isIntersecting) {
        en.target.classList.add('in');
        io.unobserve(en.target);
      }
    }
  }, { threshold: 0.05, rootMargin: '0px 0px -16px 0px' });
  revealEls.forEach(el => {
    const rect = el.getBoundingClientRect();
    if (rect.top > vh * 0.94) {
      el.classList.add('pending');
      io.observe(el);
    }
  });
}

/* ==========================================================================
   Theme Toggle
   ========================================================================== */
const savedTheme = localStorage.getItem('donghe_theme');
if (savedTheme === 'dark') document.documentElement.classList.add('dark');
$('#themeBtn')?.addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('donghe_theme', dark ? 'dark' : 'light');
  showToast(dark ? '已切换深海夜光气泡主题' : '已切换晴空水晶气泡主题');
});

/* ==========================================================================
   Interactive Bubble Showcase Gallery + Lightbox
   ========================================================================== */
$('#previewTabs')?.addEventListener('click', e => {
  const btn = e.target.closest('button[data-img]');
  if (!btn) return;
  $$('#previewTabs button').forEach(b => b.classList.toggle('on', b === btn));
  const img = $('#previewImg');
  img.classList.remove('img-pop');
  void img.offsetWidth;
  img.src = '/assets/' + btn.dataset.img;
  img.classList.add('img-pop');
  $('#previewCap').textContent = btn.dataset.cap || '';
});

function openLightbox(src) {
  $('#lightImg').src = src;
  $('#lightbox').hidden = false;
}
$('#stageFrame')?.addEventListener('click', () => openLightbox($('#previewImg').src));
$$('[data-zoom-src]').forEach(el => {
  el.addEventListener('click', () => openLightbox(el.dataset.zoomSrc));
});
$('#lightbox')?.addEventListener('click', () => { $('#lightbox').hidden = true; });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#lightbox') && !$('#lightbox').hidden) $('#lightbox').hidden = true;
});

/* ==========================================================================
   Copy Actions
   ========================================================================== */
$('#qqChip')?.addEventListener('click', () => {
  if (siteConfig.qq) copyText(siteConfig.qq, '作者 QQ ' + siteConfig.qq);
});
$('#xianyuChip')?.addEventListener('click', () => {
  if (siteConfig.xianyu) copyText(siteConfig.xianyu, '闲鱼昵称 ' + siteConfig.xianyu);
});
$$('[data-copy-el]').forEach(btn => {
  btn.addEventListener('click', () => {
    const target = $('#' + btn.dataset.copyEl);
    if (target) copyText(target.textContent.trim(), 'SHA-256 校验值');
  });
});

/* ==========================================================================
   Load Public Release Metadata (ZERO download counts exposed!)
   ========================================================================== */
async function loadPublicInfo() {
  let data = null;
  try {
    const r = await fetch('/api/public', { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
      API_MODE = 'node';
      data = await r.json();
    }
  } catch {}
  if (!data) {
    try {
      const r2 = await fetch('/api.php?action=public', { cache: 'no-store' });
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
  if (d.version) {
    const hv = $('#heroVersion');
    if (hv) hv.innerHTML = `<i class="pulseDot"></i>${d.version} 正式版 · Windows x64`;
    if ($('#dlVersion')) $('#dlVersion').textContent = d.version;
  }
  if (d.githubUrl) {
    siteConfig.githubUrl = d.githubUrl;
    ['#navGithub', '#heroGithubBtn', '#contactGithubBtn', '#footGithub'].forEach(sel => {
      const el = $(sel);
      if (el) el.href = d.githubUrl;
    });
    const relBtn = $('#releaseGithubBtn');
    if (relBtn) relBtn.href = d.githubUrl.replace(/\/+$/, '') + '/releases';
  }

  // Personal author contact chips (hide automatically if cleared in private admin config)
  siteConfig.qq = (d.qq || '').trim();
  siteConfig.xianyu = (d.xianyu || '').trim();
  const qqChip = $('#qqChip');
  const xyChip = $('#xianyuChip');
  if (qqChip) {
    qqChip.hidden = !siteConfig.qq;
    $$('.qqNum').forEach(el => { el.textContent = siteConfig.qq; });
  }
  if (xyChip) {
    xyChip.hidden = !siteConfig.xianyu;
    if ($('#xianyuName')) $('#xianyuName').textContent = siteConfig.xianyu;
  }
  const authorCard = $('#authorCard');
  const aboutGrid = $('#aboutGrid');
  if (authorCard && aboutGrid) {
    const hideCard = !siteConfig.qq && !siteConfig.xianyu;
    authorCard.hidden = hideCard;
    aboutGrid.classList.toggle('single', hideCard);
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

['#dlWin64Btn', '#heroDownloadBtn', '#dlSrcBtn'].forEach(sel => {
  $(sel)?.addEventListener('click', () => {
    showToast('正在为你开启高速下载…');
  });
});

/* ==========================================================================
   Interactive Floating Soap/Gel Bubbles Canvas (60fps, Q弹 cursor physics)
   ========================================================================== */
(function initBubbleCanvas() {
  const canvas = $('#bubbleCanvas');
  if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let W = 0, H = 0, dpr = 1;
  const mouse = { x: -9999, y: -9999 };
  const palettes = [
    [26, 211, 180],
    [56, 169, 255],
    [135, 118, 250],
    [72, 232, 218],
    [245, 130, 175]
  ];

  const bubbles = [];
  const bursts = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function makeBubble(randomY) {
    const r = 14 + Math.random() * 44;
    return {
      x: Math.random() * (W || 1200),
      y: randomY ? Math.random() * (H || 800) : (H || 800) + r + Math.random() * 80,
      r,
      vx: (Math.random() - .5) * .35,
      vy: -(0.22 + Math.random() * .55),
      phase: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.014 + Math.random() * .018,
      color: palettes[Math.floor(Math.random() * palettes.length)],
      alpha: 0.16 + Math.random() * .20
    };
  }

  function spawnBurst(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * .6;
      const spd = 1.4 + Math.random() * 2.8;
      bursts.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - .8,
        r: 4 + Math.random() * 8,
        life: 1,
        color: palettes[Math.floor(Math.random() * palettes.length)]
      });
    }
  }

  resize();
  const count = Math.min(20, Math.max(11, Math.floor(W / 80)));
  for (let i = 0; i < count; i++) bubbles.push(makeBubble(true));

  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', e => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  }, { passive: true });
  window.addEventListener('pointerdown', e => {
    spawnBurst(e.clientX, e.clientY, 7);
  }, { passive: true });

  function drawGlossBubble(x, y, rx, ry, rgb, alpha) {
    const dark = document.documentElement.classList.contains('dark');
    const a = dark ? alpha * .85 : alpha;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx / ry, 1);
    const r = ry;

    const grad = ctx.createRadialGradient(-r * .3, -r * .32, r * .06, 0, 0, r);
    grad.addColorStop(0, `rgba(255,255,255,${Math.min(.9, a * 2.1)})`);
    grad.addColorStop(.52, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a * .32})`);
    grad.addColorStop(.86, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a * .72})`);
    grad.addColorStop(1, `rgba(255,255,255,${Math.min(.85, a * 1.9)})`);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = 1.1;
    ctx.strokeStyle = `rgba(255,255,255,${dark ? a * .95 : Math.min(.88, a * 2.2)})`;
    ctx.stroke();

    // Top-left glossy specular bean
    ctx.beginPath();
    ctx.ellipse(-r * .33, -r * .34, r * .24, r * .13, -0.58, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${dark ? .46 : .78})`;
    ctx.fill();

    // Bottom-right micro sparkle
    ctx.beginPath();
    ctx.arc(r * .36, r * .36, Math.max(1.5, r * .07), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${dark ? .28 : .52})`;
    ctx.fill();

    ctx.restore();
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      b.phase += b.wobbleSpeed;

      // Elastic mouse repulsion
      const dx = b.x - mouse.x;
      const dy = b.y - mouse.y;
      const dist = Math.hypot(dx, dy);
      const zone = b.r + 95;
      if (dist > 0 && dist < zone) {
        const push = ((zone - dist) / zone) * 0.42;
        b.vx += (dx / dist) * push;
        b.vy += (dy / dist) * push;
      }

      b.x += b.vx + Math.sin(b.phase * .7) * .28;
      b.y += b.vy;
      b.vx *= .97;
      b.vy += ((-0.38 - b.vy) * .012);

      if (b.y < -b.r - 30) {
        bubbles[i] = makeBubble(false);
        continue;
      }
      if (b.x < -b.r - 20) b.x = W + b.r;
      if (b.x > W + b.r + 20) b.x = -b.r;

      // Q弹 gentle squash-and-stretch breathing
      const stretch = 1 + Math.sin(b.phase) * .065;
      drawGlossBubble(b.x, b.y, b.r * stretch, b.r / stretch, b.color, b.alpha);
    }

    for (let i = bursts.length - 1; i >= 0; i--) {
      const p = bursts[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= .94;
      p.vy *= .94;
      p.vy -= .04;
      p.life -= .028;
      if (p.life <= 0) {
        bursts.splice(i, 1);
        continue;
      }
      const r = p.r * (0.65 + p.life * .55);
      drawGlossBubble(p.x, p.y, r, r, p.color, p.life * .38);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

loadPublicInfo();
