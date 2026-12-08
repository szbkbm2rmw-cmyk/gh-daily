// data/items-<date>.json -> out/<date>.md 中文清单
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA = path.join(ROOT, "data");
const OUT = path.join(ROOT, "out");
fs.mkdirSync(OUT, { recursive: true });

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const zhPath = path.join(DATA, "zh-cache.json");
const zh = fs.existsSync(zhPath) ? JSON.parse(fs.readFileSync(zhPath, "utf8")) : {};

const argDate = process.argv[2];
const files = fs.readdirSync(DATA).filter((f) => /^items-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
if (!files.length) { console.error("没有 items-*.json，先跑 node run.mjs"); process.exit(1); }
const file = argDate ? `items-${argDate}.json` : files.at(-1);
const payload = JSON.parse(fs.readFileSync(path.join(DATA, file), "utf8"));

const maxItems = Number(cfg.maxItems || 30);
const items = payload.items.slice(0, maxItems);

// 按 topics + 描述关键词归类
const RULES = [
  ["AI 与智能体", /(^|[-_ ])(ai|llm|gpt|agent|rag|mcp|prompt|assistant)([-_ ]|$)/i],
  ["命令行工具", /(^|[-_ ])(cli|terminal|shell|tui|command)([-_ ]|$)/i],
  ["前端", /(react|vue|svelte|css|tailwind|frontend|ui-kit|threejs)/i],
  ["后端与数据", /(backend|api server|database|sql|postgres|sqlite|redis|queue|storage)/i],
  ["游戏与图形", /(game|engine|godot|unity|sprite|graphics|shader|blender)/i],
  ["部署运维", /(docker|kubernetes|k8s|devops|ci\/cd|deploy|self-host)/i],
  ["安全与逆向", /(security|exploit|pentest|crypt|vuln|malware|reverse|root|jailbreak)/i],
  ["移动端", /(android|ios|flutter|react-native|mobile|x86|windows)/i],
  ["开发效率", /(vscode|editor|plugin|extension|formatter|linter|git|skill)/i],
];
function classify(it) {
  const hay = [it.full_name, it.description, ...(it.topics || [])].join(" ");
  for (const [name, re] of RULES) if (re.test(hay)) return name;
  return "其他";
}

const groups = new Map();
for (const it of items) {
  const g = classify(it);
  if (!groups.has(g)) groups.set(g, []);
  groups.get(g).push(it);
}
const order = [...RULES.map((r) => r[0]), "其他"].filter((g) => groups.has(g));

const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(n));
const esc = (s) => String(s || "").replace(/\|/g, "\\|").replace(/\n/g, " ").slice(0, 160);
const zhHit = items.filter((it) => zh[it.full_name]).length;

let md = `# GitHub 新项目日报 · ${payload.date}\n\n`;
const total = payload.total || payload.items.length;
md += `> 扫了 ${payload.scanned} 个仓库，命中 ${payload.kept} 个；今天累计 **${total} 个新项目**（本轮新抓 ${payload.fresh}，历史已见 ${payload.deduped} 跳过）。\n`;
md += `> 本期取星数前 ${items.length} 个；中文说明覆盖 ${zhHit}/${items.length}（没有中文的显示英文原描述）。\n`;
md += `> 生成时间 ${new Date().toISOString()} · 数据源 GitHub Search API\n\n`;

if (!items.length) {
  md += `今天没有新的。\n`;
} else {
  md += `## 速览\n\n| 分类 | 数量 | 代表作 |\n|---|---|---|\n`;
  for (const g of order) {
    const list = groups.get(g);
    md += `| ${g} | ${list.length} | \`${list[0].full_name}\` |\n`;
  }
  md += `\n`;
  for (const g of order) {
    const list = groups.get(g);
    md += `## ${g}（${list.length}）\n\n`;
    md += `| ★ | 仓库 | 说明 | 语言 | 许可 |\n|---|---|---|---|---|\n`;
    for (const it of list) {
      const desc = zh[it.full_name] || esc(it.description) || "（作者没写描述）";
      md += `| ${fmt(it.stars)} | [${it.full_name}](${it.html_url}) | ${esc(desc)} | ${it.language || "-"} | ${it.license || "-"} |\n`;
    }
    md += `\n`;
  }
}

const outFile = path.join(OUT, `${payload.date}.md`);
fs.writeFileSync(outFile, md, "utf8");
console.log(`[render] ${outFile}  (${items.length} 条, ${order.length} 分类, 中文 ${zhHit}/${items.length})`);
