<div align="center">

# 🎮 Naomiscope

**A cozy, self-hosted game library — track what you *want to play*, *are playing*, and *have played*.**

网页端 + 移动端 · 只读 / 编辑双模式 · 零依赖部署

[Live Demo](https://naomiscope.vercel.app) · [中文说明](#中文说明)

</div>

---

## ✨ What is this?

Naomiscope is a personal "game room" web app — a private collection of games organized the way players actually think: by platform (**PC / Console / Handheld**), by progress (**To Play / Playing / Played**), plus a cross-platform view that gathers everything in one place.

Built as a gift-quality product: design-language consistency, responsive down to mobile, and a two-tier access model for sharing with friends (read-only) while keeping editing private.

## 🖼️ Highlights

- **🗂 Four entry points** — three platform categories plus **"∞ All-Platform Rumble"**, a merged view where every card shows its platform badge
- **🔐 Two-tier auth** — read-only and editor passwords; sessions are HMAC-signed JWT cookies (`HttpOnly` / `SameSite=Lax`), no database needed
- **📱 True responsive** — the sidebar collapses into a drawer on mobile; card grid reflows from 5 columns to 2
- **🔍 Instant search** across the whole library, status filters, and a detail modal per game
- **🖼️ Self-hosted covers** — 55+ game covers cached locally; unknown titles fall back to a generated SVG placeholder
- **🔒 Security by default** — no plaintext passwords in the UI, poster-proxy with allow-list + rate awareness, every API route requires a session

## 🏗 Architecture

```
                        ┌─────────────────────────────┐
   Browser  ── HTTPS ─▶ │  Vercel                     │
   (SPA, no build step) │  ├─ /public   static assets │
                        │  └─ /api/*    serverless    │
                        │       functions (Node.js)   │
                        └──────────┬──────────────────┘
                                   │ GitHub Contents API
                                   ▼
                        ┌─────────────────────────────┐
                        │  Private data repo          │
                        │  data/games.json            │
                        │  (every edit = a commit     │
                        │   → free version history    │
                        │   & off-site backup)        │
                        └─────────────────────────────┘
```

**Code lives in this repo (public); user data lives in a separate private repo.** The storage layer (`lib/store.js`) talks to the GitHub Contents API in production and falls back to local files in development — same code, two modes.

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vanilla JS + CSS, **zero build step** | Instant loads, nothing to compile, easy to audit |
| Backend | Vercel serverless functions | Free tier, auto-HTTPS, global edge |
| Database | **GitHub-as-DB** (private repo) | Version history & backup for free; zero extra services |
| Auth | HMAC-signed cookie sessions | No server-side session store required |

## 🔌 API

| Method | Route | Notes |
|---|---|---|
| POST | `/api/session` | Login (form or JSON) → 302 |
| GET | `/api/session` | Current session |
| POST | `/api/session/logout` | Clear cookie |
| GET | `/api/game/items` | List + summary (auth required) |
| POST | `/api/game/items` | Create (editor only) |
| PATCH/PUT | `/api/game/items/:id` | Update (editor only) |
| DELETE | `/api/game/items/:id` | Delete (editor only) |
| GET | `/api/game/poster?url=` | Cover proxy (auth required) |

## 🛠 Local development

```bash
npm start          # node server.js → http://localhost:3000
                    # runs in local-file mode (data/games.json)
```

## ⚙️ Environment variables (Vercel)

| Variable | Required | Description |
|---|---|---|
| `GH_TOKEN` | prod | Fine-grained PAT with Contents read/write on the **data** repo |
| `GH_REPO` | prod | `owner/naomiscope-data` (the private data repo) |
| `GH_BRANCH` | recommended | e.g. `data` — keeps data commits from re-triggering deploys |
| `GH_PATH` | no | Data file path, default `data/games.json` |
| `SESSION_SECRET` | prod | Random 64-hex string for signing cookies |
| `READ_PASSWORD` | prod | Read-only password (**override the default**) |
| `EDIT_PASSWORD` | prod | Editor password (**override the default**) |

## 📁 Repository layout

```
naomiscope/
├─ public/        # SPA — index.html, app.js, styles.css, covers/
├─ api/           # Vercel serverless functions (thin adapters)
├─ lib/           # All business logic: auth, store, handlers
│  ├─ auth.js     #   HMAC sessions, cookie signing
│  ├─ store.js    #   GitHub-as-DB / local-file dual mode
│  └─ handlers.js #   shared by serverless & local server
├─ server.js      # Local dev server (same routes as production)
├─ vercel.json    # SPA rewrites
└─ tools/         # jsdom smoke tests (30 assertions)
```

---

## 中文说明

**Naomiscope** 是一个自托管的游戏清单站：按「电脑 / 主机 / 掌机」三个平台分类，也可以在「∞ 全平台乱斗」里看全部；每款游戏有 想玩 / 在玩 / 玩过 三种状态、封面、详情与记录。

- 双密码模式：只读密码用于分享给朋友看，编辑密码用于自己维护
- 数据存在 GitHub 私有仓库，每次修改自动成为一次提交——天然的版本历史与备份
- 代码仓库公开（本仓库），数据仓库私有，安全与展示两不误

---

<div align="center">

Made with 🌿 by **Nori** for **Naomi** · 2026

</div>
