#!/usr/bin/env node
"use strict";

// 本地开发服务器：与 Vercel 生产环境共用 lib/handlers 的全部逻辑。
// 生产环境（Vercel）由 api/ 目录下的 serverless functions 承载。

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const handlers = require("./lib/handlers");
const store = require("./lib/store");
const { text } = require("./lib/http");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function serveStatic(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || "application/octet-stream";
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    return text(res, 404, "Not found");
  }
  // HTML/JS/CSS 不做长缓存，保证改动即时可见；图片等静态资源可长缓存
  const isAsset = [".jpg", ".jpeg", ".png", ".webp", ".svg", ".ico", ".woff2", ".woff"].includes(ext);
  const cacheControl = isAsset ? "public, max-age=86400" : "no-cache, must-revalidate";
  res.writeHead(200, { "Content-Type": contentType, "Cache-Control": cacheControl });
  fs.createReadStream(filePath).pipe(res);
}

function safeFile(p) {
  const resolved = path.resolve(p);
  return resolved.startsWith(path.resolve(PUBLIC_DIR));
}

const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(parsed.pathname);
  const method = req.method.toUpperCase();

  res.setHeader("X-Content-Type-Options", "nosniff");

  // 静态封面等资源
  if (method === "GET" && (pathname.startsWith("/covers/") || pathname.startsWith("/assets/"))) {
    const file = path.join(PUBLIC_DIR, pathname);
    if (!safeFile(file)) return text(res, 403, "Forbidden");
    return serveStatic(res, file);
  }

  // API（与 Vercel functions 共用同一套处理器）
  if (pathname === "/api/health") return handlers.health(req, res);
  if (pathname === "/api/session") return handlers.session(req, res);
  if (pathname === "/api/session/logout") return handlers.sessionLogout(req, res);
  if (pathname === "/api/game/poster") return handlers.poster(req, res);
  if (pathname === "/api/game/items") return handlers.items(req, res);
  if (/^\/api\/game\/items\/[^/]+$/.test(pathname)) return handlers.itemById(req, res);

  // SPA
  if (method === "GET") {
    const file = path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      return serveStatic(res, file);
    }
    return serveStatic(res, path.join(PUBLIC_DIR, "index.html"));
  }

  text(res, 405, "Method not allowed");
});

server.listen(Number(PORT), "0.0.0.0", () => {
  console.log(`Naomiscope listening on http://0.0.0.0:${PORT} (store: ${store.useGitHub ? "github" : "local-file"})`);
});
