// 开工判定 —— 一份 PLAN 现在能不能开工。
//
// 为什么独立成文件:它判的是**预审工件**(另一族契约),不是「工件记账」。
// 塞进 artifact-ledger.mjs 会让那个文件的职责从「记账」滑向「开工判定」——
// 语义不对的地方迟早长出不对的代码(phase 10 预审 W2)。2026-10-26 体积硬顶退役
// (见 docs/theory.md T-16)之后,新模块不再需要为「塞得进哪个文件」而委屈。
//
// fail-closed 是本文件的全部纪律:工件缺失 / status 非法 / status 非 passed /
// plan 票号对不上 / blockers 未清零 —— 一律判「不能开工」;passed 带 warnings 合法
// (WARNING 归 Deferred 带进施工,phase 13 D-01)。
// 看不清的状态不能当通过:**门禁看不懂 ≠ 门禁放行**。

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** 29 起新规划按 phase 一次预审;28 及更早的在制 phase 走祖父路径(决定 #3:存量施工不判死) */
export const PHASE_CONVERGENCE_REQUIRED_FROM = 29;

/** 机器可判签名(#10 四类 + #24 + F2/F5 措辞):预审工件里命中即分类降级,拦工交给机器门族 */
export const MACHINE_SIGNS = /(零匹配|自证|数错|二次解析|捕获邻接|恒真|基线里已经存在|零数据输入|判据失灵)/;

/**
 * phase 级预审收敛工件读取(R-26)。<NN>-REVIEW-CONVERGENCE*.md 按 round 排序,
 * 相邻两轮 new_judgment 不降(>=)即停滞 —— 计数不降说明本轮没有新事实,继续改稿就是重复审核。
 *
 * **形状不合的工件不算在场**(缺 round 或 new_judgment):否则一个空的或半截的文件
 * 就能让整个 phase 的「缺票级预审工件」不再报 —— 取代只免「缺」,不免「坏」。
 * 判据与 mmc 侧活检同口径(tools/mmc.mjs 的 check-review-convergence 也要求 round+new_judgment)。
 *
 * 42-06 起多读三样(**在场判据一个字不动** —— 缺字段只是「没声称/没记录」,不是「不在场」):
 *   · `tickets:`  —— 工件声称盖住的票集(票集对账在检查器的 --plan-check 路径做);
 *   · `budget:`   —— 声明预算(来自 harness / Task 配置,不在仓内);
 *   · `usage:`    —— 实际用量(调用数 / 分钟数)。超预算由 checkPlanReady 判红。
 */
export function readPhaseConvergence(planDir, phase) {
  const out = { present: false, rounds: [], stalled: false, latest: null };
  let files = [];
  try {
    files = readdirSync(planDir).filter((f) => f.startsWith(phase + "-REVIEW-CONVERGENCE") && f.endsWith(".md")).sort();
  } catch {
    return out;
  }
  for (const f of files) {
    const raw = readFileSync(join(planDir, f), "utf8");
    const fm = frontmatter(raw);
    // 形状判据逐字照抄 mmc 侧活检(tools/mmc.mjs 的 check-review-convergence):
    // `^round:\s*(\d+)\s*$` / `^new_judgment:\s*(\d+)\s*$` —— 空值、带引号、带行尾注释都不算。
    // 两边口径必须一样:库认它「在场」(免掉整 phase 的票级门)、活检不认它(不扫停滞),那就是两套尺子。
    const fmRaw = raw.split(/^---$/m)[1] ?? "";
    const rm = fmRaw.match(/^round:\s*(\d+)\s*$/m), nm = fmRaw.match(/^new_judgment:\s*(\d+)\s*$/m);
    if (!rm || !nm) continue; // 形状不合 → 不算在场
    out.rounds.push({
      file: f,
      round: Number(rm[1]),
      new_judgment: Number(nm[1]),
      open_judgment: Number(fm.open_judgment ?? 0) || 0,
      status: String(fm.status ?? ""),
      // 票集字段名沿用工件里的 `tickets:`(不另起名 —— 同一事实两个来源会让门禁无从对账)
      tickets: String(fm.tickets ?? "").split(/[,，、]/).map((s) => s.trim()).filter(Boolean),
      // 预算/用量:字段「在不在」与「读不读得出数」是两回事,分开记(旧工件没有这两个字段 → 都在场、也不判)
      budgetRaw: String(fm.budget ?? ""),
      usageRaw: String(fm.usage ?? ""),
      budget: parseUsageField(fm.budget),
      usage: parseUsageField(fm.usage),
      hasUnverifiedList: /未核实项/.test(raw),
    });
  }
  if (!out.rounds.length) return out;
  out.present = true;
  out.rounds.sort((a, b) => a.round - b.round);
  out.latest = out.rounds[out.rounds.length - 1];
  // 票集取**各轮的并集**:phase 的复核覆盖是几轮加起来的事 ——
  // 只看最新一轮会把「上轮已盖、本轮增量核销」的票误报成没盖。
  out.tickets = [...new Set(out.rounds.flatMap((r) => r.tickets ?? []))];
  // 停滞只看最新一轮的走向:中间有过反弹、最后收敛了就是收敛(3→3→1 = 收敛)
  if (out.rounds.length >= 2) {
    const cur = out.rounds[out.rounds.length - 1], prev = out.rounds[out.rounds.length - 2];
    if (cur.new_judgment >= prev.new_judgment) {
      out.stalled = true;
      out.stalledMsg = `phase ${phase} 预审停滞:round ${cur.round} 的 new_judgment ${cur.new_judgment} 未低于上一轮 ${prev.new_judgment} —— [REVIEW-CONVERGENCE-STALLED] 计数不降即升级到人,agent 不再开一轮`;
    }
  }
  return out;
}

/** 预审工件的 blocker 行分类:命中机器可判签名的行不计入拦工(R-25),拦工交给机器门族 */
export function classifyArtifactBlockers(cfPath) {
  const text = existsSync(cfPath) ? readFileSync(cfPath, "utf8") : "";
  const machineLines = [];
  let total = 0;
  for (const line of text.split(/\r?\n/)) {
    // 13-R1(I-021):行首区域(去空白后前 80 字符)含 [BLOCKER] 记号即计入 —— 列表项 `- [BLOCKER] …`
    // 与标题形 `**F1 [BLOCKER]** …`(reviewer 卡原生输出)同权;散文正文提及(记号在行中后段)不计。
    // 两个误计方向各有孪生负例看护(selftest-suite.mjs runConvergenceCases 13R1-a/b/c)。
    const head = line.replace(/^\s+/, "").slice(0, 80);
    if (!head.includes("[BLOCKER]")) continue;
    total++;
    if (MACHINE_SIGNS.test(line)) machineLines.push(line.trim());
  }
  return { total, machineLines, judgmentCount: total - machineLines.length };
}

/** 极简 frontmatter 解析(只要 status/plan/blockers/warnings 四个字段,不值得共用别人的实现) */
function frontmatter(text) {
  const m = String(text ?? "").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "").replace(/\s+#.*$/, "");
  }
  return out;
}

