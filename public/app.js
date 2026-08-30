const state = {
  session: null,
  items: [],
  summary: [],
  activeCategory: 'all',
  activeStatus: 'all',
  search: '',
  detailItem: null,
  editItem: null,
  sidebarOpen: false,
};

const CATS = [
  { key: 'all', glyph: '∞', small: 'OMNI', label: '全平台乱斗', note: '不管在哪台机器上，好玩就算数。', omni: true },
  { key: 'pc', glyph: '游', small: 'PC', label: '电脑游戏', short: '电脑', note: '一起通关，也一起期待。' },
  { key: 'console', glyph: '机', small: 'CONSOLE', label: '主机游戏', short: '主机', note: '一起通关，也一起期待。' },
  { key: 'handheld', glyph: '掌', small: 'HANDHELD', label: '掌机/手机', short: '掌机', note: '一起通关，也一起期待。' },
];

const REAL_CATS = CATS.filter(c => !c.omni);

const STATUS = {
  want: { label: '想玩', badge: '♡ 想玩', cls: 'want' },
  playing: { label: '在玩', badge: '▸ 在玩', cls: 'watching' },
  played: { label: '玩过', badge: '✓ 玩过', cls: '' },
};

const api = async (method, path, body) => {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(path, opts);
  const txt = await res.text();
  let data = txt;
  try { data = JSON.parse(txt); } catch (e) {}
  return { ok: res.ok, status: res.status, data };
};

