#!/usr/bin/env node
// 下一个 issue 编号：扫 .issue/ISSUE-*.md 取最大号 +1。只读，不建文件——取号后立即落盘，编号即文件名。
// stdout 单行 JSON：{ok:true,data}|{ok:false,error,hint}。
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = join(ROOT, ".issue");

const usage = `用法: next-issue-id.mjs [--help]
  扫 .issue/ISSUE-*.md 输出下一个编号（ISSUE-001 起，3 位补零）。
  data: {id:"ISSUE-007", n:7, path:".issue/ISSUE-007.md"}`;
const out = (obj) => console.log(JSON.stringify(obj));
const fail = (error, hint) => { out({ ok: false, error, hint }); process.exit(1); };

const cmd = process.argv[2];
if (cmd === "--help" || cmd === "-h") { console.log(usage); process.exit(0); }
if (cmd !== undefined) fail("unknown_command", `本脚本无子命令；多余参数 ${JSON.stringify(cmd)}；--help 看用法`);

let max = 0;
if (existsSync(DIR)) {
  for (const name of readdirSync(DIR)) {
    const m = /^ISSUE-(\d+)\.md$/.exec(name);
    if (m) max = Math.max(max, Number(m[1]));
  }
}
const n = max + 1;
const id = `ISSUE-${String(n).padStart(3, "0")}`;
out({ ok: true, data: { id, n, path: `.issue/${id}.md` } });