/**
 * 预算/用量字段的取值口(42-06):`12 calls / 20 min` 这样的写法读出两个数。
 * 读不出数 → null(判不了不猜:旧工件没有这两个字段,机器不判它们,也不因此翻掉取代关系)。
 */
function parseUsageField(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const calls = s.match(/(\d+)\s*(?:calls|次|工具调用)/i);
  const minutes = s.match(/(\d+)\s*(?:min|mins|分钟)/i);
  if (!calls && !minutes) return null;
  return { calls: calls ? Number(calls[1]) : null, minutes: minutes ? Number(minutes[1]) : null };
}

/** 派预审的提示词。判据在 mm-gsd-verify「执行前预审」节,这里只给调用形状。
 *  宿主装了 mm-gsd-plan-reviewer 卡(reviewerCard,物理只读)就用卡派;没卡按本提示词派。 */

/**
 * 预审一轮的核验条目上限(I-042/#50 实测:子代理连开 8 轮「再核实一批」,168 次工具调用 /
 * 21.8M token / 75 分钟,范围由它自己往上扩 —— 开放式「核实所有 load-bearing facts」
 * 天然不收敛)。
 *
 * **数字只有这一处**:提示词里的文案由它插值生成,判据(门禁)也读它 ——
 * 复制一份到散文里就会漂(双载体必然漂移,T-20)。
 * 编排层可按票数给更小的额度,不许给更大的。
 */
export const REVIEW_ITEM_CAP = { perTicket: 3, perPhase: 30 };

