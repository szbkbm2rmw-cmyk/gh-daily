// 抓 GitHub 新项目 -> 去重 -> 落 data/items-<date>.json
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA = path.join(ROOT, "data");
fs.mkdirSync(DATA, { recursive: true });

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const TODAY = day(0);

const QUERIES = cfg.queries.map((q) =>
  q.replaceAll("{created}", day(cfg.createdAfterDays)).replaceAll("{pushed}", day(cfg.createdAfterDays))
);

async function ghSearch(q, perPage) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${perPage}`;
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "gh-daily-intel",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (process.env.GH_TOKEN) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers });
    if (res.ok) return (await res.json()).items || [];
    const body = (await res.text()).slice(0, 200);
    console.warn(`[warn] HTTP ${res.status} q=${q} :: ${body}`);
    if (res.status === 403 || res.status === 429) { await sleep(20000); continue; }
    return [];
  }
  return [];
}

const seenPath = path.join(DATA, "seen.json");
const seen = fs.existsSync(seenPath)
  ? JSON.parse(fs.readFileSync(seenPath, "utf8"))
  : { ids: {}, updatedAt: null };

const map = new Map();
for (const [i, q] of QUERIES.entries()) {
  const items = await ghSearch(q, cfg.perPage);
  console.log(`[fetch] ${i + 1}/${QUERIES.length} ${items.length} items :: ${q}`);
  for (const it of items) if (!map.has(it.full_name)) map.set(it.full_name, it);
  if (i < QUERIES.length - 1) await sleep(1200);
}

const createdCutoff = Date.parse(day(cfg.createdAfterDays) + "T00:00:00Z");
const newest = Date.now() - cfg.maxDaysSincePush * 864e5;
const kept = [...map.values()].filter(
  (it) =>
    it.stargazers_count >= cfg.minStars &&
    Date.parse(it.pushed_at || 0) >= newest &&
    Date.parse(it.created_at || 0) >= createdCutoff   // 只留窗口内新建的项目
);

const fresh = [];
const old = [];
for (const it of kept) {
  if (seen.ids[it.full_name]) old.push(it.full_name);
  else fresh.push({
    full_name: it.full_name,
    html_url: it.html_url,
    description: (it.description || "").trim(),
    stars: it.stargazers_count,
    forks: it.forks_count,
    language: it.language || "",
    topics: it.topics || [],
    created_at: it.created_at,
    pushed_at: it.pushed_at,
    license: it.license?.spdx_id || "",
    archived: !!it.archived,
  });
}

fresh.sort((a, b) => b.stars - a.stars);

// 当天累加：同一天多次跑（手动/重试/定时）要并集，不能把早上的覆盖掉
const itemsPath = path.join(DATA, `items-${TODAY}.json`);
const prev = fs.existsSync(itemsPath) ? JSON.parse(fs.readFileSync(itemsPath, "utf8")) : { items: [] };
const byName = new Map((prev.items || []).map((i) => [i.full_name, i]));
for (const it of fresh) byName.set(it.full_name, it);
const merged = [...byName.values()].sort((a, b) => b.stars - a.stars);
fs.writeFileSync(itemsPath, JSON.stringify({
  date: TODAY, queries: QUERIES, scanned: map.size, kept: kept.length,
  fresh: fresh.length, total: merged.length, deduped: old.length, items: merged,
}, null, 1), "utf8");

for (const it of fresh) seen.ids[it.full_name] = TODAY;
const keys = Object.keys(seen.ids);
if (keys.length > cfg.seenLimit) {
  const sorted = keys.sort((a, b) => String(seen.ids[a]).localeCompare(String(seen.ids[b])));
  for (const k of sorted.slice(0, keys.length - cfg.seenLimit)) delete seen.ids[k];
}
seen.updatedAt = new Date().toISOString();
fs.writeFileSync(seenPath, JSON.stringify(seen, null, 1), "utf8");

console.log(`[done] scanned=${map.size} kept=${kept.length} fresh=${fresh.length} deduped=${old.length}`);
console.log(`[out] ${itemsPath}`);
