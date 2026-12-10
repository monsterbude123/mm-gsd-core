// 工具遥测看板视图 —— 把本机遥测行聚成「按天柱状图 + 工具分布」所需的纯数据。
//
// 为什么单独成文件:看板要的是**按本地日**的序列(22-CONTEXT D-03),
// checker --stats --tools 要的是运行/派发统计(按次、按角色)。两套口径混在一个文件里,
// 迟早有一边被另一边的归一规则污染 —— 所以这里只放看板这一套。
// 34-02 起另放执行效率口径(耗时分位/resume 复用率/context-thrash):终端 --stats 与看板
// /api/state.telemetry 消费同一批纯函数(summarizeRunsWindow/computeEfficiency),口径只此一份。
//
// 为什么不叫 aggregate:references/telemetry-aggregate.mjs 已导出 aggregate(运行/失败口径),
// 同名不同义会让两个模块的 import 混在一起(22-01 PLAN ③ 明令)。
//
// 纯函数、顶层零 I/O:本模块在 references/ 下,会被 R-16 真导入(tools/module-registry.mjs:57-68),
// 顶层有副作用会把整场 health 搞假绿(顶层 exit → 后面所有门禁都没跑却显示全绿)。
// 读文件在调用方做(看板现读现算,不缓存、不外发)。
//
// 导出名避开 check/validate 前缀:那两个前缀在 references/ 里意味着「这是 mmc 门禁模块」,
// 要在 tools/gate-cases.json 的 _modules 登记 —— 本模块不是门禁。

/**
 * 路径归一:反斜杠转正斜杠、去尾斜杠、转小写。
 *
 * 为什么必须归一(D-03 钉死):遥测行里的 cwd 是宿主进程的 cwd,Windows 上同一个目录可能
 * 写成 `C:\Work\Proj`、`c:/work/proj`、`C:\Work\Proj\`。直接等值比较会把全部行滤掉,
 * 看板于是永远是一张空图 —— 空图会被读成「图坏了」。
 *
 * @param {unknown} p 路径
 * @returns {string} 归一后的路径(非字符串入参 → 空串)
 */
function normalizePath(p) {
  return String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

/**
 * 路径归一(导出给聚合层复用同一把尺:两处各写一份归一化,迟早分叉)。
 * @param {unknown} p 路径
 * @returns {string} 归一后的路径
 */
export function normalizeTelemetryPath(p) {
  return normalizePath(p);
}

/**
 * 本地日键:把遥测行的 ts(UTC ISO 串)转成本地日期 `YYYY-MM-DD`。
 *
 * 为什么先转本地时间再取日期(D-03 钉死):ts 是 UTC ISO 串,直接 slice(0,10) 取的是
 * **UTC 日**。UTC 夜里的调用会落到相邻日,面板的「天」与用户直觉差一天。
 * getFullYear/getMonth/getDate 走的就是本地时区,正是要的语义。
 *
 * @param {unknown} ts 遥测行的时间戳
 * @returns {string|null} `YYYY-MM-DD`(月/日补零);时间戳坏了 → null(不猜日期)
 */
function localDayKey(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

/**
 * 按天聚合工具遥测行(只留本项目的)。
 *
 * 口径(D-03 钉死):
 *   1. 过滤:行 cwd 归一后与项目根**等值比较**,异 cwd 的行不计入(遥测是用户级的,
 *      里面混着别的项目的调用)。
 *   2. 切桶:命中行按**本地日**切(ts 是 UTC ISO 串,先转本地时间再取日期)。
 *   3. 桶键:`YYYY-MM-DD`,月/日补零(不补零时「2026-1-2」与「2026-01-02」是两个桶,
 *      前端按字符串排序也会错)。
 *   4. 空态:零命中时 series 为空且 empty=true —— 看板据此给文案,而不是画一张空图。
 *
 * @param {Array<{ts?: string, cwd?: string, tool?: string}>} rows 遥测行
 * @param {string} root 项目根(看板的 process.cwd())
 * @returns {{series: Array<{date: string, count: number}>, byTool: Record<string, number>, total: number, empty: boolean}}
 */
export function aggregateByDay(rows, root) {
  const want = normalizePath(root);
  const empty = { series: [], byTool: {}, total: 0, empty: true };
  if (!want) return empty; // 项目根没给 → 一行都不算(不拿空 cwd 去撞)

  const counts = new Map();
  const byTool = {};
  let total = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r !== "object") continue;
    if (normalizePath(r.cwd) !== want) continue; // 异 cwd 的行不计入
    const date = localDayKey(r.ts);
    if (!date) continue; // ts 坏了的行不计入(不猜日期,猜出来的桶是假的)
    total += 1;
    counts.set(date, (counts.get(date) ?? 0) + 1);
    const tool = String(r.tool ?? "").trim() || "(未标注)";
    byTool[tool] = (byTool[tool] ?? 0) + 1;
  }

  const series = [...counts.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([date, count]) => ({ date, count }));
  return { series, byTool, total, empty: total === 0 };
}

/**
 * 渲染「过程摩擦概览」区块（纯函数，零值安全降级）。
 * @param {{ totalCalls?: number, planningOps?: number, planningRatio?: number, grepCalls?: number, taskCalls?: number, consecutiveTaskDispatches?: number, maxConsecutiveTasks?: number }} [metrics]
 * @returns {string[]}
 */