export const REVIEW_PROMPT = [
  "按 mm-gsd-verify 的「执行前预审」节复核下面这份 PLAN:",
  "  · 工具限 Read/Grep/Glob(物理只读 —— 有 mm-gsd-plan-reviewer 卡就用卡派)",
  "  · 只读 CONTEXT / PLAN / REQ,不看写它的过程(自己写自己审不算数)",
  "  · 每条发现带 severity(BLOCKER/WARNING/INFO);缺 severity 一律当 BLOCKER",
  "  · 格式契约:BLOCKER 行用 `- [BLOCKER] ` 列表行开头 —— 扫描按行首区域记号计数,散文提及不计(I-021)",
  `  · 条目上限:本轮最多核验 ${REVIEW_ITEM_CAP.perTicket} 条/票、全 phase 合计 ${REVIEW_ITEM_CAP.perPhase} 条 —— 核不完就不核,不许自己往上扩范围`,
  "  · 核验分工:事实类断言先做机械取证(切行段 / 跑 grep / 数计数)成批核,只有取舍与语义题才交给你判",
  "  · 未核实项出口:到上限仍未核的条目,列成「未核实项」清单交回(附已核/未核计数),不许自行补读去扩范围",
  "  · 预算已给定(harness / Task 配置,不在本提示里):工具调用数/时长超了就把没核完的列成「未核实项」清单交回,不许静默扩范围",
  "  · 只报发现,不处方 —— 改法归写票的人",
  "  · 发现清单以文本返回,不写任何文件;PLAN-CHECK 工件由调用方落盘:",
  "    status(passed|blocked)/blockers/warnings/plan",
].join("\n");

/**
 * 开工判定。state: passed|blocked|missing|invalid;problems 逐条带改法。
 * 只读不写 —— 复核发现以文本返回,工件由调用方落盘(D-01 附带设计);脚本能写就等于自己判自己(D-04)。
 */
