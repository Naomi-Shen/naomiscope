"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { parseCookies } = require("./http");

const READ_PASSWORD = process.env.READ_PASSWORD || "play";
const EDIT_PASSWORD = process.env.EDIT_PASSWORD || "game";
const COOKIE_NAME = "game_session";
const SESSION_DAYS = 30;

const DATA_DIR = path.join(__dirname, "..", "data");
const SECRET_FILE = path.join(DATA_DIR, ".secret");

// 密钥：serverless 环境必须通过环境变量 SESSION_SECRET 提供（实例间共享）；
// 本地开发退化为 data/.secret 文件。
let cachedSecret = "";
function getSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(SECRET_FILE)) {
    cachedSecret = fs.readFileSync(SECRET_FILE, "utf-8").trim();
  } else {
    cachedSecret = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(SECRET_FILE, cachedSecret);
  }
  return cachedSecret;
}

function base64url(buf) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function sign(payload) {
  const secret = getSecret();
  const header = base64url(Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = base64url(Buffer.from(JSON.stringify(payload)));
  const sig = base64url(crypto.createHmac("sha256", secret).update(header + "." + body).digest());
  return header + "." + body + "." + sig;
}

function verify(token) {
  const secret = getSecret();
  const parts = (token || "").split(".");
  if (parts.length !== 3) return null;
  const [h, b, s] = parts;
  const expected = base64url(crypto.createHmac("sha256", secret).update(h + "." + b).digest());
  if (s !== expected) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(b.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (b.length % 4)) % 4), "base64").toString("utf-8")
    );
    if (payload.exp && Date.now() / 1000 > payload.exp) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function setCookie(res, token, req) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const proto = String((req && req.headers && req.headers["x-forwarded-proto"]) || "");
  const secure = proto.split(",")[0].trim() === "https" ? " Secure;" : "";
  const val = token
    ? `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=${maxAge}`
    : `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=0`;
  const prev = res.getHeader && res.getHeader("Set-Cookie");
  if (res.setHeader) res.setHeader("Set-Cookie", prev ? [].concat(prev, val) : val);
}

function getSession(req) {
  const cookies = parseCookies(req && req.headers && req.headers.cookie);
  return verify(cookies[COOKIE_NAME]);
}

function makeSession(mode) {
  const userId = mode === "edit" ? "game-editor" : "play-viewer";
  return { userId, mode, exp: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 };
}

module.exports = {
  READ_PASSWORD,
  EDIT_PASSWORD,
  SESSION_DAYS,
  sign,
  verify,
  setCookie,
  getSession,
  makeSession,
};
