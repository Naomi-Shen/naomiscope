// DOM 冒烟测试：用 jsdom 渲染 app.js，校验品牌、全平台 tab、双模式与登录页文案
import fs from 'node:fs';
import path from 'node:path';
const JSDOM_PATH = process.env.JSDOM_PATH || 'file:///C:/Users/naomi/.workbuddy/binaries/node/workspace/node_modules/jsdom/lib/api.js';
const { JSDOM } = await import(JSDOM_PATH);

const ROOT = process.cwd();
const BASE = 'http://127.0.0.1:3471';

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf-8'));
const seeds = readJson(path.join(ROOT, 'data/games.json'));
const items = seeds.items;

function summaryFor(list) {
  const map = new Map();
  for (const it of list) {
    const k = `${it.category}|${it.status}`;
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map].map(([k, count]) => {
    const [category, status] = k.split('|');
    return { category, status, count };
  });
}

let mode = 'edit';
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  const method = (opts.method || 'GET').toUpperCase();
  if (u.includes('/api/session') && method === 'GET') {
    return { ok: true, status: 200, text: async () => JSON.stringify({ userId: 'game-editor', mode, canEdit: mode === 'edit' }) };
  }
  if (u.includes('/api/game/items') && method === 'GET') {
    return { ok: true, status: 200, text: async () => JSON.stringify({ items, summary: summaryFor(items), canEdit: mode === 'edit' }) };
  }
  return { ok: false, status: 404, text: async () => '{}' };
};

const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf-8');
const dom = new JSDOM(html, { runScripts: 'outside-only', url: BASE + '/', pretendToBeVisual: true });
const { window } = dom;
window.fetch = global.fetch;
window.confirm = () => true;
window.alert = () => {};

const code = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf-8');
window.eval(code);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await wait(300);

const doc = window.document;
const results = [];
const check = (name, cond, extra = '') => results.push({ name, pass: !!cond, extra });

// ---------- 已登录主界面 ----------
const navBtns = [...doc.querySelectorAll('.game-category-nav button')];
check('侧栏有 4 个入口（all + 三平台）', navBtns.length === 4, `实际 ${navBtns.length}`);
check('全平台 tab 存在且排第一', navBtns[0]?.dataset.cat === 'all' && navBtns[0].textContent.includes('全平台乱斗'), navBtns[0]?.textContent.trim());
check('全平台 tab 带 omni 样式类', navBtns[0]?.classList.contains('omni'));
check('全平台 tab 默认激活', navBtns[0]?.classList.contains('active'));
check('全平台 tab 计数 = 全部游戏数', navBtns[0]?.querySelector('b')?.textContent === String(items.length), `${navBtns[0]?.querySelector('b')?.textContent} vs ${items.length}`);
check('omni 与其他平台之间有分隔线', !!doc.querySelector('.game-category-nav .game-nav-divider'));

check('品牌名为 NAOMI', doc.querySelector('.game-brand-mark')?.textContent.includes('NAOMI'));
check('品牌副标题 NAOMISCOPE', doc.querySelector('.game-brand p')?.textContent === 'NAOMISCOPE');
check('页面主标题为 Naomi 的游戏室', doc.querySelector('.game-brand h1')?.textContent === 'Naomi 的游戏室');
check('品牌含 SVG logo', !!doc.querySelector('.game-brand-mark svg'));

const h2 = doc.querySelector('.game-heading-row h2');
check('主区标题为全平台乱斗', h2?.textContent.startsWith('全平台乱斗'), h2?.textContent);
check('主区标题计数 = 全部', h2?.querySelector('i')?.textContent.trim() === `/ ${items.length}`, h2?.querySelector('i')?.textContent);

const chips = [...doc.querySelectorAll('.game-platform-chips button')];
check('平台分布 chips 有 3 个', chips.length === 3, `实际 ${chips.length}`);

