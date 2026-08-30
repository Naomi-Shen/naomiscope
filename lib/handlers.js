"use strict";

// 所有 API 端点的核心逻辑。本地 server.js 与 Vercel serverless functions
// 共用这里的处理器，保证两套运行环境行为完全一致。

const crypto = require("crypto");
const { json, text, getBodyObject, getURL } = require("./http");
const auth = require("./auth");
const store = require("./store");

function methodOf(req) {
  return String(req.method || "GET").toUpperCase();
}

// ---------------- /api/health ----------------
async function health(req, res) {
  return json(res, 200, { ok: true, store: store.useGitHub ? "github" : "local-file" });
}

// ---------------- /api/session ----------------
async function session(req, res) {
  const method = methodOf(req);

  if (method === "GET") {
    const s = auth.getSession(req);
    if (!s) return json(res, 200, { userId: null, mode: null, canEdit: false });
    return json(res, 200, { userId: s.userId, mode: s.mode, canEdit: s.mode === "edit" });
  }

  if (method === "POST") {
    const data = await getBodyObject(req);
    const pw = String(data.password || "").trim();
    let s = null;
    if (pw === auth.READ_PASSWORD) s = auth.makeSession("read");
    else if (pw === auth.EDIT_PASSWORD) s = auth.makeSession("edit");
    if (!s) {
      res.writeHead(302, { Location: "/?error=1" });
      return res.end();
    }
    auth.setCookie(res, auth.sign(s), req);
    res.writeHead(302, { Location: "/game" });
    return res.end();
  }

  return text(res, 405, "Method not allowed");
}

// ---------------- /api/session/logout ----------------
async function sessionLogout(req, res) {
  if (methodOf(req) !== "POST") return text(res, 405, "Method not allowed");
  auth.setCookie(res, "", req);
  return json(res, 200, { ok: true });
}

// ---------------- /api/game/items ----------------
async function items(req, res) {
  const method = methodOf(req);
  const s = auth.getSession(req);

  if (method === "GET") {
    if (!s) return text(res, 401, "请先登录");
    const data = await store.readData();
    return json(res, 200, {
      items: data.items,
      summary: store.computeSummary(data),
      canEdit: s.mode === "edit",
    });
  }

  if (method === "POST") {
    if (!s || s.mode !== "edit") return text(res, 403, "需要编辑权限");
    const item = await getBodyObject(req);
    if (!item || typeof item !== "object") return text(res, 400, "Invalid JSON");
    item.id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString("hex");
    if (!["pc", "console", "handheld"].includes(item.category)) item.category = "pc";
    if (!["want", "playing", "played"].includes(item.status)) item.status = "want";
    const now = new Date().toISOString();
    item.createdAt = now;
    item.updatedAt = now;
    await store.mutate(`添加游戏：${item.title || item.id}`, (data) => {
      data.items.unshift(item);
    });
    return json(res, 201, item);
  }

  return text(res, 405, "Method not allowed");
}

// ---------------- /api/game/items/:id ----------------
function idFromURL(req) {
  try {
    const u = getURL(req);
    const m = u.pathname.match(/^\/api\/game\/items\/([^/]+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch (e) {
    return null;
  }
}

async function itemById(req, res) {
  const id = idFromURL(req);
  if (!id) return text(res, 404, "Not found");
  const method = methodOf(req);
  const s = auth.getSession(req);

  if (method === "GET") {
    if (!s) return text(res, 401, "请先登录");
    const data = await store.readData();
    const item = data.items.find((i) => i.id === id);
    if (!item) return text(res, 404, "Not found");
    return json(res, 200, item);
  }

  if (method === "PATCH" || method === "PUT") {
    if (!s || s.mode !== "edit") return text(res, 403, "需要编辑权限");
    const changes = await getBodyObject(req);
    if (!changes || typeof changes !== "object") return text(res, 400, "Invalid JSON");
    const allowed = [
      "title", "originalTitle", "category", "status", "posterUrl", "overview",
      "releaseYear", "country", "externalSource", "externalId",
      "playStart", "playEnd", "playDatePrecision", "position",
    ];
    let updated = null;
    await store.mutate(`更新游戏：${id}`, (data) => {
      const idx = data.items.findIndex((x) => x.id === id);
      if (idx === -1) return;
      allowed.forEach((k) => {
        if (changes[k] !== undefined) data.items[idx][k] = changes[k];
      });
      data.items[idx].updatedAt = new Date().toISOString();
      updated = data.items[idx];
    });
    if (!updated) return text(res, 404, "Not found");
    return json(res, 200, updated);
  }

  if (method === "DELETE") {
    if (!s || s.mode !== "edit") return text(res, 403, "需要编辑权限");
    let deleted = false;
    await store.mutate(`删除游戏：${id}`, (data) => {
      const idx = data.items.findIndex((x) => x.id === id);
      if (idx !== -1) {
        data.items.splice(idx, 1);
        deleted = true;
      }
    });
    if (!deleted) return text(res, 404, "Not found");
    return json(res, 200, { ok: true });
  }

  return text(res, 405, "Method not allowed");
}

// ---------------- /api/game/poster（外链封面代理） ----------------
function isPrivateHost(h) {
  const host = String(h || "").toLowerCase();
  return (
    host === "localhost" ||
    host === "[::1]" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^0\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

async function poster(req, res) {
  if (methodOf(req) !== "GET") return text(res, 405, "Method not allowed");
  const s = auth.getSession(req);
  if (!s) return text(res, 401, "请先登录");

  const u = getURL(req);
  const target = u.searchParams.get("url");
  if (!target || !/^https?:\/\//i.test(target)) return text(res, 400, "Bad url");

  let parsed;
  try {
    parsed = new URL(target);
  } catch (e) {
    return text(res, 400, "Bad url");
  }
  if (isPrivateHost(parsed.hostname)) return text(res, 400, "Bad url");

  try {
    const r = await fetch(target, {
      headers: { "User-Agent": "Mozilla/5.0" },
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    if (r.status !== 200) return text(res, 502, "Image unavailable");
    const ct = r.headers.get("content-type") || "image/jpeg";
    if (!/^image\//i.test(ct)) return text(res, 502, "Not an image");
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 8 * 1024 * 1024) return text(res, 502, "Image too large");
    res.writeHead(200, { "Content-Type": ct, "Cache-Control": "public, max-age=86400" });
    return res.end(buf);
  } catch (e) {
    return text(res, 502, "Image unavailable");
  }
}

module.exports = { health, session, sessionLogout, items, itemById, poster };