export function checkPlanReady({ planPath }, phaseCtx = {}) {
  const base = planPath.split(/[\\/]/).pop();
  const cf = planPath.replace(/-PLAN\.md$/, "-PLAN-CHECK.md");
  const problems = [];
  const classified = [];
  const superseded = Boolean(phaseCtx.superseded);
  // phase 级收敛工件(42-06):机器从此看得见它的 **status** 与它盖的票集 ——
  // 此前只看「工件在不在」,于是 status=blocked 的工件照样让命令输出「可以开工」。
  // 调用方把读好的工件传进来(单一读口,免得两处各读一遍各说各话);没传就自己读一次
  // (phaseDir + phase 给了就读)—— 两者都拿不到时**不判**(判不了不猜:旧调用方零回归)。
  const conv = phaseCtx.convergence
    ?? (phaseCtx.phaseDir && phaseCtx.phase ? readPhaseConvergence(phaseCtx.phaseDir, phaseCtx.phase) : null);
  const convRound = conv?.latest ?? null;
  const convPhase = String(phaseCtx.phase ?? "");
  if (superseded && convRound) {
    // ① status:blocked ⇒ 不许开工(机器从此看得见预审结论本身)
    const cst = String(convRound.status ?? "").trim();
    if (cst && cst !== "passed") {
      problems.push({
        msg: `${base}: phase ${convPhase} 的收敛工件(${convRound.file}) status=${cst} —— 预审结论不是 passed,不许开工`,
        fix: "把判断项 findings 交回 mm-gsd-plan 修,复审一次(≤2 轮);结论落 status: passed 再跑本命令",
      });
    }
    // ② 预算面:声明预算 vs 实际用量 —— 两个字段比大小,超了就按「未核实项」出口交回
    // 「工件声称盖了票集」看**各轮票集的并集**(phase 的覆盖是几轮加起来的事);
    // 预算与用量是**每轮各记各的** —— 比的是最新一轮那两个字段。
    if (conv?.tickets?.length) {
      const hasBudget = String(convRound.budgetRaw ?? "").trim() !== "";
      const hasUsage = String(convRound.usageRaw ?? "").trim() !== "";
      if (!hasBudget || !hasUsage) {
        problems.push({
          msg: `${base}: phase ${convPhase} 的收敛工件声明了覆盖票集,却没带声明预算/实际用量两个字段 —— 预审的用量得看得见`,
          fix: "工件前置区补 budget: <n> calls / <n> min 与 usage: <n> calls / <n> min(声明预算来自 harness / Task 配置,复核者不得自己抄成「我声明的」)",
        });
      }
      const b = convRound.budget, u = convRound.usage;
      if (b && u) {
        const overCalls = u.calls != null && b.calls != null && u.calls > b.calls;
        const overMin = u.minutes != null && b.minutes != null && u.minutes > b.minutes;
        if (overCalls || overMin) {
          const parts = [];
          if (overCalls) parts.push(`调用数 ${u.calls} > 预算 ${b.calls}`);
          if (overMin) parts.push(`时长 ${u.minutes}min > 预算 ${b.minutes}min`);
          problems.push({
            msg: `${base}: phase ${convPhase} 的预审实际用量超声明预算(${parts.join(";")})—— 超预算不许静默扩范围`,
            fix: "把没核完的条目列成「未核实项」清单交回(附已核/未核计数),不许自行补读去扩范围",
          });
          if (!convRound.hasUnverifiedList) {
            problems.push({
              msg: `${base}: phase ${convPhase} 的预审超预算,工件里却没有「未核实项」清单 —— 超预算的轮次必须把没核完的交回来`,
              fix: "在工件里加「未核实项」节:列出没核完的条目与已核/未核计数",
            });
          }
        }
      }
    }
  }
  if (!existsSync(cf)) {
    // phase 收敛工件在场 ⇒ 票级预审被取代(R-26):缺票级工件不再是「没人审」
    if (superseded) return { state: problems.length ? "blocked" : "passed", problems, classified, superseded: true };
    problems.push({ msg: `${base}: 没有预审结论(${cf.split(/[\\/]/).pop()})—— 机械合规过了不等于这份计划成立`, fix: "派一个全新上下文的只读子代理做预审,结论落盘到该文件" });
    return { state: "missing", problems };
  }
  const fm = frontmatter(readFileSync(cf, "utf8")), st = String(fm.status ?? "");
  if (!["passed", "blocked"].includes(st)) {
    problems.push({ msg: `${base}: 预审结论 status 非法("${st || "缺"}")`, fix: "工件形状:status(passed|blocked)/blockers/warnings/plan" });
    return { state: "invalid", problems };
  }
  const blockers = Number(fm.blockers ?? 0) || 0, warnings = Number(fm.warnings ?? 0) || 0;
  if (fm.plan && fm.plan !== base.replace(/-PLAN\.md$/, "")) problems.push({ msg: `${base}: 预审结论指向别的票(plan: ${fm.plan})`, fix: "别复用别的票的结论 —— 重审这张票" });
  // 13-R1(I-021):轮次上限在票级路径落地 —— plan-check 收敛判据明文「上限 2,到顶升级到人」。
  // 作用域钉死票级 PLAN-CHECK:收敛工件有自己的 round 语义(3→3→1=收敛合法),不并入本判定;
  // 无 round 字段不判(历史工件零误伤)。
  const round = Number(fm.round ?? 0) || 0;
  if (round > 2) problems.push({ msg: `${base}: 预审轮次 round=${round} > 上限 2 —— 整改轮次到顶`, fix: "升级到人裁决分歧,agent 不再自开下一轮复审(plan-check 收敛判据)" });
  // 机器可判发现分类降级(R-25):命中签名的 BLOCKER 行不计入拦工,拦工交给机器门族(--plan)
  const cls = classifyArtifactBlockers(cf);
  classified.push(...cls.machineLines.map((l) => "[MACHINE-CLASSIFIABLE] " + l));
  if (st === "blocked") {
    if (superseded) {
      const effective = Math.max(0, cls.total - cls.machineLines.length);
      if (effective === 0) {
        // round>2 的问题项已在上面入列 —— state 跟 problems 走,fail-closed 不在取代路径上漏
        return { state: problems.length ? "blocked" : "passed", problems, classified, superseded: true, effective };
      }
      problems.push({ msg: `${base}: 预审 status=blocked —— ${effective} 条判断题 BLOCKER 未清零(另有 ${cls.machineLines.length} 条机器可判发现已下沉机器层)`, fix: "把判断题 findings 交回 mm-gsd-plan 修,复审一次(≤2 轮)再跑本命令" });
    } else {
      problems.push({ msg: `${base}: 预审 status=blocked —— 有 BLOCKER 没清零就不许开工`, fix: "把 findings 交回 mm-gsd-plan 修,复审一次(≤2 轮)再跑本命令" });
    }
  } else if (blockers) problems.push({ msg: `${base}: 预审 status=passed 却 blockers=${blockers} ≠ 0 —— BLOCKER 不清零不算 passed(fail-closed)`, fix: "修完 BLOCKER 再复审;WARNING 归 Deferred 带进施工(phase 13 D-01)" });
  return { state: problems.length ? "blocked" : "passed", problems, classified, blockers, warnings, superseded };
}

/** 显式校验的结论行。判定与渲染都在这里,主脚本只留接线 */
export function renderPlanReady({ review = [], ok = false }) {
  const out = ["", "  ── 显式校验:这份计划现在能不能开工 ──"];
  for (const r of review) out.push(`  ${r.state === "passed" ? "✓" : "✗"} ${r.name}: 预审 ${r.state}`);
  out.push(ok ? "  ✅ 可以开工 —— 机器判据全过 + 预审 passed" : "  ⛔ 不能开工 —— 上面的项没清零就别派执行");
  if (review.some((r) => r.state !== "passed")) {
    out.push("", "  派预审(宿主装了 mm-gsd-plan-reviewer 卡就用卡派 —— 它被物理限制为只读;没卡才按下面提示词派,并声明工具限 Read/Grep/Glob):");
    for (const l of REVIEW_PROMPT.split("\n")) out.push("    " + l);
  }
  return out.join("\n");
}