const cards = [...doc.querySelectorAll('.game-card')];
check('全平台视图展示所有游戏', cards.length === items.length, `${cards.length} vs ${items.length}`);
check('卡片带平台标签', cards.every((c) => c.querySelector('.game-platform-tag')), `${doc.querySelectorAll('.game-platform-tag').length} 个标签`);

// 切换到 PC 分类
navBtns[1].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(120);
const pcCards = [...doc.querySelectorAll('.game-card')];
const pcExpected = items.filter((i) => i.category === 'pc').length;
check('切到电脑游戏后数量正确', pcCards.length === pcExpected, `${pcCards.length} vs ${pcExpected}`);
check('电脑分类下不显示平台标签', doc.querySelectorAll('.game-platform-tag').length === 0);
check('电脑分类下不显示平台 chips', !doc.querySelector('.game-platform-chips'));

// 切回全平台
doc.querySelectorAll('.game-category-nav button')[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(120);
check('可从平台 chip 跳回', doc.querySelectorAll('.game-platform-chips button').length === 3);

// 状态筛选
const segBtns = [...doc.querySelectorAll('.game-segmented button')];
const playedBtn = segBtns.find((b) => b.dataset.st === 'played');
playedBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await wait(120);
const playedExpected = items.filter((i) => i.status === 'played').length;
check('全平台 + 玩过 筛选正确', doc.querySelectorAll('.game-card').length === playedExpected, `${doc.querySelectorAll('.game-card').length} vs ${playedExpected}`);

// 编辑模式下有添加按钮
check('编辑模式显示添加按钮', !!doc.getElementById('add-game'));

// ---------- 只读模式 ----------
mode = 'read';
const dom2 = new JSDOM(html, { runScripts: 'outside-only', url: BASE + '/', pretendToBeVisual: true });
dom2.window.fetch = global.fetch;
dom2.window.eval(code);
await wait(300);
const d2 = dom2.window.document;
check('只读模式无添加按钮', !d2.getElementById('add-game'));
check('只读模式标识正确', d2.querySelector('.game-access-mode')?.textContent.includes('只读浏览模式'));

// ---------- 登录页 ----------
global.fetch = async (url) => {
  if (String(url).includes('/api/session')) {
    return { ok: false, status: 200, text: async () => JSON.stringify({ userId: null, mode: null, canEdit: false }) };
  }
  return { ok: false, status: 404, text: async () => '{}' };
};
const dom3 = new JSDOM(html, { runScripts: 'outside-only', url: BASE + '/', pretendToBeVisual: true });
dom3.window.fetch = global.fetch;
dom3.window.eval(code);
await wait(300);
const d3 = dom3.window.document;
const loginCard = d3.querySelector('.login-card');
check('未登录渲染登录页', !!loginCard);
check('登录页品牌为 NAOMISCOPE', d3.querySelector('.eyebrow')?.textContent === 'NAOMISCOPE', d3.querySelector('.eyebrow')?.textContent);
check('登录页含 logo SVG', !!d3.querySelector('.login-brand-icon svg'));
const pwInput = d3.getElementById('password');
check('密码输入框 placeholder 为空', pwInput && pwInput.getAttribute('placeholder') === '', JSON.stringify(pwInput?.getAttribute('placeholder')));
const loginText = loginCard.textContent;
check('登录页不出现明文密码 play', !/\bplay\b/i.test(loginText.replace('placeholder', '')), loginText.slice(0, 200));
check('登录页不出现明文密码 game', !/\bgame\b/i.test(loginText), '');
check('登录提示语已替换', d3.querySelector('.login-hint')?.textContent.includes('Naomi'), d3.querySelector('.login-hint')?.textContent);

// ---------- 输出 ----------
let failed = 0;
for (const r of results) {
  if (!r.pass) failed++;
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.extra ? '  [' + r.extra + ']' : ''}`);
}
console.log(`\n${results.length - failed}/${results.length} 通过`);
process.exit(failed ? 1 : 0);