// Naomi 的品牌标记：圆角方块 + N 字 + 摇杆圆点
const BRAND_SVG = (size = 64) => `
<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
  <defs>
    <linearGradient id="naomi-brand" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#14c98f"/>
      <stop offset="1" stop-color="#08785f"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="18" fill="url(#naomi-brand)"/>
  <path d="M21 45V19l22 26V19" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="44" cy="19" r="4" fill="#fff"/>
</svg>`;

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function posterSrc(url) {
  if (!url) return '/covers/placeholder.svg';
  if (/^https?:\/\//i.test(url)) return `/api/game/poster?url=${encodeURIComponent(url)}`;
  return url;
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function categoryTotal(cat) {
  if (cat === 'all') return state.items.length;
  return state.summary.filter(s => s.category === cat).reduce((a, s) => a + s.count, 0);
}

function categoryStatusCount(cat, st) {
  if (cat === 'all') return state.items.filter(i => i.status === st).length;
  const row = state.summary.find(s => s.category === cat && s.status === st);
  return row ? row.count : 0;
}

function filteredItems() {
  return state.items.filter(it => {
    if (state.activeCategory !== 'all' && it.category !== state.activeCategory) return false;
    if (state.activeStatus !== 'all' && it.status !== state.activeStatus) return false;
    if (state.search.trim()) {
      const q = state.search.trim().toLowerCase();
      return (it.title || '').toLowerCase().includes(q) || (it.originalTitle || '').toLowerCase().includes(q) || (it.country || '').toLowerCase().includes(q);
    }
    return true;
  });
}

function setHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

function mount(rootId, html, after) {
  const root = document.getElementById(rootId);
  if (!root) return;
  root.innerHTML = html;
  if (after) after(root);
}

// ---------------------------------------------------------------- rendering
function render() {
  const app = document.getElementById('app');
  if (!state.session) {
    const url = new URL(location.href);
    const hasError = url.searchParams.get('error') === '1';
    app.className = 'center-page';
    app.innerHTML = `
      <section class="login-card">
        <div class="login-brand-icon" aria-hidden="true">${BRAND_SVG(64)}</div>
        <p class="eyebrow">NAOMISCOPE</p>
        <h1>欢迎回来</h1>
        <p class="login-copy">输入访问密码，进入 Naomi 的游戏室。</p>
        <form class="login-form" action="/api/session" method="post">
          <label for="password">访问密码</label>
          <input id="password" type="password" autocomplete="current-password" required name="password" placeholder="" />
          <div class="login-error" id="login-error">${hasError ? '密码不正确，请重试。' : ''}</div>
          <button type="submit">开始吧</button>
        </form>
        <p class="login-hint">只属于 Naomi 的一方小机厅</p>
      </section>
    `;
    return;
  }

  app.className = 'game-page';
  app.innerHTML = `
    <aside class="game-sidebar" id="sidebar">
      <div class="game-brand">
        <div class="game-brand-mark">${BRAND_SVG(18)}<em>NAOMI</em></div>
        <div>
          <p>NAOMISCOPE</p>
          <h1>Naomi 的游戏室</h1>
        </div>
      </div>
      <nav class="game-category-nav" aria-label="游戏分类">
        ${CATS.map(c => `
          <button type="button" class="${c.omni ? 'omni ' : ''}${state.activeCategory === c.key ? 'active' : ''}" data-cat="${c.key}">
            <span class="game-nav-glyph">${c.glyph}</span>
            <span class="game-nav-label"><small>${c.small}</small><strong>${c.label}</strong></span>
            <b>${categoryTotal(c.key)}</b>
          </button>
          ${c.omni ? '<div class="game-nav-divider" aria-hidden="true"></div>' : ''}
        `).join('')}
      </nav>
      <div class="game-sidebar-memory">
        <span>“</span>
        <p>有些关卡通关了，<br/>有些冒险才刚刚开始。</p>
      </div>
      <div class="game-access-mode">
        <span class="${state.session.mode === 'edit' ? 'edit' : 'view'}"></span>
        ${state.session.mode === 'edit' ? '编辑模式' : '只读浏览模式'}
      </div>
      <button class="game-logout" type="button" id="logout">${state.session.mode === 'edit' ? '退出编辑' : '退出游戏室'}</button>
    </aside>
    <div class="sidebar-overlay" id="sidebar-overlay"></div>
    <section class="game-main">
      <header class="game-topbar">
        <button class="game-menu-btn" id="menu-btn" aria-label="打开菜单"><i></i><i></i><i></i></button>
        <div class="game-mobile-brand"><strong>NAOMISCOPE</strong><span>${state.session.mode === 'edit' ? '编辑模式' : '只读模式'}</span></div>
        <label class="game-local-search">
          <span aria-hidden="true">⌕</span>
          <input id="search-input" placeholder="在游戏中搜索" aria-label="搜索当前游戏库" value="${escapeHtml(state.search)}" />
        </label>
        <div class="game-topbar-actions">
          ${state.session.canEdit ? `<button class="game-add-btn" id="add-game">＋ 添加游戏</button>` : ''}
        </div>
      </header>
      <div class="game-content" id="content"></div>
    </section>
  `;
  bindApp();
  renderContent();
}

function renderContent() {
  const cat = CATS.find(c => c.key === state.activeCategory);
  const filtered = filteredItems();
  const counts = {
    all: filteredItems().length + (state.activeStatus === 'all' ? 0 : 0),
  };
  const total = categoryStatusCount(state.activeCategory, 'want') + categoryStatusCount(state.activeCategory, 'playing') + categoryStatusCount(state.activeCategory, 'played');
  const playing = categoryStatusCount(state.activeCategory, 'playing');
  const played = categoryStatusCount(state.activeCategory, 'played');
  const want = categoryStatusCount(state.activeCategory, 'want');

  let html = `
    <div class="game-heading-row">
      <div>
        <p class="game-kicker">${cat.small} · NAOMISCOPE</p>
        <h2>${cat.label}<i> / ${total}</i></h2>
        <p>${cat.note}</p>
        ${state.activeCategory === 'all' ? `
          <div class="game-platform-chips">
            ${REAL_CATS.map(c => `
              <button type="button" data-jump="${c.key}">
                <span class="chip-glyph">${c.glyph}</span>${c.label}<b>${categoryTotal(c.key)}</b>
              </button>
            `).join('')}
          </div>` : ''}
      </div>
      <div class="game-stat-line" aria-label="当前分类统计">
        <span><strong>${played}</strong> 玩过</span><em></em>
        <span><strong>${playing}</strong> 在玩</span><em></em>
        <span><strong>${want}</strong> 想玩</span>
      </div>
    </div>
    <div class="game-filter-row">
      <div class="game-segmented">
        <button type="button" class="${state.activeStatus === 'all' ? 'active' : ''}" data-st="all">全部 <span>${total}</span></button>
        <button type="button" class="${state.activeStatus === 'played' ? 'active' : ''}" data-st="played">玩过 <span>${played}</span></button>
        <button type="button" class="${state.activeStatus === 'playing' ? 'active' : ''}" data-st="playing">在玩 <span>${playing}</span></button>
        <button type="button" class="${state.activeStatus === 'want' ? 'active' : ''}" data-st="want">想玩 <span>${want}</span></button>
      </div>
      <p>共 ${filtered.length} 款游戏</p>
    </div>
    <div class="game-grid">
      ${filtered.length ? filtered.map(item => `
        <article class="game-card">
          <button class="game-card-open" type="button" data-id="${item.id}" aria-label="查看 ${escapeHtml(item.title)} 详情">
            <div class="game-card-poster">
              <img src="${posterSrc(item.posterUrl)}" alt="${escapeHtml(item.title)} 封面" loading="lazy" />
              <span class="game-status-badge ${STATUS[item.status].cls}">${STATUS[item.status].badge}</span>
              ${state.activeCategory === 'all' ? `<span class="game-platform-tag">${escapeHtml(catShort(item.category))}</span>` : ''}
              <span class="game-card-more">查看详情 →</span>
            </div>
            <div class="game-card-copy">
              <h3><span class="game-card-title">${escapeHtml(item.title)}</span><span class="game-card-year">${escapeHtml(item.releaseYear)} · ${escapeHtml(item.country || '')}</span></h3>
              <p>${escapeHtml(item.releaseYear)}</p>
              <small class="${STATUS[item.status].cls}">${STATUS[item.status].label}${item.playEnd ? ' · ' + fmtDate(item.playEnd) : item.playStart ? ' · ' + fmtDate(item.playStart) : ''}</small>
            </div>
          </button>
        </article>
      `).join('') : `
        <div class="game-empty">
          <strong>这里空空如也</strong>
          <span>还没有符合条件的游戏。</span>
        </div>
      `}
    </div>
  `;
  setHtml('content', html);
  bindContent();
}

function renderDetailModal() {
  const root = document.getElementById('modal-root');
  if (!state.detailItem) { root.innerHTML = ''; return; }
  const item = state.detailItem;
  const st = STATUS[item.status];
  const endDate = item.playEnd ? fmtDate(item.playEnd) : (item.status === 'played' ? '日期待补' : '');
  const startDate = item.playStart ? fmtDate(item.playStart) : '';
  root.innerHTML = `
    <div class="game-detail-backdrop" id="detail-backdrop">
      <div class="game-detail-panel" role="dialog" aria-modal="true">
        <button class="game-detail-close" id="detail-close" aria-label="关闭">×</button>
        <div class="game-detail-hero">
          <div class="game-detail-poster"><img src="${posterSrc(item.posterUrl)}" alt="${escapeHtml(item.title)} 封面" /></div>
          <div class="game-detail-copy">
            <h2>${escapeHtml(item.title)}</h2>
            <p class="game-original-title">${escapeHtml(item.originalTitle || '')}</p>
            <div class="game-detail-meta">
              <span>${escapeHtml(item.releaseYear)}</span>
              <span>${escapeHtml(item.country || '')}</span>
              <span>${catLabel(item.category)}</span>
            </div>
            <div class="game-detail-status ${st.cls}"><span></span>${st.label}${endDate ? ' · ' + endDate : ''}</div>
            <p class="game-overview">${escapeHtml(item.overview || '暂无简介。')}</p>
            ${state.session.canEdit ? `
              <div class="game-date-actions">
                <label>开始时间</label><input type="date" id="edit-start" value="${item.playStart ? item.playStart.slice(0,10) : ''}" />
                <label>结束时间</label><input type="date" id="edit-end" value="${item.playEnd ? item.playEnd.slice(0,10) : ''}" />
              </div>
              <div class="game-detail-actions">
                <button data-status="want" class="${item.status==='want'?'primary':''}">设为想玩</button>
                <button data-status="playing" class="${item.status==='playing'?'primary':''}">设为在玩</button>
                <button data-status="played" class="${item.status==='played'?'primary':''}">设为玩过</button>
                <button class="danger" id="detail-delete">删除</button>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    </div>
  `;
  bindDetail();
}

function renderAddModal() {
  const root = document.getElementById('modal-root');
  if (!state.editItem) { if (!state.detailItem) root.innerHTML = ''; return; }
  const isEdit = !!state.editItem.id;
  root.innerHTML = `
    <div class="game-modal-backdrop" id="edit-backdrop">
      <div class="game-modal" role="dialog" aria-modal="true">
        <header><h3>${isEdit ? '编辑游戏' : '添加游戏'}</h3></header>
        <button class="game-detail-close" id="edit-close" aria-label="关闭">×</button>
        <form id="edit-form">
          <div class="game-form-row">
            <label>中文名称</label>
            <input name="title" required value="${escapeHtml(state.editItem.title || '')}" placeholder="例如：空洞骑士" />
          </div>
          <div class="game-form-row">
            <label>原名</label>
            <input name="originalTitle" value="${escapeHtml(state.editItem.originalTitle || '')}" placeholder="Hollow Knight" />
          </div>
          <div class="game-form-row">
            <label>平台分类</label>
            <select name="category">
              ${REAL_CATS.map(c => `<option value="${c.key}" ${state.editItem.category===c.key?'selected':''}>${c.label}</option>`).join('')}
            </select>
          </div>
          <div class="game-form-row">
            <label>状态</label>
            <select name="status">
              ${Object.keys(STATUS).map(s => `<option value="${s}" ${state.editItem.status===s?'selected':''}>${STATUS[s].label}</option>`).join('')}
            </select>
          </div>
          <div class="game-form-row">
            <label>发行年份</label>
            <input name="releaseYear" value="${escapeHtml(state.editItem.releaseYear || '')}" placeholder="2017" />
          </div>
          <div class="game-form-row">
            <label>开发商 / 厂商</label>
            <input name="country" value="${escapeHtml(state.editItem.country || '')}" placeholder="Team Cherry" />
          </div>
          <div class="game-form-row">
            <label>封面链接</label>
            <input name="posterUrl" value="${escapeHtml(state.editItem.posterUrl || '')}" placeholder="留空则使用渐变占位图，或填入图片 URL" />
          </div>
          <div class="game-form-row" style="display:flex;gap:14px;flex-wrap:wrap;">
            <div style="flex:1;min-width:120px;">
              <label>开始时间</label>
              <input type="date" name="playStart" value="${state.editItem.playStart ? state.editItem.playStart.slice(0,10) : ''}" />
            </div>
            <div style="flex:1;min-width:120px;">
              <label>结束时间</label>
              <input type="date" name="playEnd" value="${state.editItem.playEnd ? state.editItem.playEnd.slice(0,10) : ''}" />
            </div>
          </div>
          <div class="game-form-row">
            <label>简介</label>
            <textarea name="overview" placeholder="一句话简介">${escapeHtml(state.editItem.overview || '')}</textarea>
          </div>
          <div class="game-form-error" id="edit-error"></div>
          <div class="game-form-actions">
            <button type="button" class="secondary" id="edit-cancel">取消</button>
            <button type="submit" class="primary">保存</button>
          </div>
        </form>
      </div>
    </div>
  `;
  bindEditForm();
}

function catLabel(k) { return (CATS.find(c => c.key === k) || {}).label || k; }
function catShort(k) { return (CATS.find(c => c.key === k) || {}).short || k; }

// ---------------------------------------------------------------- bindings
function bindApp() {
  document.querySelectorAll('.game-category-nav button').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeCategory = btn.dataset.cat;
      state.activeStatus = 'all';
      render();
    });
  });

  const logout = document.getElementById('logout');
  if (logout) logout.addEventListener('click', async () => { await api('POST', '/api/session/logout'); state.session = null; state.items = []; render(); });

  const menu = document.getElementById('menu-btn');
  if (menu) menu.addEventListener('click', () => { state.sidebarOpen = true; updateSidebar(); });

  const overlay = document.getElementById('sidebar-overlay');
  if (overlay) overlay.addEventListener('click', () => { state.sidebarOpen = false; updateSidebar(); });

  const search = document.getElementById('search-input');
  if (search) search.addEventListener('input', (e) => { state.search = e.target.value; renderContent(); });

  const add = document.getElementById('add-game');
  if (add) add.addEventListener('click', () => {
    const base = state.activeCategory === 'all' ? 'pc' : state.activeCategory;
    state.editItem = { title: '', originalTitle: '', category: base, status: 'want', releaseYear: '', country: '', posterUrl: '', overview: '' };
    renderAddModal();
  });
}

function updateSidebar() {
  const sb = document.getElementById('sidebar');
  const ov = document.getElementById('sidebar-overlay');
  if (sb) sb.classList.toggle('open', state.sidebarOpen);
  if (ov) ov.classList.toggle('show', state.sidebarOpen);
}

function bindContent() {
  document.querySelectorAll('.game-segmented button').forEach(btn => {
    btn.addEventListener('click', () => { state.activeStatus = btn.dataset.st; renderContent(); });
  });
  document.querySelectorAll('.game-platform-chips button[data-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeCategory = btn.dataset.jump;
      state.activeStatus = 'all';
      render();
    });
  });
  document.querySelectorAll('.game-card-open').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const item = state.items.find(i => i.id === id);
      if (item) { state.detailItem = item; renderDetailModal(); }
    });
  });
}

function bindDetail() {
  const close = document.getElementById('detail-close');
  const backdrop = document.getElementById('detail-backdrop');
  if (close) close.addEventListener('click', closeDetail);
  if (backdrop) backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeDetail(); });

  document.querySelectorAll('.game-detail-actions button[data-status]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const status = btn.dataset.status;
      await updateItem({ status });
    });
  });

  const del = document.getElementById('detail-delete');
  if (del) del.addEventListener('click', async () => {
    if (!confirm('确定要删除这款游戏吗？')) return;
    await api('DELETE', `/api/game/items/${state.detailItem.id}`);
    state.items = state.items.filter(i => i.id !== state.detailItem.id);
    closeDetail();
    await refreshSummary();
    render();
  });

  const start = document.getElementById('edit-start');
  const end = document.getElementById('edit-end');
  if (start) start.addEventListener('change', async () => {
    await updateItem({ playStart: start.value ? new Date(start.value).toISOString() : null });
  });
  if (end) end.addEventListener('change', async () => {
    await updateItem({ playEnd: end.value ? new Date(end.value).toISOString() : null });
  });
}

async function updateItem(changes) {
  const { ok, data } = await api('PATCH', `/api/game/items/${state.detailItem.id}`, changes);
  if (!ok) return toast('保存失败');
  Object.assign(state.detailItem, data);
  state.items = state.items.map(i => i.id === data.id ? data : i);
  renderDetailModal();
  await refreshSummary();
  render();
}

function closeDetail() { state.detailItem = null; document.getElementById('modal-root').innerHTML = ''; }

function bindEditForm() {
  const close = document.getElementById('edit-close');
  const cancel = document.getElementById('edit-cancel');
  const backdrop = document.getElementById('edit-backdrop');
  const form = document.getElementById('edit-form');
  if (close) close.addEventListener('click', closeEdit);
  if (cancel) cancel.addEventListener('click', closeEdit);
  if (backdrop) backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeEdit(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const toIso = (v) => v ? new Date(v).toISOString() : null;
    const payload = {
      title: fd.get('title').trim(),
      originalTitle: fd.get('originalTitle').trim(),
      category: fd.get('category'),
      status: fd.get('status'),
      releaseYear: fd.get('releaseYear').trim(),
      country: fd.get('country').trim(),
      posterUrl: fd.get('posterUrl').trim() || null,
      overview: fd.get('overview').trim(),
      playStart: toIso(fd.get('playStart')),
      playEnd: toIso(fd.get('playEnd')),
    };
    if (!payload.title) { document.getElementById('edit-error').textContent = '请输入名称'; return; }
    const isEdit = !!state.editItem.id;
    let res;
    if (isEdit) res = await api('PATCH', `/api/game/items/${state.editItem.id}`, payload);
    else res = await api('POST', '/api/game/items', payload);
    if (!res.ok) { document.getElementById('edit-error').textContent = '保存失败，请重试'; return; }
    closeEdit();
    await loadItems();
    toast(isEdit ? '已更新' : '已添加');
  });
}

function closeEdit() { state.editItem = null; renderAddModal(); }

function toast(msg) {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

// ---------------------------------------------------------------- data
async function loadItems() {
  const { ok, data } = await api('GET', '/api/game/items');
  if (!ok) return;
  state.session = { ...state.session, canEdit: data.canEdit };
  state.items = data.items || [];
  state.summary = data.summary || [];
  render();
}

async function refreshSummary() {
  const { ok, data } = await api('GET', '/api/game/items');
  if (ok) state.summary = data.summary || [];
}

// ---------------------------------------------------------------- boot
async function init() {
  const { ok, data } = await api('GET', '/api/session');
  if (ok && data && data.userId) {
    state.session = data;
    await loadItems();
  } else {
    render();
  }
}

init();
