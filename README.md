# gh-daily-intel

每天从 GitHub 抓新项目 → 去重 → 出一份中文分类清单。

## 本地跑

```bash
node run.mjs            # 抓取 + 渲染
node run.mjs 2026-12-08 # 只重渲染某一天
```

产物：`data/items-<date>.json`（原始数据）、`data/seen.json`（去重账本）、`out/<date>.md`（给人看的清单）。

## 中文说明（可选）

清单里的「说明」默认用中文缓存 `data/zh-cache.json`；没有缓存的条目显示英文原描述。

自动翻译（OpenAI 兼容接口，任何一家都行）：

```bash
TRANSLATE_BASE_URL=http://127.0.0.1:3065/v1 \
TRANSLATE_API_KEY=你的key \
TRANSLATE_MODEL=deepseek-4.1-flash \
node src/translate.mjs 2026-12-08 30
```

- 批量 10 条一问，每批落盘，中断不丢
- 翻过的永久进缓存，同一仓库不会再翻第二遍（省钱）
- **没配 `TRANSLATE_BASE_URL` 就不翻**，直接出英文原文，不会因为没 key 就出不了清单

## 改输出多少条

`config.json` 的 `maxItems`（默认 30）。抓取仍然全量存进 `data/items-<date>.json`，只是渲染时取星数前 N。

## 放到 GitHub 上定时跑

1. 新建仓库（**public 才不吃 2000 分钟额度**）
2. `Settings → Secrets and variables → Actions` 加 `GH_PAT`（fine-grained PAT，只给 public repo 的读权限 + 本仓库的 contents:write）
3. 推上去，`Actions → gh-daily-intel → Run workflow` 手动跑一次
4. 之后每天 UTC 23:00（北京 07:00）自动跑，结果直接 commit 回仓库

## 设计上的几条

- **零依赖**：只用 Node 内置 `fetch`，不装任何包，Actions 里 `setup-node` 后直接跑。
- **去重靠 `data/seen.json`**：见过的 `full_name` 永久记着，第二次出现不再进清单。这个文件要一起提交，否则每天都是"新增"。
- **不调 LLM**：`src/fetch.mjs` 只负责拿事实（星数/描述/语言/许可），`src/render.mjs` 只做分类和排版。要中文翻译再加一层，别把抓取和翻译耦合在一起。
- **限速**：无 token 时 GitHub Search API 是 10 次/分钟，代码里每次请求间隔 1.2 秒；有 token 是 30 次/分钟。
- **改抓什么**：只动 `config.json` 的 `queries`，支持 `{created}` / `{pushed}` 两个日期占位符。
- **不抓老项目**：`fetch.mjs` 里有一道 `created_at >= createdAfterDays` 的硬过滤。不加这道的话，`pushed:>` 那类查询会把 ollama、langchain 这些常年活跃的老仓库刷进「新项目」，第一版就踩了这个坑。
- **匿名限流**：GitHub Search API 未带 token 是 10 次/分钟，代码里有 1.2 秒间隔 + 20 秒重试；8 个查询跑满会撞到一次 403 再自愈。要一次跑干净就配 `GH_PAT`。
