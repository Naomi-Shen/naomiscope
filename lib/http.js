"use strict";

const { URL } = require("url");

function json(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function text(res, status, msg) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(msg);
}

function readStream(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}

// 统一解析请求体：兼容 Vercel 预解析对象 / 字符串，以及本地开发的原始流
async function getBodyObject(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  let raw = typeof req.body === "string" ? req.body : null;
  if (raw === null) {
    if (typeof req.on !== "function") return {};
    raw = await readStream(req);
  }
  if (!raw) return {};
  const ct = String(req.headers["content-type"] || "");
  if (ct.includes("application/json")) {
    try { return JSON.parse(raw); } catch (e) { return {}; }
  }
  return require("querystring").parse(raw) || {};
}

function parseCookies(header) {
  const out = {};
  (header || "").split(";").forEach((c) => {
    const idx = c.indexOf("=");
    if (idx === -1) return;
    out[c.slice(0, idx).trim()] = c.slice(idx + 1).trim();
  });
  return out;
}

function getURL(req) {
  return new URL(req.url, `http://${(req.headers && req.headers.host) || "localhost"}`);
}

module.exports = { json, text, readStream, getBodyObject, parseCookies, getURL };