export function renderFrictionOverview(metrics) {
  const m = metrics && typeof metrics === "object" ? metrics : {};
  const totalCalls = Number(m.totalCalls) || 0;
  const planningOps = Number(m.planningOps) || 0;
  const planningRatio = Number.isFinite(Number(m.planningRatio)) && totalCalls > 0
    ? Number(m.planningRatio)
    : 0;
  const grepCalls = Number(m.grepCalls) || 0;
  const taskCalls = Number(m.taskCalls) || 0;
  const consecutiveTaskDispatches = Number(m.consecutiveTaskDispatches) || 0;
  const maxConsecutiveTasks = Number(m.maxConsecutiveTasks) || 0;
  return [
    "  过程摩擦概览（观测面，不判红）:",
    `    · 过程工件操作次数占比: ${planningRatio}% (${planningOps}/${totalCalls})  [Read/Write/Edit .planning/]`,
    `    · 同项目连续独立代理派发次数: ${consecutiveTaskDispatches} 次（单段最长连派 ${maxConsecutiveTasks} 次，共 Task ${taskCalls} / Grep ${grepCalls}）`,
  ];
}

// ---- 34-02(REQ-70/71):执行效率与重复读 —— 纯数据聚合 + 文本呈现,终端 --stats 与看板同源 ----
// 宿主差异实测(34-02):ZCode 的子代理工具叫 Agent(mm-gsd-tools.jsonl 385 行 Agent / 0 行 Task),
// Claude Code 叫 Task;MiniMax Code 叫 task(I-034)。清单单源住 hooks/hook-coverage.mjs(I-031),
// 消费侧一律小写归一 —— 换宿主只换大小写,不改统计口径。

import { SUBAGENT_TOOLS } from "../hooks/hook-coverage.mjs";

const isSubagentTool = (tool) => {
  const t = String(tool ?? "").toLowerCase();
  return SUBAGENT_TOOLS.some((s) => s.toLowerCase() === t);
};
const THRASH_MIN_READS = 3;          // 同路径 Read≥3 次才算 thrash(REQ-70 口径)
const THRASH_TOP = 5;                // 呈现时只列最热的 5 处,总数另行报出
const SESSION_GAP_MS = 30 * 60 * 1000;

/**
 * 检查器自身运行耗时摘要(runs.jsonl 的 duration_ms)。
 * 分位用近邻秩(排序后取第 ceil(q/100·n) 个真实样本),不插值 —— 样本少时宁可给出真样本。
 * @returns {{measured: number, p50: number|null, p95: number|null, slow: Array<{ts, mode, cwd, duration_ms}>}}
 */
export function summarizeRunsWindow(rows, root = null, { topN = 5 } = {}) {
  const want = root ? normalizePath(root) : null;
  const hit = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object"
    && (!want || normalizePath(r.cwd) === want) && Number.isFinite(Number(r.duration_ms)));
  const ds = hit.map((r) => Number(r.duration_ms)).sort((a, b) => a - b);
  const q = (p) => (ds.length ? ds[Math.min(ds.length - 1, Math.max(0, Math.ceil((p / 100) * ds.length) - 1))] : null);
  const slow = [...hit]
    .sort((a, b) => Number(b.duration_ms) - Number(a.duration_ms))
    .slice(0, topN)
    .map((r) => ({ ts: r.ts, mode: r.mode, cwd: r.cwd, duration_ms: Number(r.duration_ms) }));
  return { measured: ds.length, p50: q(50), p95: q(95), slow };
}

/**
 * 子代理复用率与同路径重复读(context-thrash)。
 *
 * 复用率只在 resume_src 来源键真实出现过时才计算(预审 34-F5):宿主是否在 tool_input 传
 * 续跑键无仓内证据,没观测到键时 reuseRate = null —— 呈现层标「不可得」,绝不输出假的 0%。
 *
 * thrash 分组口径(预审 34-F6,行内无会话/进程标识):cwd × 归一化 target_path;
 * 「会话」用活动间隙近似 —— 同 cwd 的 Read 行间隔超 30 分钟即切新段(标准会话化启发式),
 * 每段内同路径 Read≥3 次记一处热点。历史行无 target_path 字段,自然不参与(不是丢数据)。
 */
export function computeEfficiency(rows, root = null) {
  const want = root ? normalizePath(root) : null;
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object"
    && (!want || normalizePath(r.cwd) === want));
  const agents = list.filter((r) => isSubagentTool(r.tool));
  const srcSeen = agents.filter((r) => r.resume_src).length;
  const resumed = agents.filter((r) => r.is_resume === true).length;
  const reuseRate = srcSeen > 0 && agents.length > 0 ? Math.round((resumed / agents.length) * 100) : null;
  const thrash = [];
  const readsByCwd = new Map();
  for (const r of list) {
    if (String(r.tool ?? "").toLowerCase() !== "read" || !r.target_path) continue;
    const t = Date.parse(r.ts);
    if (Number.isNaN(t)) continue;
    const k = String(r.cwd ?? "(未知项目)");
    if (!readsByCwd.has(k)) readsByCwd.set(k, []);
    readsByCwd.get(k).push({ t, path: String(r.target_path) });
  }
  for (const [cwd, reads] of readsByCwd) {
    reads.sort((a, b) => a.t - b.t);
    const cur = new Map();
    let prev = null;
    const flush = () => {
      for (const [p, c] of cur) if (c >= THRASH_MIN_READS) thrash.push({ cwd, path: p, reads: c });
      cur.clear();
    };
    for (const r of reads) {
      if (prev !== null && r.t - prev > SESSION_GAP_MS) flush();
      cur.set(r.path, (cur.get(r.path) ?? 0) + 1);
      prev = r.t;
    }
    flush();
  }
  thrash.sort((a, b) => b.reads - a.reads);
  return { agents: agents.length, resumed, reuseRate, thrashAll: thrash.length, thrash: thrash.slice(0, THRASH_TOP) };
}

