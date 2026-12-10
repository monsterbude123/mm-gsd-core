// 遥测聚合 —— observe 环的诊断入口。
//
// 为什么独立成文件:聚合逻辑只在 --stats 模式才需要,是典型的「按需引用的内容」。
// 留在主脚本里时它推着主脚本顶破 700 上限(本轮实测 731)。
//
// 它回答三个问题:失败率多高、哪处反复失败(死锁嫌疑)、报得最多的错误类型(最该修的地方)。
// 第三个问题要求 failures **带原因** —— 所以早退路径必须也把原因写进遥测
// (见 gsd-state-check.mjs 的 die()),否则排行里 97% 是「无消息」,整个入口失明。

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { SUBAGENT_TOOLS } from "../hooks/hook-coverage.mjs";
import {
  renderFrictionOverview,
  computeEfficiency, renderEfficiencyOverview,
  summarizeRunsWindow, renderRunsEfficiency,
  computeInstanceIdentity, renderInstanceOverview, normalizeTelemetryPath,
  judgeReuse, renderReuseJudge,
} from "./telemetry-view.mjs";

// 子代理工具名单源(I-031/#43):原来三处各写一份且已漂移 —— 认 Task+Agent 的记录侧、
// 只认 Task 的统计侧,562 条派发行统计恒 0。现在只认 hook-coverage.mjs 那一份,
// 且比较一律小写归一(宿主差异只在大小写:I-034 MiniMax 是 task,不是 Task)。
const isSubagentRow = (r) => {
  const tool = String(r?.tool ?? "").toLowerCase();
  return SUBAGENT_TOOLS.some((s) => s.toLowerCase() === tool);
};

