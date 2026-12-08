// 给清单补中文一句话。OpenAI 兼容接口，批量翻，结果进 data/zh-cache.json（缓存，永远不重复翻同一条）
//
// 用法：
//   TRANSLATE_BASE_URL=http://127.0.0.1:3065/v1 TRANSLATE_API_KEY=xxx TRANSLATE_MODEL=deepseek-4.1-flash \
//     node src/translate.mjs 2026-12-08 30
//
// 没配 TRANSLATE_BASE_URL 就什么都不做，render 会回落成英文原文——**不会因为没 key 就出不了清单**。
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA = path.join(ROOT, "data");
const BASE = process.env.TRANSLATE_BASE_URL;
const KEY = process.env.TRANSLATE_API_KEY || "";
const MODEL = process.env.TRANSLATE_MODEL || "deepseek-4.1-flash";

if (!BASE) {
  console.log("[translate] 没配 TRANSLATE_BASE_URL，跳过（render 会用英文原文）");
  process.exit(0);
}

const date = process.argv[2] || new Date().toISOString().slice(0, 10);
const limit = Number(process.argv[3] || 30);
const itemsPath = path.join(DATA, `items-${date}.json`);
const cachePath = path.join(DATA, "zh-cache.json");
if (!fs.existsSync(itemsPath)) { console.error("没有 " + itemsPath); process.exit(1); }

const payload = JSON.parse(fs.readFileSync(itemsPath, "utf8"));
const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, "utf8")) : {};

const todo = payload.items
  .slice(0, limit)
  .filter((it) => it.description && !cache[it.full_name]);
console.log(`[translate] 待翻 ${todo.length} 条（已有缓存 ${Object.keys(cache).length} 条）`);
if (!todo.length) process.exit(0);

const BATCH = 10;
let done = 0;
for (let i = 0; i < todo.length; i += BATCH) {
  const batch = todo.slice(i, i + BATCH);
  const input = batch.map((it, k) => `${k + 1}. ${it.full_name} :: ${it.description}`).join("\n");
  const prompt = `把下面每个 GitHub 项目的一句话英文描述翻成简体中文。
要求：一行一条，格式「序号. 中文」，不要编号以外的前后缀，不要解释，不要加书名号或引号，术语保留英文原词（如 MCP、Rust、SVG、K8s）。描述超过一行的压成一句。

${input}`;

  const res = await fetch(`${BASE.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(KEY ? { Authorization: `Bearer ${KEY}` } : {}),
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
      max_tokens: 1200,
    }),
  });

  if (!res.ok) {
    console.warn(`[translate] 批 ${i / BATCH + 1} 失败 HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
    continue;
  }
  const j = await res.json();
  const text = j.choices?.[0]?.message?.content || "";
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*(\d+)\.\s*(.+)$/);
    if (!m) continue;
    const idx = Number(m[1]) - 1;
    const it = batch[idx];
    if (it) { cache[it.full_name] = m[2].trim(); done++; }
  }
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 1), "utf8");   // 每批落盘，中断不丢
  console.log(`[translate] 批 ${i / BATCH + 1} ok，累计 ${done}`);
}

console.log(`[translate] 完成 ${done} 条 -> ${cachePath}`);