/** --stats --tools 的执行效率文本块(与 renderFrictionOverview 并排;空数据也照印,标「不可得/暂无」) */
export function renderEfficiencyOverview(eff) {
  const e = eff && typeof eff === "object" ? eff : { agents: 0, resumed: 0, reuseRate: null, thrashAll: 0, thrash: [] };
  const L = ["  执行效率概览（观测面，不判红）:"];
  L.push(e.reuseRate === null
    ? `    · Agent resume 复用率: 不可得 —— ${e.agents} 次派发均未观测到续跑来源键(resume_src),不计 0%(预审 34-F5)`
    : `    · Agent resume 复用率: ${e.reuseRate}%(${e.resumed}/${e.agents} 次派发为 resume)`);
  if (!e.thrash?.length) {
    L.push("    · 同路径重复读(context-thrash): 暂无热点 —— target_path 自 34-02 起采集,历史行无此字段");
  } else {
    L.push(`    · 同路径重复读告警(Read≥${THRASH_MIN_READS}/会话;口径 cwd×归一化路径,会话=同 cwd 30 分钟无活动切分;共 ${e.thrashAll} 处,列前 ${e.thrash.length}):`);
    for (const t of e.thrash) L.push(`      ${t.reads}×  ${t.path}  (${t.cwd})`);
  }
  return L;
}

/** --stats(runs.jsonl)的耗时文本块;duration_ms 未积累时标「暂无数据」而不是 0 */
export function renderRunsEfficiency(rs) {
  const r = rs && typeof rs === "object" ? rs : { measured: 0, p50: null, p95: null, slow: [] };
  const L = ["  执行耗时(检查器自身 runs.jsonl;观测面,不判红):"];
  L.push(r.measured > 0
    ? `    · 耗时 P50 ${r.p50}ms / P95 ${r.p95}ms(${r.measured} 次含时长)`
    : "    · P50/P95 耗时: 暂无数据 —— duration_ms 自 34-02 起采集,历史行无此字段");
  for (const s of r.slow ?? []) L.push(`      慢模式 ${s.duration_ms}ms · ${s.mode} · ${s.cwd} · ${new Date(s.ts).toLocaleString()}`);
  return L;
}

// ---- 42-02(REQ-87):实例身份归并 + 三个数(方向级实例数 / 跨实例重复读 / 单票时长) ----
//
// 三档口径(D-04):**观测**(宿主给了稳定标识或续接标记,据它归并)、**推断**(宿主没给,
// 按方向键与仓库自身的复用纪律推)、**不可得**(方向键都认不出 → 单独计数,不进方向级计数)。
//
// 归并规则(PLAN 42-02 T2 ①,按 (cwd, fp) 分组、组内按 ts 排序):
//   · 行带 instance_id(宿主给的稳定标识)→ 同 id 的行归到同一个实例,记「观测」;
//   · 行不带 instance_id 但带 resume_src(宿主给的续接标记)→ 归并到本组当前未闭合的实例,记「观测」;
//   · 行两者都没有 → 新开一个实例,记「推断」。
//     **依据**:复用走 task_append、不走 task 新开(仓库自身的 I-036 纪律)——
//     所以没有续接标记的派发只能算新实例。这是可引用的出处,不是凭空猜。
//
// 计数口径:数**归并后的实例键**,不数宿主的 instance_id ——
// 按宿主 id 数在推断档下恒等于 1(每个实例只有一个 id),数出来是假的。

/** 实例归并档位(观测 / 推断 / 不可得) */
export const INSTANCE_SRC = Object.freeze({ observed: "观测", inferred: "推断", unavailable: "不可得" });

/**
 * 实例归并 + 三个数(纯函数,零 I/O)。
 *
 * @param {Array<{ts?: string, cwd?: string, tool?: string, fp?: string, tk?: string, instance_id?: string, resume_src?: string, target_path?: string}>} rows 遥测行
 * @param {string|null} [root] 项目根;给了就只算该项目的行
 * @returns {{
 *   rows: Array<object>, instances: Array<object>, directions: Array<object>, phases: Array<object>,
 *   crossInstance: Array<object>, withinInstance: Array<object>, ticketDurations: Array<object>,
 *   observed: number, inferred: number, unavailable: {rows: number, instances: number}
 * }}
 */
