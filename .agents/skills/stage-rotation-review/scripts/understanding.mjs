#!/usr/bin/env node
// 演化理解锚点：get 读 / set 写 .issue/UNDERSTANDING.md 第一行的 <!-- anchor: sha -->。
// 理解正文由 agent 增量追加，本脚本只管锚点行（保证 git log 范围可续读）。
// stdout 只回单行 JSON：{ok:true,data}|{ok:false,error,hint}。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const FILE = join(ROOT, ".issue", "UNDERSTANDING.md");
const ANCHOR_RE = /^<!-- anchor: ([0-9a-f]{4,40}) -->/;

const usage = `用法: understanding.mjs <get|set [sha]|--help>
  get      读锚点（无文件或无锚点行回 null）
  set [sha] 把锚点写为 sha（缺省当前 HEAD；文件缺失则建骨架）
状态文件: .issue/UNDERSTANDING.md（第一行必须是锚点注释）`;

const out = (obj) => console.log(JSON.stringify(obj));
const fail = (error, hint) => { out({ ok: false, error, hint }); process.exit(1); };

function headSha() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  } catch (e) {
    return fail("git_error", `git rev-parse --short HEAD 失败：${String(e.message).slice(0, 120)}`);
  }
}

const cmd = process.argv[2];
if (!cmd || cmd === "--help" || cmd === "-h") { console.log(usage); process.exit(cmd ? 0 : 1); }

if (cmd === "get") {
  if (!existsSync(FILE)) { out({ ok: true, data: { anchor: null, exists: false } }); process.exit(0); }
  const first = readFileSync(FILE, "utf8").split(/\r?\n/, 1)[0] ?? "";
  const m = ANCHOR_RE.exec(first);
  out({ ok: true, data: { anchor: m ? m[1] : null, exists: true } });
  process.exit(0);
}

if (cmd === "set") {
  const sha = process.argv[3] ?? headSha();
  if (!/^[0-9a-f]{4,40}$/.test(sha))
    fail("bad_sha", `sha=${JSON.stringify(sha)} 不是短/长十六进制 commit id`);
  if (!existsSync(FILE)) {
    mkdirSync(dirname(FILE), { recursive: true });
    writeFileSync(FILE, `<!-- anchor: ${sha} -->\n# 演化理解（增量追加；旧节不改；锚点行保持第一行）\n`);
    out({ ok: true, data: { anchor: sha, created: true } });
    process.exit(0);
  }
  const lines = readFileSync(FILE, "utf8").split(/\r?\n/);
  if (ANCHOR_RE.test(lines[0] ?? "")) lines[0] = `<!-- anchor: ${sha} -->`;
  else lines.unshift(`<!-- anchor: ${sha} -->`);
  writeFileSync(FILE, lines.join("\n"));
  out({ ok: true, data: { anchor: sha, created: false } });
  process.exit(0);
}

fail("unknown_command", `未知子命令 ${JSON.stringify(cmd)}；--help 看用法`);
