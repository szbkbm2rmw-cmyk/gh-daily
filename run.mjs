// 一条命令跑完：抓 -> 去重 -> 出中文清单
import { execFileSync } from "node:child_process";
import path from "node:path";
const ROOT = import.meta.dirname;
function step(name, args) {
  console.log(`\n=== ${name} ===`);
  execFileSync(process.execPath, args, { stdio: "inherit", cwd: ROOT, env: process.env });
}
step("fetch", [path.join(ROOT, "src/fetch.mjs")]);
step("render", [path.join(ROOT, "src/render.mjs"), ...process.argv.slice(2)]);