export function computeInstanceIdentity(rows, root = null) {
  const want = root ? normalizePath(root) : null;
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object"
    && (!want || normalizePath(r.cwd) === want));

  const byCwd = new Map();
  list.forEach((r, i) => {
    const k = normalizePath(r.cwd) || "(未知项目)";
    if (!byCwd.has(k)) byCwd.set(k, []);
    byCwd.get(k).push({ r, i });
  });

  const instances = [];
  const enriched = new Array(list.length);
  const reads = [];          // 带实例归属的读行(跨实例/同实例重复读的原料)
  let unavailableRows = 0;   // 方向键认不出的派发行数(不可得,单独计数)

  for (const [cwd, items] of byCwd) {
    items.sort((a, b) => {
      const ta = Date.parse(a.r.ts ?? ""), tb = Date.parse(b.r.ts ?? "");
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
      return a.i - b.i;   // 同一 ts 时按原序兜底:排序不许不稳定
    });
    const hostMap = new Map();      // 宿主 instance_id → 实例
    const groupCurrent = new Map(); // fp → 本组当前未闭合的实例
    const cwdInsts = [];
    let seq = 0;
    let current = null;              // 该 cwd 当前未闭合的实例(读行归属它)

    // roles/scans/briefs:白名单判定要读的三个面(42-03 追加)。
    // 为什么挂在实例上而不是行上:白名单是**对这个新开的实例**的声明,不是对某一行文字的声明 ——
    // 一个实例由多行派发构成,声明写在首行,挂在实例上才不会漏判。
    const newInst = (fp, tk, phase, key, src) => {
      const inst = { instance_key: key, cwd, fp, tk, phase, src, dispatches: 0, firstTs: null, lastTs: null, roles: [], scans: [], briefs: [] };
      cwdInsts.push(inst);
      instances.push(inst);
      return inst;
    };

    for (const { r, i } of items) {
      if (!isSubagentTool(r.tool)) {
        const path = String(r.target_path ?? "").trim();
        if (path && String(r.tool ?? "").toLowerCase() === "read") {
          reads.push({ cwd, path, instance_key: current ? current.instance_key : "" });
        }
        enriched[i] = {
          ...r, instance_key: current ? current.instance_key : "", instance_src: current ? current.src : "",
          phase: current ? current.phase : "", tk: current ? current.tk : "",
        };
        continue;
      }
      const fp = String(r.fp ?? "").trim();
      const tk = String(r.tk ?? "").trim();
      const phase = tk ? tk.slice(0, 2) : "";   // phase 键取票号前两位;tk 空则 phase 也空
      const hostId = String(r.instance_id ?? "").trim();
      const resumeSrc = String(r.resume_src ?? "").trim();
      if (!fp) unavailableRows++;              // 无方向键 → 不可得,单独计数
      let inst = null;
      let rowSrc = "";
      if (hostId) {
        inst = hostMap.get(hostId) || null;
        if (!inst) { inst = newInst(fp, tk, phase, "obs:" + hostId, INSTANCE_SRC.observed); hostMap.set(hostId, inst); }
        inst.src = INSTANCE_SRC.observed;
        rowSrc = INSTANCE_SRC.observed;
      } else if (resumeSrc) {
        inst = groupCurrent.get(fp) || null;   // 本组当前未闭合的实例
        if (!inst) inst = newInst(fp, tk, phase, "obs:resume:" + (seq++), INSTANCE_SRC.observed);
        inst.src = INSTANCE_SRC.observed;      // 宿主给了续接标记 → 这一组有观测证据
        rowSrc = INSTANCE_SRC.observed;
      } else {
        inst = newInst(fp, tk, phase, "inf:" + (seq++), INSTANCE_SRC.inferred);
        rowSrc = INSTANCE_SRC.inferred;
      }
      groupCurrent.set(fp, inst);
      current = inst;
      inst.dispatches += 1;
      // 白名单判定要读的三个面(42-03):角色声明、声明窗口(prompt_scan 前 300 字)、brief。
      // 只按**显式声明**认 —— 没声明即不命中(白名单要由主张者举证)。
      const role = String(r.role ?? "").trim();
      if (role && !inst.roles.includes(role)) inst.roles.push(role);
      const scan = String(r.prompt_scan ?? "").trim();
      if (scan && !inst.scans.includes(scan)) inst.scans.push(scan);
      const brief = String(r.brief ?? "").trim();
      if (brief && !inst.briefs.includes(brief)) inst.briefs.push(brief);
      if (inst.firstTs === null) inst.firstTs = String(r.ts ?? "");
      inst.lastTs = String(r.ts ?? "");
      enriched[i] = { ...r, instance_key: inst.instance_key, instance_src: rowSrc, phase: inst.phase, tk: inst.tk, fp: inst.fp };
    }

    // 实例右界 = 该实例的**下一次派发**(本机没有实例结束信号 → 仍是近似,只是比项目级窗口细一档)
    for (let k = 0; k < cwdInsts.length; k++) {
      const inst = cwdInsts[k];
      const next = cwdInsts[k + 1];
      inst.open = !next;
      inst.endTs = next ? next.firstTs : new Date().toISOString();
      const t0 = Date.parse(inst.firstTs ?? ""), t1 = Date.parse(inst.endTs ?? "");
      inst.durationMs = (Number.isFinite(t0) && Number.isFinite(t1)) ? Math.max(0, t1 - t0) : 0;
    }
  }

  // ① 方向级实例数:按 (cwd, phase, tk, fp) 归并后的**实例键**数
  const dirMap = new Map();
  for (const inst of instances) {
    if (!inst.fp) continue;                       // 无方向键 → 不进方向级计数
    const key = [inst.cwd, inst.phase, inst.tk, inst.fp].join("\u0000");
    if (!dirMap.has(key)) dirMap.set(key, { cwd: inst.cwd, phase: inst.phase, tk: inst.tk, fp: inst.fp, instanceKeys: new Set(), dispatches: 0 });
    const d = dirMap.get(key);
    d.instanceKeys.add(inst.instance_key);
    d.dispatches += inst.dispatches;
  }

  // phase 的团队形状 = 该 phase 内不同票号数 + 1(I-028 稳定团队制:团队规模 ≈ 模块数 + 1)
  const phaseMap = new Map();
  for (const inst of instances) {
    if (!inst.tk) continue;
    const key = [inst.cwd, inst.phase].join("\u0000");
    if (!phaseMap.has(key)) phaseMap.set(key, { cwd: inst.cwd, phase: inst.phase, tks: new Set(), instances: 0, directionInstances: 0 });
    const p = phaseMap.get(key);
    p.tks.add(inst.tk);
    p.instances += 1;
    if (inst.fp) p.directionInstances += 1;
  }
  for (const p of phaseMap.values()) {
    p.modules = p.tks.size;
    p.teamShape = p.modules + 1;
  }

  const directions = [...dirMap.values()].map((d) => {
    const p = phaseMap.get([d.cwd, d.phase].join("\u0000"));
    return {
      cwd: d.cwd, phase: d.phase, tk: d.tk, fp: d.fp,
      instances: d.instanceKeys.size, dispatches: d.dispatches,
      teamShape: { modules: p ? p.modules : 0, total: p ? p.teamShape : 0 },
    };
  }).sort((a, b) => b.instances - a.instances);

  const phases = [...phaseMap.values()].sort((a, b) => (a.cwd + a.phase).localeCompare(b.cwd + b.phase));

  // ② 跨实例重复读 vs 同实例内重复读:同一 target_path 被不同实例各读一次 = 跨实例;同一实例内读满 THRASH_MIN_READS 次 = 同实例内
  const pathMap = new Map();
  for (const rd of reads) {
    if (!rd.instance_key) continue;              // 归不到实例的读不参与(不可归因就不硬算)
    const key = [rd.cwd, rd.path].join("\u0000");
    if (!pathMap.has(key)) pathMap.set(key, new Map());
    const m = pathMap.get(key);
    m.set(rd.instance_key, (m.get(rd.instance_key) ?? 0) + 1);
  }
  const crossInstance = [];
  const withinInstance = [];
  for (const [key, m] of pathMap) {
    const cut = key.indexOf("\u0000");
    const cwd = key.slice(0, cut), path = key.slice(cut + 1);
    let total = 0; for (const c of m.values()) total += c;
    if (m.size >= 2) crossInstance.push({ cwd, path, instances: m.size, reads: total });
    for (const [ik, c] of m) if (c >= THRASH_MIN_READS) withinInstance.push({ cwd, path, instance_key: ik, reads: c });
  }
  crossInstance.sort((a, b) => b.instances - a.instances || b.reads - a.reads);
  withinInstance.sort((a, b) => b.reads - a.reads);

  // ③ 单票时长按实例归集:该票各实例的时长之和(每实例一段,不是整票一个窗口)
  const ticketMap = new Map();
  for (const inst of instances) {
    const key = [inst.cwd, inst.tk].join("\u0000");
    if (!ticketMap.has(key)) ticketMap.set(key, { cwd: inst.cwd, tk: inst.tk, phase: inst.phase, label: inst.tk || "(票号不可得)", parts: [] });
    ticketMap.get(key).parts.push({ instance_key: inst.instance_key, ms: inst.durationMs, open: !!inst.open, src: inst.src });
  }
  const ticketDurations = [...ticketMap.values()].map((t) => {
    const closed = t.parts.filter((p) => !p.open);
    return {
      cwd: t.cwd, tk: t.tk, phase: t.phase, label: t.label, parts: t.parts,
      segments: t.parts.length,
      totalMs: closed.reduce((s, p) => s + p.ms, 0),
      open: t.parts.some((p) => p.open),
      openMs: t.parts.filter((p) => p.open).reduce((s, p) => s + p.ms, 0),
    };
  }).sort((a, b) => b.totalMs - a.totalMs);

  return {
    rows: enriched.filter(Boolean),
    instances,
    directions,
    phases,
    crossInstance,
    withinInstance,
    ticketDurations,
    observed: instances.filter((i) => i.src === INSTANCE_SRC.observed).length,
    inferred: instances.filter((i) => i.src === INSTANCE_SRC.inferred).length,
    unavailable: {
      rows: unavailableRows,
      instances: instances.filter((i) => !i.fp).length,
    },
  };
}

