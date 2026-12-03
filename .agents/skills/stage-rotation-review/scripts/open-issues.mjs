#!/usr/bin/env node
// 未处理 issue 查询 + INDEX 格式门禁。
//
// 为什么存在:INDEX 加状态列之后,评审入口要能**一次拿到待处理清单**,
// 已 done/wontfix/dup 的不再逐个重新审计(重复审计是最贵的浪费)。
// 同时它兼做格式门禁 —— 状态列是机读字段,列数错/词表外的状态会让过滤静默失效,
// 那等于没有状态标记,所以解析失败必须 fail loud,不能 catch 吞掉。
//
// stdout 单行 JSON:{ok:true,data}|{ok:false,error,hint}。cwd 无关(按脚本自身位置定位仓库根)。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = join(ROOT, ".issue");
const INDEX = join(DIR, "INDEX.md");

// 状态词表:与 INDEX.md 顶部的说明行保持一致。新增状态必须同时改这里和 INDEX 说明。
const STATUSES = ["open", "done", "wontfix", "dup"];
const ROW = /^ISSUE-(\d{3})\s*\|\s*(\S+)\s*\|\s*(\S+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(\S+)\s*$/;

const usage = `用法: open-issues.mjs [--list] [--all] [--help]
  解析 .issue/INDEX.md 的状态列,输出待处理清单(兼格式门禁:列数/词表/死引用错即 exit 1)。
  --list  人读逐行(默认 JSON 单行)
  --all   连同已处理条目一起输出
  data: {open:[id], skipped:[{id,status}], counts:{...}, unregistered:[id], missing:[id]}`;
const out = (obj) => console.log(JSON.stringify(obj));
const fail = (error, hint) => { out({ ok: false, error, hint }); process.exit(1); };

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) { console.log(usage); process.exit(0); }
const unknown = args.filter((a) => !["--list", "--all"].includes(a));
if (unknown.length) fail("unknown_argument", `不认识的参数:${unknown.join(" ")};--help 看用法`);

if (!existsSync(INDEX)) fail("index_missing", `.issue/INDEX.md 不存在:${INDEX} —— 先按 SKILL 步骤 7 建索引再跑`);

const lines = readFileSync(INDEX, "utf8").split(/\r?\n/);
const rows = [];
const errors = [];
const seen = new Set();

for (const [i, raw] of lines.entries()) {
  const line = raw.trim();
  if (!line.startsWith("ISSUE-")) continue;           // 标题/词表说明/空行不是数据行
  const m = ROW.exec(line);
  if (!m) { errors.push(`第 ${i + 1} 行不是 6 列(状态是第 2 列):${line}`); continue; }
  const [, num, status, stage, , , date] = m;   // m[4]=类别(占位不用), m[5]=标题, m[6]=日期
  const id = `ISSUE-${num}`;
  if (!STATUSES.includes(status)) errors.push(`${id} 状态 "${status}" 不在词表内(合法:${STATUSES.join("/")})`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(`${id} 日期不是 YYYY-MM-DD:${date}`);
  if (seen.has(id)) errors.push(`${id} 在 INDEX 里出现两次`);
  seen.add(id);
  rows.push({ id, status, stage, title: line.split("|")[4]?.trim() ?? "", date });
}
if (!rows.length && !errors.length) fail("index_empty", "INDEX.md 里一条 ISSUE 行都没有 —— 空索引当「无待办」是假绿,先落 issue 再跑");

// 对账:文件与索引双向核对(漏登记会让取号/查重看不见它,死引用会让评审追一个不存在的条目)
const files = existsSync(DIR)
  ? readdirSync(DIR).filter((n) => /^ISSUE-\d+\.md$/.test(n)).map((n) => n.replace(/\.md$/, ""))
  : [];
const unregistered = files.filter((f) => !seen.has(f));
const missing = [...seen].filter((f) => !files.includes(f));
for (const id of unregistered) errors.push(`${id}.md 存在但 INDEX 无此行 —— 漏登记`);
for (const id of missing) errors.push(`INDEX 有 ${id} 但 ${id}.md 不存在 —— 死引用`);

// 门禁:任何一条格式/对账错误都判红。状态列一旦解析错,过滤就静默失效 = 等于没有状态标记。
if (errors.length) fail("index_invalid", errors.join("\n  "));

const open = rows.filter((r) => r.status === "open").map((r) => r.id);
const skipped = rows.filter((r) => r.status !== "open").map(({ id, status }) => ({ id, status }));
const counts = { total: rows.length };
for (const s of STATUSES) counts[s] = rows.filter((r) => r.status === s).length;

const data = { open, counts, unregistered, missing };
if (args.includes("--all")) data.rows = rows;
if (args.includes("--list")) {
  for (const r of rows) console.log(`${r.status === "open" ? "[ ]" : "[x]"} ${r.id} (${r.status}, ${r.stage}) ${r.title}`);
  console.log(`\n待处理 ${open.length} / 共 ${rows.length};已跳过 ${skipped.length} 条非 open`);
  process.exit(0);
}
out({ ok: true, data });
