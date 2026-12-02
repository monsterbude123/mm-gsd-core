#!/usr/bin/env node
// 五步环轮换状态机：next（选格，幂等）/ land（收尾）/ status（查看）。
// 状态落 .issue/rotation-state.json（不入库）。stdout 只回单行 JSON：{ok:true,data}|{ok:false,error,hint}。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CYCLE = ["discuss", "plan", "exec", "verify", "ship"];
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const STATE = join(ROOT, ".issue", "rotation-state.json");

const usage = `用法: next-stage.mjs <next|land|status|--help>
  next   选下一个格子（与上次完成的不同；本轮 land 前重复调用返回同一格）
  land   收尾本轮：current 记入 history 并成为 last（零发现也要调）
  status 打印当前状态
状态文件: .issue/rotation-state.json`;

const out = (obj) => console.log(JSON.stringify(obj));
const fail = (error, hint) => { out({ ok: false, error, hint }); process.exit(1); };

function load() {
  if (!existsSync(STATE)) return { version: 1, last: null, current: null, history: [] };
  let raw;
  try { raw = JSON.parse(readFileSync(STATE, "utf8")); }
  catch { return fail("state_corrupt", `${STATE} 不是合法 JSON；删除该文件即从 ${CYCLE[0]} 重开一轮`); }
  if (typeof raw !== "object" || raw === null || !("last" in raw) || !("current" in raw))
    return fail("state_corrupt", `${STATE} 缺 last/current 字段；删除该文件重开一轮`);
  if (raw.last !== null && !CYCLE.includes(raw.last))
    return fail("state_corrupt", `last=${JSON.stringify(raw.last)} 不属五格；删除该文件重开一轮`);
  if (raw.current !== null && !CYCLE.includes(raw.current))
    return fail("state_corrupt", `current=${JSON.stringify(raw.current)} 不属五格；删除该文件重开一轮`);
  return { version: 1, last: null, current: null, history: [], ...raw };
}

function save(s) {
  mkdirSync(dirname(STATE), { recursive: true });
  s.updated_at = new Date().toISOString();
  writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n");
}

const cmd = process.argv[2];
if (!cmd || cmd === "--help" || cmd === "-h") { console.log(usage); process.exit(cmd ? 0 : 1); }

if (cmd === "status") { out({ ok: true, data: load() }); process.exit(0); }

if (cmd === "next") {
  const s = load();
  if (s.current) { out({ ok: true, data: { stage: s.current, reused: true, last: s.last } }); process.exit(0); }
  const stage = s.last === null ? CYCLE[0] : CYCLE[(CYCLE.indexOf(s.last) + 1) % CYCLE.length];
  s.current = stage;
  save(s);
  out({ ok: true, data: { stage, reused: false, last: s.last } });
  process.exit(0);
}

if (cmd === "land") {
  const s = load();
  if (s.current) {
    const stage = s.current;
    s.history.push({ stage, landed_at: new Date().toISOString() });
    s.last = stage;
    s.current = null;
    save(s);
    out({ ok: true, data: { stage, advanced: true } });
  } else {
    out({ ok: true, data: { already_landed: true, last: s.last } });
  }
  process.exit(0);
}

fail("unknown_command", `未知子命令 ${JSON.stringify(cmd)}；--help 看用法`);