/**
 * 实例身份与三个数的文本块(纯函数,空数据也照印 —— 标「不可得/暂无」而不是 0)。
 *
 * 三个数必须各自出现在输出里:①方向级实例数 vs 团队形状 ②跨实例重复读(与同实例内重复读分两栏)
 * ③单票时长(按实例分段,**标「近似」** —— 本机没有实例结束信号)。
 */
export function renderInstanceOverview(inst) {
  const d = inst && typeof inst === "object" ? inst : {
    instances: [], directions: [], phases: [], crossInstance: [], withinInstance: [], ticketDurations: [],
    observed: 0, inferred: 0, unavailable: { rows: 0, instances: 0 },
  };
  const mins = (ms) => `${Math.round((Number(ms) || 0) / 60000)}m`;
  const L = ["  实例身份与三个数（观测面，不判红）:"];
  L.push(`    · 实例归并: 观测 ${d.observed} 个 / 推断 ${d.inferred} 个 / 不可得 ${d.unavailable?.rows ?? 0} 行（方向键认不出 → 不进方向级计数）`);

  // ① 方向级实例数 vs 团队形状
  if (!d.directions.length) {
    L.push("    · ① 方向级实例数 vs 团队形状: 暂无 —— 没有带方向键的派发行");
  } else {
    L.push("    · ① 方向级实例数 vs 团队形状（按 (cwd, phase, 票号, 方向) 归并后的实例键数;团队形状 = 该 phase 模块数 + 1）:");
    for (const dir of d.directions) {
      const over = dir.teamShape.total > 0 && dir.instances > dir.teamShape.total;
      L.push(`      ${dir.cwd} · phase ${dir.phase || "(不可得)"} · 票 ${dir.tk || "(不可得)"} · 方向 ${dir.fp} → ${dir.instances} 个实例（团队形状 ${dir.teamShape.modules}+1=${dir.teamShape.total}${over ? " ← 超过形状" : ""}）`);
    }
  }

  // ② 跨实例重复读 / 同实例内重复读:两栏分开,不混成一栏
  L.push(`    · ② 跨实例重复读: ${d.crossInstance.length} 处（同一 target_path 被不同实例各读一次）;同实例内重复读: ${d.withinInstance.length} 处（同路径在同一实例内读≥${THRASH_MIN_READS} 次）—— 两栏分开`);
  for (const c of d.crossInstance.slice(0, 5)) L.push(`      跨实例 ${c.instances} 个实例 × ${c.reads} 次  ${c.path}`);
  for (const w of d.withinInstance.slice(0, 5)) L.push(`      同实例 ${w.reads}×  ${w.path}`);

  // ③ 单票时长(按实例分段,近似)
  if (!d.ticketDurations.length) {
    L.push("    · ③ 单票时长（按实例分段）: 暂无 —— 没有带票号的派发行");
  } else {
    L.push("    · ③ 单票时长（按各实例分段归集,**近似** —— 本机没有实例结束信号,右界以「该实例的下一次派发」为准）:");
    for (const t of d.ticketDurations) {
      const parts = t.parts.map((p) => mins(p.ms) + (p.open ? "(进行中)" : "")).join(" + ");
      L.push(`      票 ${t.label} @ ${t.cwd} → ${mins(t.totalMs)}（${t.segments} 段: ${parts}）[近似]`);
    }
  }

  // 复用面(推断):方向级实例数 vs 团队形状 + 依据出处 —— 明确标「推断不是观测」
  if (!d.phases.length) {
    L.push("    · 复用面（推断）: 暂无 —— 没有带票号的 phase 可数");
  } else {
    for (const p of d.phases) {
      L.push(`    · 复用面（推断）: ${p.cwd} phase ${p.phase || "(不可得)"} → 方向级实例 ${p.directionInstances} 个 vs 团队形状 ${p.modules}+1=${p.teamShape} —— 宿主无续接标记可见,这一行是推断不是观测（依据:复用走 task_append 不走 task 新开,无标记的派发按新实例计）`);
    }
  }
  return L;
}