/** 读遥测文件;读不到返回空数组 */
export function readRows(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

/**
 * 聚合并返回可打印的结论。
 *
 * 沙箱记录单独算:自测沙箱里的失败是**正常的**(那是在故意造失败),
 * 混进「最该修的地方」排行会把诊断入口淹掉。靠 sandbox 标记区分,不靠猜路径。
 */
export function aggregate(rows, { scope, all }) {
  // 沙箱判定:优先看显式标记(sandbox:true),再看路径特征作为**兜底**。
  // 兜底是为历史记录准备的 —— 标记只从引入之后生效,之前几千条没有标记。
  // 兜底宁可误判:把一条真项目记录当成沙箱排除,只是少看一次;
  // 反过来把沙箱当真项目,会让「反复失败」排行被自测噪声淹掉。
  const isSandbox = (r) => r.sandbox === true || /[\\/]Temp[\\/]mm(c|gsd)[-/\\]|[\\/]tmp[\\/]mm/i.test(r.cwd ?? "");
  const sandbox = rows.filter(isSandbox);
  const real = rows.filter((r) => !isSandbox(r));
  const only = all ? real : real.filter((r) => r.cwd === scope);
  const bad = only.filter((r) => r.exit === 1);
  const byMode = {};
  for (const r of only) byMode[r.mode] = (byMode[r.mode] ?? 0) + 1;
  const stuck = {};
  for (const r of bad) stuck[r.cwd] = (stuck[r.cwd] ?? 0) + 1;
  const top = {};
  for (const r of bad) for (const m of r.errors ?? []) { const k = m.replace(/"[^"]*"/g, '"…"').slice(0, 40); top[k] = (top[k] ?? 0) + 1; }
  const silent = bad.filter((r) => !(r.errors ?? []).length && !(r.warnings ?? []).length);
  return {
    sandboxCount: sandbox.length, only, bad, byMode, stuck, top, silent,
    scopeName: all ? "全部项目" : "当前项目",
  };
}

/**
 * --stats 模式:读用户级遥测日志,打印聚合视图。
 *
 * 为什么搬到这里:它判/读的就是遥测聚合,规则与执行它的扫描放一起名实相符;
 * 主脚本贴着 700 上限(它还要装别的门禁),这段是纯 IO,搬走腾行数。
 */
export function runStats({ path, scope, all, log = console.log }) {
  const rows = readRows(path);
  if (!rows.length) {
    log("尚无运行记录(" + path + ")。");
    log("  检查器每跑一次会自动记一行;跑一次任意模式(默认/--plan/--phases/--worktrees)即产生。");
    return 0;
  }
  const a = aggregate(rows, { scope, all });
  log(render(a, path));
  // 34-02(REQ-70):执行耗时 P50/P95 与慢模式排行 —— 只吃 scope 过滤后的 only;
  // duration_ms 未积累的历史行不参与,全无样本时标「暂无数据」而不是 0(与 34-F5 同一纪律:不输出假数)
  log(renderRunsEfficiency(summarizeRunsWindow(a.only, all ? null : scope)).join("\n"));
  log("");
  return 0;
}

/**
 * 工具级遥测聚合(REQ-18 / 20-CONTEXT D-04)—— checker --stats --tools 的呈现内核。
 *
 * 用户三问各对应一个数:grep 了多少次、子代理派发与角色分布、每个子代理跑多久。
 * 近似时长的窗口终止符 = 该 cwd 的**下一个 Task 行**,末次派发标「进行中」(预审 F2:
 * 宿主无 PostToolUse/UserPromptSubmit 可作精确终止符);记录器只 append,推导只在聚合层。
 * 42-02(REQ-87)起单票时长按**实例**分段归集(每实例一段,替掉整票一个窗口)——
 * 仍是近似:本机没有实例结束信号,实例右界以「该实例的下一次派发」为准。
 * 观测面:不判红不评分,也不与 runs.jsonl 的门禁分析混流(量级差一个数量级)。
 */
const isPlanningToolOp = (r) => {
  if (!r || typeof r !== "object") return false;
  const tool = String(r.tool ?? "").toLowerCase();
  if (!["read", "write", "edit", "multiedit"].includes(tool)) return false;
  const target = String(r.brief ?? r.path ?? r.file ?? "");
  return /\.planning(?:[\\/]|$)/.test(target);
};

const isGrepToolOp = (r) => {
  const tool = String(r?.tool ?? "").toLowerCase();
  return tool === "grep" || (tool === "bash" && /\b(?:grep|rg)\b/.test(String(r?.brief ?? "")));
};

/**
 * 计算过程摩擦指标（纯函数，空输入/零调用安全返回全 0）。
 * - 过程工件操作次数占比: Read/Write/Edit 目标路径含 .planning/ 的调用占比
 * - 同项目连续独立代理派发次数: 同 cwd 下连续触发 Task 的复派次数
 */
export function computeToolFriction(rows) {
  const list = Array.isArray(rows) ? rows.filter((r) => r && typeof r === "object") : [];
  if (!list.length) {
    return {
      totalCalls: 0,
      planningOps: 0,
      planningRatio: 0,
      grepCalls: 0,
      taskCalls: 0,
      consecutiveTaskDispatches: 0,
      maxConsecutiveTasks: 0,
    };
  }
  let planningOps = 0;
  let grepCalls = 0;
  let taskCalls = 0;
  const byCwd = new Map();
  for (const r of list) {
    if (isPlanningToolOp(r)) planningOps++;
    if (isGrepToolOp(r)) grepCalls++;
    if (isSubagentRow(r)) taskCalls++;
    const k = String(r.cwd ?? "(未知项目)");
    if (!byCwd.has(k)) byCwd.set(k, []);
    byCwd.get(k).push(r);
  }
  let consecutiveTaskDispatches = 0;
  let maxConsecutiveTasks = 0;
  for (const rs of byCwd.values()) {
    let streak = 0;
    for (const r of rs) {
      if (isSubagentRow(r)) {
        streak++;
        if (streak > maxConsecutiveTasks) maxConsecutiveTasks = streak;
        if (streak >= 2) consecutiveTaskDispatches++;
      } else {
        streak = 0;
      }
    }
  }
  const totalCalls = list.length;
  const planningRatio = totalCalls > 0 ? Math.round((planningOps / totalCalls) * 100) : 0;
  return {
    totalCalls,
    planningOps,
    planningRatio,
    grepCalls,
    taskCalls,
    consecutiveTaskDispatches,
    maxConsecutiveTasks,
  };
}

export function runToolStats({ path, log = console.log }) {
  const rows = readRows(path);
  if (!rows.length) {
    log("尚无工具日志(" + path + ")。");
    log("  跑 install --hooks 装上工具遥测(PreToolUse 机械记录,零上下文污染)后自然积累,再回来看 --stats --tools。");
    for (const line of renderFrictionOverview(computeToolFriction([]))) log(line);
    for (const line of renderEfficiencyOverview(computeEfficiency([]))) log(line);
    for (const line of renderInstanceOverview(computeInstanceIdentity([]))) log(line);
    // 遥测文件不存在或零行 → 判红档位无从谈起,仍返回 0(不拿空数据判红)
    for (const line of renderReuseJudge(judgeReuse([]))) log(line);
    return 0;
  }
  const byCwd = new Map();
  for (const r of rows) {
    const k = String(r.cwd ?? "(未知项目)");
    if (!byCwd.has(k)) byCwd.set(k, []);
    byCwd.get(k).push(r);
  }
  // 42-02(REQ-87):实例身份归并与三个数 —— 算术在 telemetry-view.mjs,这里只做接线与渲染。
  const ident = computeInstanceIdentity(rows);
  // 42-03(REQ-88):复用纪律判定 —— 算术在 telemetry-view.mjs,这里只做接线、渲染与**退出码**。
  // 退出码:有红项 → 1,否则 0。调用方 gsd-state-check.mjs 已是 process.exit(runToolStats(...)),
  // 那一行不改 —— 退出码自动跟着走。门禁落在使用方自己的机器上(repo health 保持封闭,
  // 没有哪个 check 读用户级遥测 —— 42-RESEARCH §3 的实测结论)。
  const judge = judgeReuse(rows, ident);
  const L = [
    `\nmm-gsd 工具日志(${rows.length} 行,${byCwd.size} 个项目;日志 ${path})`,
    "  时长为近似值:窗口 = 实例首段 → 该实例的下一次派发,单票时长按各实例分段归集(近似,宿主无实例结束信号) —— 观测面;本命令另附复用纪律判定(见下),那一块**会判红**",
    ...renderFrictionOverview(computeToolFriction(rows)),
    // 34-02(REQ-70):resume 复用率与 context-thrash —— 与摩擦概览并排,同一观测面纪律
    ...renderEfficiencyOverview(computeEfficiency(rows)),
    // 42-02(REQ-87):实例身份 + 三个数 —— 复用率口径不动(取不到仍是「不可得」),推断档另起一行标明
    ...renderInstanceOverview(ident),
    // 42-03(REQ-88):复用纪律判定 —— 这一块**会判红**:观测档违规 → 本命令退出码非 0
    ...renderReuseJudge(judge),
  ];
  for (const [cwd, rs] of byCwd) {
    const cf = computeToolFriction(rs);
    const tasks = rs.filter((r) => isSubagentRow(r));
    const byType = {};
    for (const t of tasks) { const k = String(t.subagent_type ?? "(未标)"); byType[k] = (byType[k] ?? 0) + 1; }
    // 单票时长:按**实例**分段(替掉「Task 行 → 下一个 Task 行」的整票一个窗口;仍是近似)
    const cwdKey = normalizeTelemetryPath(cwd);
    const tickets = ident.ticketDurations.filter((t) => t.cwd === cwdKey);
    const dur = tickets.length
      ? tickets.map((t) => `${t.label} ${Math.round(t.totalMs / 60000)}m(${t.segments} 段${t.open ? ",末段进行中" : ""})`).join("  ")
      : "(无带票号的派发行)";
    L.push(`\n  ${cwd}`);
    L.push(`    grep ${cf.grepCalls} 次(Grep 行 + Bash 含 grep/rg)   派发 ${cf.taskCalls} 次(${Object.entries(byType).map(([k, v]) => k + "×" + v).join(", ") || "无"})`);
    L.push(`    过程工件操作 ${cf.planningRatio}% (${cf.planningOps}/${cf.totalCalls})   连续派发 ${cf.consecutiveTaskDispatches} 次   单票时长(按实例分段,近似时长): ${dur}`);
  }
  log(L.join("\n"));
  log("");
  return judge.reds.length ? 1 : 0;
}

/**
 * phase 的过程健康三数:票数 / 受阻票数 / 缺口数。
 *
 * **量的来源是 phase 自己的工件历史(`.planning/` 下已落盘的文件),不是遥测**:
 * 用户 2026-10-22 的口径是「遥测不记状态机的推导结果,declared/derived/phase 保持 null」,
 * 而按 phase 统计恰恰需要 phase 维度 —— 所以这里数工件,不去给遥测加维度。
 *
 * **它测的是过程健康,不是质量** —— 代理指标与真目标之间有偏差,打印时必须带这个标注,
 * 否则半年后它会被当成质量分用。
 *
 * 「首次过门禁的轮数」不做:重跑验收会覆盖同一份 VERIFICATION,拿不到轮数;
 * 拿一个假的轮数比不报更坏(它会让人以为「轮数」已经被测过了)。
 */
export function phaseHealth(root, phase) {
  const dir = join(root, ".planning");
  let names = [];
  try { names = readdirSync(dir); } catch { return { tickets: 0, blocked: 0, gaps: 0 }; }
  const own = (f) => f.startsWith(phase + "-");
  const read = (f) => readFileSync(join(dir, f), "utf8");
  let blocked = 0;
  for (const f of names.filter((f) => own(f) && f.endsWith("-SUMMARY.md"))) {
    const st = read(f).match(/^status:\s*"?([^"\n]*)"?\s*$/m)?.[1]?.trim();
    if (st === "halted") blocked++;              // 受阻的票:进过一次 exec 却没走完
  }
  let gaps = 0;
  for (const f of names.filter((f) => own(f) && f.endsWith("-VERIFICATION.md"))) {
    gaps += new Set([...read(f).matchAll(/\bG-\d+-\d+\b/g)].map((m) => m[0])).size;
  }
  return { tickets: names.filter((f) => own(f) && f.endsWith("-PLAN.md")).length, blocked, gaps };
}

/**
 * 把聚合结果渲染成人读的诊断视图。
 *
 * 三样最有用的东西:失败率、反复失败的项目(死锁嫌疑)、高频报错类型(最该修的地方)。
 * 另加一条「零消息失败」计数 —— 它是**可观测性缺陷**的信号,不是内容问题,
 * 但它会让上面的排行失真,所以必须显式报出来而不是混在失败率里。
 */
export function render(a, logPath) {
  const { only, bad, byMode, stuck, top, silent, sandboxCount } = a;
  const L = [];
  L.push(`\nmm-gsd 运行记录(${only.length} 次,${a.scopeName};日志 ${logPath})`);
  if (sandboxCount) L.push(`  (另有 ${sandboxCount} 次沙箱自测记录已排除 —— 那是在故意造失败,不算项目问题)`);
  L.push("  模式分布:   " + Object.entries(byMode).map(([k, v]) => k + "×" + v).join("  "));
  const failRate = only.length ? ((bad.length / only.length) * 100).toFixed(0) : "0";
  L.push(`  门禁失败:   ${bad.length}/${only.length} 次 (${failRate}%)  —— 连续失败的位置就是它卡住的地方`);
  for (const [cwd, c] of Object.entries(stuck).filter(([, c]) => c >= 3))
    L.push(`  ⚠ 反复失败: ${cwd} 连挂 ${c} 次 —— 大概率是门禁要的东西这一步做不到(死锁),不是内容质量问题`);
  const topList = Object.entries(top).sort((x, y) => y[1] - x[1]).slice(0, 5);
  if (topList.length) { L.push("  高频报错:"); for (const [m, c] of topList) L.push("    " + c + "×  " + m); }
  if (silent.length) {
    const silentRate = bad.length ? ((silent.length / bad.length) * 100).toFixed(0) : "0";
    L.push(`  ⚠ ${silent.length} 次失败没留下原因(占失败的 ${silentRate}%)—— 门禁失明,上面的排行已失真`);
  }
  const last = only[only.length - 1];
  if (last) L.push("  最近一次:   " + new Date(last.ts).toLocaleString() + " · " + last.mode + " · exit=" + last.exit + (last.derived ? " · 推导=" + last.derived : ""));
  return L.join("\n");
}
