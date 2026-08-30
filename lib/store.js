"use strict";

// 数据层双模式：
// - GitHub 模式（生产）：设置 GH_TOKEN + GH_REPO 后启用，数据以 JSON 文件形式
//   存在私有仓库里，读写走 GitHub Contents API，天然带版本历史与异地备份。
// - 本地文件模式（开发）：直接读写 data/games.json。

const fs = require("fs");
const path = require("path");

const GH_TOKEN = process.env.GH_TOKEN || "";
const GH_REPO = process.env.GH_REPO || "";
const GH_PATH = process.env.GH_PATH || "data/games.json";
const GH_BRANCH = process.env.GH_BRANCH || "";
const useGitHub = !!(GH_TOKEN && GH_REPO);

const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "games.json");

function emptyData() {
  return { items: [], summary: [] };
}

function normalize(data) {
  const d = data && typeof data === "object" ? data : {};
  if (!Array.isArray(d.items)) d.items = [];
  if (!Array.isArray(d.summary)) d.summary = [];
  return d;
}

function computeSummary(data) {
  const cats = ["pc", "console", "handheld"];
  const stats = ["want", "playing", "played"];
  const out = [];
  cats.forEach((cat) => {
    stats.forEach((st) => {
      const count = data.items.filter((i) => i.category === cat && i.status === st).length;
      out.push({ category: cat, status: st, count });
    });
  });
  return out;
}

// ---------------- 本地文件模式 ----------------
let LOCAL = null;

function localRead() {
  if (LOCAL) return LOCAL;
  if (fs.existsSync(DATA_FILE)) {
    try {
      LOCAL = normalize(JSON.parse(fs.readFileSync(DATA_FILE, "utf-8")));
    } catch (e) {
      LOCAL = emptyData();
    }
  } else {
    LOCAL = emptyData();
  }
  return LOCAL;
}

function localSave(data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmp, DATA_FILE);
  LOCAL = data;
}

// ---------------- GitHub 模式 ----------------
async function ghFetch(method, p, body) {
  const headers = {
    Authorization: `Bearer ${GH_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "naomiscope-app",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await fetch(`https://api.github.com${p}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let j = null;
  try {
    j = await r.json();
  } catch (e) {
    j = null;
  }
  if (!r.ok) {
    const err = new Error((j && j.message) || `GitHub API ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return j;
}

async function ghRead() {
  let j;
  try {
    const q = GH_BRANCH ? `?ref=${encodeURIComponent(GH_BRANCH)}` : "";
    j = await ghFetch("GET", `/repos/${GH_REPO}/contents/${GH_PATH}${q}`);
  } catch (e) {
    if (e.status === 404) return { data: emptyData(), sha: null };
    throw e;
  }
  let data;
  try {
    data = normalize(JSON.parse(Buffer.from(j.content, "base64").toString("utf-8")));
  } catch (e) {
    data = emptyData();
  }
  return { data, sha: j.sha };
}

async function ghWrite(data, sha, message) {
  const content = Buffer.from(JSON.stringify(data, null, 2)).toString("base64");
  const body = { message, content };
  if (sha) body.sha = sha;
  if (GH_BRANCH) body.branch = GH_BRANCH;
  return ghFetch("PUT", `/repos/${GH_REPO}/contents/${GH_PATH}`, body);
}

// ---------------- 统一接口 ----------------
async function readData() {
  if (useGitHub) {
    const { data } = await ghRead();
    return data;
  }
  return localRead();
}

// mutate(message, fn)：fn(data) 原地修改 data；自动重算 summary 并持久化。
// GitHub 模式下遇到 sha 冲突（并发编辑）自动重读重试。
async function mutate(message, fn) {
  if (useGitHub) {
    let attempt = 0;
    for (;;) {
      attempt++;
      const { data, sha } = await ghRead();
      fn(data);
      data.summary = computeSummary(data);
      try {
        await ghWrite(data, sha, message);
        return data;
      } catch (e) {
        if ((e.status === 409 || e.status === 422) && attempt < 3) continue;
        throw e;
      }
    }
  }
  const data = localRead();
  fn(data);
  data.summary = computeSummary(data);
  localSave(data);
  return data;
}

module.exports = { readData, mutate, computeSummary, useGitHub };