// ---- 42-03(REQ-88):复用纪律判定 —— 红 / 疑似 / 不可得 三档 ----
//
// 纪律原文(mm-gsd-loop/SKILL.md:94-98):
//   :94 稳定团队制 —— 「一个 phase 一个团队,团队规模 ≈ 模块数 + 1 个审核角色;子代理实例数 ≫ 这个形状 = 复用失效」
//   :98 合法新开白名单(仅三种)—— ① Judge 自己就是修复者 ② 全新模块首次进场 ③ 600k 触顶或 resume 失败
//        +「白名单外新开 = 浪费,复盘时逐个对账」
//
// 三档口径(D-05:判红不判红由数据可得性决定,不能只看「数超没超阈值」):
//   · 观测 —— 实例身份是宿主给的(行带 instance_id,或有 resume_src 归并)。**只有这一档判红**。
//   · 推断 —— 宿主没给标识,「实例数」其实等于「派发行数」,分不清真复用与假复用 → 只报疑似,
//     **不判红、不改退出码**(仓内原话:误报的门禁等于没有门禁;合法换人两条路径都落在这个形态上)。
//   · 不可得 —— 票号或方向键认不出 → 单独计数、单列提示,不判红、不影响退出码。
//
// 分组键**必须带 cwd**:遥测是用户级全局文件,各 mm-gsd 项目都从 phase 01 / 票 01-01 起,
// 不带 cwd 会跨项目串号(红项会指名另一个项目的票)。
//
// 两条红条件(REQ-88 的两个「或」,两条都实现):
//   ① 同 phase 内的**实例总数**超过团队形状(该 phase 内不同票号数 + 1)—— 分子分母同层;
//     拿单桶的实例数去比 phase 的团队形状,那条条件近乎恒绿。
//   ② 同 (票, 方向) 内不同 instance_key 数 > 1 且不命中三种白名单。

/** 角色分类:施工/修复 vs 审核/评审。取**先声明**的那一族(角色写在提示词首段,后面是边界说明)。 */
const ROLE_BUILD = /(施工|修复|执行者|执行端|执行|建造|builder|fixer|worker|executor)/i;
const ROLE_REVIEW = /(审核|评审|验收|复核|验证|judge|reviewer|verifier)/i;

/** 白名单②的声明词:全新模块 / 首次进场 */
const WL_NEW_MODULE = /(全新模块|首次进场)/;
/** 白名单③的声明词:触顶 / 600k / resume 失败(空白可变形,大小写归一) */
const WL_CAP = /(触顶|600k|resume\s*失败)/i;

/** 三种白名单的固定措辞(输出里要写明命中的是哪一种) */
const WL_LABELS = Object.freeze({
  judgeFixer: "白名单①(该实例是施工/修复、组内首个是审核/评审)",
  newModule: "白名单②(声明「全新模块」「首次进场」)",
  cap: "白名单③(声明「触顶」「600k」「resume 失败」)",
});
const WL_ALL = Object.freeze([WL_LABELS.judgeFixer, WL_LABELS.newModule, WL_LABELS.cap]);

/** 红项依据出处(纪律原文坐标) */
const EVIDENCE_RED = "mm-gsd-loop/SKILL.md:98「白名单外新开 = 浪费」+ 合法新开白名单三种;:94 稳定团队制(团队规模 ≈ 模块数 + 1);实例身份档位 = 观测(宿主给的 instance_id / 续接标记)";
/** 疑似项依据出处(为什么只报疑似) */
const EVIDENCE_SUSPECT = "mm-gsd-loop/SKILL.md:101 I-036 复用走 task_append、不走 task 新开 —— 宿主没给实例标识时,无标记的派发只能算新实例,分不清真复用与假复用,故只报疑似不判红";

/**
 * 角色分类(纯函数)。
 * @param {unknown} text 角色声明文本(提示词首段)
 * @returns {"build"|"review"|""} 族;认不出 → 空串(白名单只按显式声明认)
 */
function classifyRole(text) {
  const t = String(text ?? "");
  const b = t.search(ROLE_BUILD);
  const r = t.search(ROLE_REVIEW);
  if (b < 0 && r < 0) return "";
  if (b < 0) return "review";
  if (r < 0) return "build";
  return b <= r ? "build" : "review";   // 先声明的那一族说了算(角色段在首行,后面是边界说明)
}

/**
 * 白名单判定:这个新开的实例命中了哪几种合法理由。
 *
 * **只按显式声明认** —— 没声明即不命中(仓库纪律:白名单要由主张者举证)。
 * ① 该实例角色属施工/修复、组内首个实例角色属审核/评审
 *    (纪律原话是「不得核销自己写的东西」,**不是**「角色不同就豁免」—— 后者比纪律松:
 *     它会把同方向的第二个不同角色代理也放进白名单)
 * ② prompt_scan 或 brief 里声明「全新模块」「首次进场」
 * ③ 声明「触顶」「600k」「resume 失败」
 *
 * @param {object} inst 新开的那个实例
 * @param {object} firstInst 同组首个实例
 * @returns {Array<{key: string, label: string}>} 命中的白名单
 */
function whitelistHits(inst, firstInst) {
  const hits = [];
  const mine = classifyRole(inst.roles?.[0] ?? "");
  const theirs = classifyRole(firstInst?.roles?.[0] ?? "");
  if (mine === "build" && theirs === "review") hits.push({ key: "judgeFixer", label: WL_LABELS.judgeFixer });
  const declared = [...(inst.scans ?? []), ...(inst.briefs ?? [])].join("\n");
  if (WL_NEW_MODULE.test(declared)) hits.push({ key: "newModule", label: WL_LABELS.newModule });
  if (WL_CAP.test(declared)) hits.push({ key: "cap", label: WL_LABELS.cap });
  return hits;
}

/**
 * 复用纪律判定(纯函数,零 I/O)。
 *
 * @param {Array<object>} rows 遥测行
 * @param {object|null} [ident] 已算好的 computeInstanceIdentity 结果(调用方已有就别重算)
 * @returns {{
 *   reds: Array<object>, suspected: Array<object>, whitelisted: Array<object>,
 *   unavailable: {rows: number},
 *   tier: "observed"|"inferred"|"none", dispatchRows: number, observed: number, inferred: number
 * }}
 */
export function judgeReuse(rows, ident = null) {
  const id = ident ?? computeInstanceIdentity(rows);
  const raw = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object" && isSubagentTool(r.tool));

  // 不可得:票号或方向键认不出的派发行 —— 单独计数,不判红、不影响退出码
  const unavailableRows = raw.filter((r) => !String(r.tk ?? "").trim() || !String(r.fp ?? "").trim()).length;

  // 方向组:(cwd, phase, tk, fp)—— 带 cwd,理由见本节开头
  const groups = new Map();
  for (const inst of id.instances) {
    if (!inst.fp || !inst.tk) continue;    // 不可得:不进方向级判定
    const key = [inst.cwd, inst.phase, inst.tk, inst.fp].join("\u0000");
    if (!groups.has(key)) groups.set(key, { cwd: inst.cwd, phase: inst.phase, tk: inst.tk, fp: inst.fp, instances: [] });
    groups.get(key).instances.push(inst);
  }

  const reds = [];
  const suspected = [];
  const whitelisted = [];           // 命中白名单的合法新开 —— 输出要写明命中的是哪一种
  const justified = new Set();      // 命中白名单的额外实例 = 合法新开,不算浪费,也不进 phase 的分子
  const phaseOffenders = new Map(); // (cwd,phase) → 未被白名单解释的新开(phase 级红项要指名)

  for (const g of groups.values()) {
    if (g.instances.length < 2) continue;
    const first = g.instances[0];
    const observed = g.instances.every((i) => i.src === INSTANCE_SRC.observed);
    const tier = observed ? INSTANCE_SRC.observed : INSTANCE_SRC.inferred;
    const unjustified = [];
    for (const ex of g.instances.slice(1)) {
      const hits = whitelistHits(ex, first);
      if (hits.length) {
        justified.add([ex.cwd, ex.instance_key].join("\u0000"));
        ex.whitelist = hits.map((h) => h.label);
        whitelisted.push({
          cwd: g.cwd, phase: g.phase, tk: g.tk, fp: g.fp,
          instance_key: ex.instance_key, tier,
          hits: hits.map((h) => h.label),
        });
      } else {
        unjustified.push(ex);
      }
    }
    if (!unjustified.length) continue;   // 全是合法新开 → 不是浪费
    const offenders = unjustified.map((u) => ({
      instance_key: u.instance_key, role: u.roles?.[0] ?? "",
      tk: g.tk, fp: g.fp, missing: WL_ALL.slice(),
    }));
    const pkey = [g.cwd, g.phase].join("\u0000");
    if (!phaseOffenders.has(pkey)) phaseOffenders.set(pkey, []);
    phaseOffenders.get(pkey).push(...offenders);
    const item = {
      kind: "direction", cwd: g.cwd, phase: g.phase, tk: g.tk, fp: g.fp,
      instances: g.instances.length,
      dispatches: g.instances.reduce((s, i) => s + i.dispatches, 0),
      tier, offenders,
      groups: [{ tk: g.tk, fp: g.fp, instances: g.instances.length }],
    };
    if (observed) reds.push({ ...item, evidence: EVIDENCE_RED });
    else suspected.push({ ...item, evidence: EVIDENCE_SUSPECT });
  }

  // phase 层:实例总数 vs 团队形状 —— 分子分母同层(同 phase 的实例数 vs 该 phase 的模块数 + 1)
  const phases = new Map();
  for (const inst of id.instances) {
    if (!inst.tk || !inst.fp) continue;   // 不可得不进分子(不可得不影响退出码)
    const key = [inst.cwd, inst.phase].join("\u0000");
    if (!phases.has(key)) phases.set(key, { cwd: inst.cwd, phase: inst.phase, tks: new Set(), insts: [], groups: new Map() });
    const p = phases.get(key);
    p.tks.add(inst.tk);
    p.insts.push(inst);
    const gk = [inst.tk, inst.fp].join("\u0000");
    p.groups.set(gk, (p.groups.get(gk) ?? 0) + 1);
  }
  for (const p of phases.values()) {
    const teamShape = p.tks.size + 1;
    // 命中白名单的合法新开不算「浪费」—— 合法新开把团队撑大不是纪律要拦的事(白名单只按显式声明认)
    const counted = p.insts.filter((i) => !justified.has([i.cwd, i.instance_key].join("\u0000")));
    if (counted.length <= teamShape) continue;
    const observed = p.insts.every((i) => i.src === INSTANCE_SRC.observed);
    const groups = [...p.groups.entries()].map(([k, n]) => {
      const cut = k.indexOf("\u0000");
      return { tk: k.slice(0, cut), fp: k.slice(cut + 1), instances: n };
    }).sort((a, b) => b.instances - a.instances);
    // 红项必须指名票号与方向:取该 phase 内实例最多的那个方向组(并列取第一个)
    const head = groups[0] ?? { tk: "", fp: "" };
    const item = {
      kind: "phase", cwd: p.cwd, phase: p.phase, tk: head.tk, fp: head.fp,
      instances: counted.length,
      totalInstances: p.insts.length,
      modules: p.tks.size, teamShape,
      dispatches: p.insts.reduce((s, i) => s + i.dispatches, 0),
      tier: observed ? INSTANCE_SRC.observed : INSTANCE_SRC.inferred,
      offenders: phaseOffenders.get([p.cwd, p.phase].join("\u0000")) ?? [],
      groups,
    };
    if (observed) reds.push({ ...item, evidence: EVIDENCE_RED });
    else suspected.push({ ...item, evidence: EVIDENCE_SUSPECT });
  }

  return {
    reds,
    suspected,
    whitelisted,
    unavailable: { rows: unavailableRows },
    tier: id.observed > 0 ? "observed" : (id.inferred > 0 ? "inferred" : "none"),
    dispatchRows: raw.length,
    observed: id.observed,
    inferred: id.inferred,
  };
}

/**
 * 复用纪律判定的文本块(纯函数,空数据也照印 —— 标「暂无」而不是 0)。
 *
 * 三档必须自报:红项带 phase/票号/方向/实例数 + 档位标注 + 依据出处 + 缺哪一种声明;
 * 疑似项单列(只报数,不判红,不影响退出码);不可得单列(不判红、不影响退出码)。
 * **档位自报那一行必须在** —— 「本机宿主未给实例标识,只报疑似不拦你」这件事不能靠读代码才知道。
 */
export function renderReuseJudge(j) {
  const d = j && typeof j === "object" ? j : { reds: [], suspected: [], whitelisted: [], unavailable: { rows: 0 }, tier: "none", dispatchRows: 0 };
  const L = ["  复用纪律判定(REQ-88「白名单外新开 = 浪费」):"];
  if (!d.dispatchRows) {
    L.push("    · 档位自报: 无派发行 —— 没有实例身份可判(不判红)");
    L.push("    · 红项 0 条 · 疑似 0 条 · 不可得 0 行 · 白名单命中 0 处");
    return L;
  }
  L.push(d.tier === "observed"
    ? "    · 档位自报: 本机宿主给实例标识,这条纪律会拦你"
    : "    · 档位自报: 本机宿主未给实例标识,只报疑似不拦你 —— 这是设计,不是坏了");

  if (d.reds.length) {
    L.push(`    · 红项 ${d.reds.length} 条(判红 → 本命令退出码非 0):`);
    for (const r of d.reds) {
      const head = r.kind === "phase"
        ? `${r.cwd} · phase ${r.phase || "(不可得)"} · 票 ${r.tk || "(不可得)"} · 方向 ${r.fp || "(不可得)"} → ${r.instances} 个实例 > 团队形状 ${r.modules}+1=${r.teamShape}`
        : `${r.cwd} · phase ${r.phase || "(不可得)"} · 票 ${r.tk || "(不可得)"} · 方向 ${r.fp || "(不可得)"} → ${r.instances} 个实例(同向重复新开)`;
      L.push(`      ✗ [${r.kind === "phase" ? "phase 超团队形状" : "同向多实例"}] ${head}`);
      L.push(`        档位:${r.tier} · 依据:${r.evidence}`);
      if (r.kind === "phase" && r.groups?.length) {
        L.push(`        实例分布:${r.groups.map((g) => `${g.tk}/${g.fp}×${g.instances}`).join(", ")}`);
      }
      if (r.offenders?.length) {
        L.push(`        缺声明的实例:${r.offenders.map((o) => `${o.instance_key}(角色:${o.role || "(未标)"})`).join(", ")}`);
        L.push(`        缺:${WL_ALL.join(" / ")} —— 补上任意一种显式声明即可消号`);
      } else if (r.kind === "phase") {
        L.push(`        说明:超出部分不是同向重复派发,是方向数超过团队形状(每组各 1 个实例)`);
      }
    }
  } else {
    L.push("    · 红项 0 条(白名单外新开 = 浪费:本轮没有观测档的违规)");
  }

  if (d.suspected.length) {
    L.push(`    · 疑似 ${d.suspected.length} 条(只报数,不判红,不影响退出码):`);
    for (const s of d.suspected) {
      const head = s.kind === "phase"
        ? `${s.cwd} · phase ${s.phase || "(不可得)"} · 票 ${s.tk || "(不可得)"} · 方向 ${s.fp || "(不可得)"} → ${s.instances} 个实例 > 团队形状 ${s.modules}+1=${s.teamShape}(本档=推断,实例数含观测档实例)`
        : `${s.cwd} · phase ${s.phase || "(不可得)"} · 票 ${s.tk || "(不可得)"} · 方向 ${s.fp || "(不可得)"} → ${s.dispatches} 次派发 / ${s.instances} 个(推断)实例`;
      L.push(`      ? [${s.kind === "phase" ? "phase 超团队形状" : "同向多实例"}] ${head}`);
      L.push(`        档位:${s.tier} · 依据:${s.evidence}`);
    }
  } else {
    L.push("    · 疑似 0 条(没有推断档的多实例迹象)");
  }

  L.push(`    · 不可得 ${d.unavailable?.rows ?? 0} 行(票号或方向键认不出 → 不判红、不影响退出码)`);
  // 白名单命中要写明是哪一种 —— 「没报红」也得让读的人知道是被哪条白名单解释掉的
  if (d.whitelisted?.length) {
    L.push(`    · 白名单命中 ${d.whitelisted.length} 处(合法新开,不是浪费):`);
    for (const w of d.whitelisted) {
      L.push(`      ✓ ${w.cwd} · phase ${w.phase || "(不可得)"} · 票 ${w.tk || "(不可得)"} · 方向 ${w.fp || "(不可得)"} → ${w.hits.join(" / ")}`);
    }
  } else {
    L.push("    · 白名单命中 0 处(没有新开被显式声明解释)");
  }
  return L;
}

