// 自测套件 —— 断言工具 + 长到塞不进 gate-selftest.mjs 的用例组(原名 selftest-helpers.mjs,只装断言工具;
// 文件名要跟内容对上,文件名骗人比文件超限更难查)。用例从 gate-selftest.mjs 搬来是因为那儿 200/200 顶着上限,
// 而用例只会继续长:断言只有一份实现(mkAssert),用例可以分文件 —— 抄一份断言就是抄一份会走偏的判据。
// 三种断言:eq(正则)、eqN(单值)、eqArr(数组)。全部把失败计入 st.bad。

import { classifyArtifact, parseAccounting, commitExists, checkArtifactLedger } from "./artifact-ledger.mjs";
import { checkPlanReady, readPhaseConvergence, classifyArtifactBlockers, REVIEW_PROMPT } from "./plan-ready.mjs";
import { discoverPacks, resolvePack, resolveEntry, makePackFixture } from "./packs.mjs";
import { checkCoreBoundary } from "./core-boundary.mjs";
import { checkWebTemplateJs } from "./web-template-gate.mjs";
import { checkUpdateScenarios, parseInstallTarget } from "./update-gate.mjs";
import { cmpVersion, pickCoverAction, pickUpdateAction } from "./update-resolve.mjs";
import { checkRequirementMining, checkRequirementMiningAll, phaseReqs } from "./requirement-mining.mjs";
import { locateMmGsdBin } from "./bin-locator.mjs";
import { checkPhaseCoverage, checkReversibility } from "./decision-gates.mjs";
import { checkTicketPremises } from "./verification-gates.mjs";
import { staleDecisions, coveredDecisions, phaseCovered, staleNote, planExists, runDecisionContracts, checkPlanCheckArtifacts } from "./ticket-alive.mjs";
import { phaseHealth, runToolStats } from "./telemetry-aggregate.mjs";
import { checkRoutes, routeSection, pointerCard, reviewerCard, buildRouteBrief } from "./agent-routing.mjs";
import { depsFromPlanText, deriveWaves } from "./worktree-view.mjs";
import { renderSpec, renderTickets, checkSpec, importTickets } from "./spec-sync.mjs";
import { checkSpecGates } from "./spec-gates.mjs";
import { checkPlanQuality, SIZE_EXEMPT } from "./plan-review-gate.mjs";
import { parseFrontmatterRaw } from "./ssot.mjs";
import { resolveTier } from "./state-derive.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync, existsSync, readdirSync, appendFileSync, utimesSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { aggregateByDay, computeInstanceIdentity, renderInstanceOverview, renderEfficiencyOverview, computeEfficiency, judgeReuse, renderReuseJudge } from "./telemetry-view.mjs";
// 42-02(REQ-87):派生函数真调 —— 静态 import 摆在明面上,「用例手写注入 fp/tk」一眼可见
import { deriveRole, derivePromptLine1, deriveTicketKey, derivePromptScan, deriveDirectionFingerprint } from "../hooks/hook-coverage.mjs";

/** 造一组断言。返回的 st.bad 是失败条数 —— 调用方自己决定怎么汇报 */
export function mkAssert() {
  const st = { bad: 0, total: 0 };
  const eq = (re, s, want, why) => {
    const got = re.test(s), good = got === want;
    st.total++;
    if (!good) st.bad++;
    console.log(`  ${good ? "✓" : "✗"} ${why}: ${JSON.stringify(s)} → ${got}`);
  };
  const eqN = (got, want, why) => {
    const good = got === want;
    st.total++;
    if (!good) st.bad++;
    console.log(`  ${good ? "✓" : "✗"} ${why}: ${got} → ${good ? "" : want}`);
  };
  const eqArr = (got, want, why) => {
    const good = JSON.stringify(got) === JSON.stringify(want);
    st.total++;
    if (!good) st.bad++;
    console.log(`  ${good ? "✓" : "✗"} ${why}: ${JSON.stringify(got)} → ${good ? "" : JSON.stringify(want)}`);
  };
  return { eq, eqN, eqArr, st };
}

/** 波次推导用例组(R-24,28-13):次序从 depends_on 推导,不从手写来 */
export function runWaveFromDagCases({ eqN }) {
  const chain = [{ id: "a", depends: [] }, { id: "b", depends: ["a"] }, { id: "c", depends: ["b"] }];
  const w = deriveWaves(chain);
  eqN(w.get("a"), 1, "wvd-1 无依赖推导 1");
  eqN(`${w.get("a")}/${w.get("b")}/${w.get("c")}`, "1/2/3", "wvd-2 链式三票推导递增");
  eqN(deriveWaves([{ id: "x", depends: ["外部-不在集合"] }]).get("x"), 1, "wvd-3 依赖不在集合内按 0 计");
  const real06 = deriveWaves([
    { id: "28-01", depends: [] }, { id: "28-02", depends: ["28-01"] }, { id: "28-03", depends: ["28-01", "28-02"] },
    { id: "28-05", depends: ["28-02", "28-03"] }, { id: "28-06", depends: ["28-02", "28-05"] },
  ]);
  eqN(real06.get("28-06"), 5, "wvd-4 28-06 真实形态推导 5(手写 6 与之不符,门在 --plan 批图区判红)");
}

/** 机器门族用例组(28-10):真调 checkPlanQuality,判据掏空时这些锚点一起红 */
export function runReviewGateCases({ eqN }) {
  const mk = (verify) => [
    "---", "phase: \"41\"", "plan: \"01\"", "goal: 夹具票", "files_modified:", "  - bin/x.mjs",
    "depends_on: []", "cwd: .", "---", "", "## T1 夹具", "", "- **files**: bin/x.mjs",
    "- **action**: 改 bin/x.mjs", "- **verify**: " + verify,
  ].join("\n");
  const r1 = checkPlanQuality(mk("f(){ false; local code; code=$?; }"), { baseline: new Map() });
  eqN(r1.problems.some((p) => p.family === "F16-exit-code-capture-adjacency"), true, "rgv-1 F16 捕获邻接(local 后才捕 $? 必红)");
  const big = "echo x;".repeat(600);
  const r2 = checkPlanQuality(mk(big), { baseline: new Map() });
  eqN(r2.problems.some((p) => p.family === "F6-budget" && p.msg.includes("[TICKET-SIZE]")), true, "rgv-2 单行巨串 verify 被 [TICKET-SIZE] 字节门判红");
  const r3 = checkPlanQuality(mk(big), { baseline: new Map(), planId: "28-06" });
  eqN(r3.problems.some((p) => p.family === "F6-budget"), false, "rgv-3 SIZE_EXEMPT 内票号豁免 F6(决定 #1)");
  eqN(SIZE_EXEMPT.has("28-09"), true, "rgv-3b 豁免名单含退清单票 28-09");
  const r4 = checkPlanQuality(mk('node -e "1"'), { baseline: new Map() });
  eqN(r4.problems.some((p) => p.family === "F1-verify-blind"), true, "rgv-4 verify 不碰交付文件判 F1 盲验");
}

/** sequencing 阶段序门用例组(41-02):缺节只黄、未点名/重复/逆序判红、R 票豁免 */
export function runSequencingGateCases({ eqN }) {
  const plan = (phase, planNo, depends = "[]") => [
    "---", `phase: "${phase}"`, `plan: "${planNo}"`, "goal: 夹具票", "files_modified:", "  - bin/x.mjs",
    `depends_on: ${depends}`, "cwd: .", "---", "", "## T1 夹具", "", "- **files**: bin/x.mjs",
    "- **action**: 改 bin/x.mjs", "- **verify**: node -e \"1\"", "- **done**: 夹具",
  ].join("\n");
  const sib = (phase, planNo) => ["---", `phase: "${phase}"`, `plan: "${planNo}"`, "---", "", "## T1 兄弟票", ""].join("\n");
  const ctxWith = (rows) => [
    "**Gathered:** 2026-12-03",
    "<sequencing>",
    "| 阶段 | 内容 | 票 | 顺序依据 | 完成判据 | 可并行 |",
    "|---|---|---|---|---|---|",
    ...rows,
    "</sequencing>",
  ].join("\n");

  // 无 <sequencing> + 3 张常规票 → advisory(黄),不判红
  const s1 = checkPlanQuality(plan("41", "01"), { baseline: new Map(), siblings: [sib("41", "02"), sib("41", "03")] })
    .problems.filter((p) => p.family === "sequencing");
  eqN(s1.length, 1, "seq-1 无 sequencing + 3 张常规票 → 恰好一条 sequencing 发现");
  eqN(s1[0]?.severity, "advisory", "seq-1b 缺节的 sequencing 发现是 advisory(黄,不拦)");

  // 有节 + 本票未被点名 → 非 advisory(直接红)
  const s2 = checkPlanQuality(plan("41", "01"), {
    baseline: new Map(),
    contextText: ctxWith(["| S0 | 模板 | 41-02 | 事实甲 | 判据甲 | 否 |", "| S1 | 门禁 | 41-03 | 事实乙 | 判据乙 | 否 |"]),
  }).problems.filter((p) => p.family === "sequencing");
  eqN(s2.length > 0, true, "seq-2 有节但本票未被点名 → 有 sequencing 发现");
  eqN(s2.every((p) => p.severity !== "advisory"), true, "seq-2b 未点名是 blocker,不是 advisory");

  // 有节 + depends_on 指向更晚阶段 → 红
  const s3 = checkPlanQuality(plan("41", "02", '["41-01"]'), {
    baseline: new Map(),
    contextText: ctxWith(["| S0 | 门禁 | 41-02 | 事实甲 | 判据甲 | 否 |", "| S1 | 模板 | 41-01 | 事实乙 | 判据乙 | 否 |"]),
  }).problems.filter((p) => p.family === "sequencing");
  eqN(s3.length > 0, true, "seq-3 depends_on 指向更晚阶段 → 判逆序");

  // 有节 + 同阶段/正序 → 0 条 sequencing 发现
  const s4 = checkPlanQuality(plan("41", "02", '["41-01"]'), {
    baseline: new Map(),
    contextText: ctxWith(["| S0 | 模板 | 41-01 | 事实甲 | 判据甲 | 否 |", "| S1 | 门禁 | 41-02 | 事实乙 | 判据乙 | 是 |"]),
  }).problems.filter((p) => p.family === "sequencing");
  eqN(s4.length, 0, "seq-4 阶段正序且本票被点名 → 零 sequencing 发现");

  // R 票未被点名 → 不因 sequencing 判红
  const s5 = checkPlanQuality(plan("41", "R1"), {
    baseline: new Map(),
    contextText: ctxWith(["| S0 | 模板 | 41-01 | 事实甲 | 判据甲 | 否 |", "| S1 | 门禁 | 41-02 | 事实乙 | 判据乙 | 是 |"]),
  }).problems.filter((p) => p.family === "sequencing");
  eqN(s5.length, 0, "seq-5 点修票 41-R1 未被点名 → 不判红(阶段序不约束 R 票)");
}

/** F17 deferred 认领未摘除用例组(I-035,#39):同一件工作双重呈现 → advisory 黄牌 */
export function runDeferredClaimCases({ eqN }) {
  const plan = (action, files = "bin/x.mjs") => [
    "---", "phase: \"41\"", "plan: \"01\"", "goal: 夹具票", "files_modified:", "  - " + files,
    "depends_on: []", "cwd: .", "---", "", "## T1 夹具", "", "- **files**: " + files,
    "- **action**: " + action, "- **verify**: node -e \"1\"", "- **done**: 夹具",
  ].join("\n");
  const ctxWith = (deferred) => ["<deferred>", deferred, "</deferred>"].join("\n");

  // 病:票面真去做了 deferred 里那条,deferred 没摘 → advisory 提示摘除
  // 形状照真实工件(deferred 条目以 **粗体关键词** 开头,见 28-CONTEXT 的 <deferred> 段)
  const r1 = checkPlanQuality(plan("实现导出 CSV 功能"), {
    baseline: new Map(), contextText: ctxWith("- **导出 CSV 功能**:以后再说,独立 phase 处理"),
  }).problems.filter((p) => p.family === "F17-deferred-claimed");
  eqN(r1.length, 1, "F17-1 deferred 条目被本票认领 → 恰好一条发现");
  eqN(r1[0]?.severity, "advisory", "F17-1b F17 是 advisory(黄牌,不拦工 —— 判断题归预审)");
  eqN(r1[0]?.msg.includes("摘除") === true, true, "F17-1c 提示指向「摘除或改写范围」(双重呈现的治法)");

  // 兄弟票认领也算(认领可能不发生在本票上)
  const sib = ["---", "phase: \"41\"", "plan: \"02\"", "---", "", "## T1 兄弟票", "",
    "- **files**: bin/y.mjs", "- **action**: 补导出 CSV 的后端接口", "- **done**: 夹具"].join("\n");
  const r2 = checkPlanQuality(plan("无关动作"), {
    baseline: new Map(), contextText: ctxWith("- **导出 CSV 功能**:以后再说,独立 phase 处理"), siblings: [sib],
  }).problems.filter((p) => p.family === "F17-deferred-claimed");
  eqN(r2.length, 1, "F17-2 deferred 条目被兄弟票认领 → 也报出(不能只看本票)");
  eqN(r2[0]?.msg.includes("T1") === true, true, "F17-2b 报出的是认领那张票的票号");

  // 反向孪生:deferred 与票面无实质重叠 → 零发现(不许泛报)
  const r3 = checkPlanQuality(plan("改 bin/x.mjs 的运行"), {
    baseline: new Map(), contextText: ctxWith("- **接入第三方支付网关**:将来考虑"),
  }).problems.filter((p) => p.family === "F17-deferred-claimed");
  eqN(r3.length, 0, "F17-3 deferred 与票面无重叠 → 零发现(不泛报)");

  // 无 deferred 段 → 本门不适用(判不了不猜)
  const r4 = checkPlanQuality(plan("实现导出 CSV 功能"), {
    baseline: new Map(), contextText: "<domain>没有 deferred 段</domain>",
  }).problems.filter((p) => p.family === "F17-deferred-claimed");
  eqN(r4.length, 0, "F17-4 CONTEXT 无 <deferred> 段 → 本门跳过");

  // 短片段不命中(噪声词):3 字标识符片段命中不算实质重叠
  const r5 = checkPlanQuality(plan("补一个 yml 配置"), {
    baseline: new Map(), contextText: ctxWith("- **配置文件 yaml**:以后再说"),
  }).problems.filter((p) => p.family === "F17-deferred-claimed");
  eqN(r5.length, 0, "F17-5 只命中 3 字标识符片段 → 零发现(命中判据要求 ≥4 字片段)");
}

/** phase 级收敛用例组(28-11):收敛取代票级、停滞升级、machine 分类降级、祖父路径 */
export function runConvergenceCases({ eqN }) {
  const dir = mkdtempSync(join(tmpdir(), "ar-conv-"));
  mkdirSync(join(dir, ".planning"), { recursive: true });
  const MD = String.fromCharCode(46) + "md";
  const fm = (o) => ["---", ...Object.entries(o).map(([k, v]) => k + ": " + v), "---"].join("\n");
  writeFileSync(join(dir, ".planning", "99-REVIEW-CONVERGENCE-r1" + MD), fm({ round: 1, new_judgment: 3, open_judgment: 1, status: "blocked" }));
  const c1 = readPhaseConvergence(join(dir, ".planning"), "99");
  eqN(c1.present && !c1.stalled, true, "rcv-1 单轮收敛工件在场且不判停");
  writeFileSync(join(dir, ".planning", "99-REVIEW-CONVERGENCE-r2" + MD), fm({ round: 2, new_judgment: 3, open_judgment: 2, status: "blocked" }));
  eqN(readPhaseConvergence(join(dir, ".planning"), "99").stalled, true, "rcv-2 相邻两轮 new_judgment 不降判停");
  writeFileSync(join(dir, ".planning", "99-01-PLAN-CHECK" + MD), fm({ status: "blocked", plan: "99-01", blockers: 2, warnings: 0 }) + "\n- [BLOCKER] cargo test -- no_case 零匹配假绿(零数据输入会绿)\n- [BLOCKER] 断言计数把表头算进表体,数错(自证类)");
  const cls = classifyArtifactBlockers(join(dir, ".planning", "99-01-PLAN-CHECK" + MD));
  eqN(cls.judgmentCount, 0, "rcv-3 两条机器可判 BLOCKER 全部分类降级");
  writeFileSync(join(dir, ".planning", "99-01-PLAN" + MD), ["---", "phase: \"99\"", "plan: \"01\"", "goal: 夹具", "files_modified:", "  - x.md", "depends_on: []", "cwd: .", "---", "", "## T1", "", "- **files**: x.md", "- **action**: 改 x.md", "- **verify**: node -e \"0\"", "- **done**: 夹具即本行"].join("\n"));
  const sup = checkPlanReady({ planPath: join(dir, ".planning", "99-01-PLAN" + MD) }, { superseded: true });
  eqN(sup.state, "passed", "rcv-4 superseded 下全 machine 类降级不拦工");

  // wave-dag-deps(D-30-04):depends_on 列表形此前不可见(两张取值口只读同行内联值)
  // ⇒ 合法票面被误红(R-24 摩擦档 high 的根因之一)。解析器形态钉住。
  const LIST_ONE = 'depends_on:\n  - "30-01"';
  const LIST_MULTI = 'depends_on:\n  - 30-01\n  - 30-02\ncwd: .';
  const INLINE_MULTI = 'depends_on: "30-01, 30-02"';
  const EMPTY_ARR = 'depends_on: []';
  eqN(JSON.stringify(depsFromPlanText(LIST_ONE)), '["30-01"]', "wave-dag-deps-1 列表形单值");
  eqN(JSON.stringify(depsFromPlanText(LIST_MULTI)), '["30-01","30-02"]', "wave-dag-deps-2 列表形多值,遇非列表行停止");
  eqN(JSON.stringify(depsFromPlanText(INLINE_MULTI)), '["30-01","30-02"]', "wave-dag-deps-3 内联多值(旧口径不回归)");
  eqN(JSON.stringify(depsFromPlanText(EMPTY_ARR)), '[]', "wave-dag-deps-4 空数组");
  // ---- R 票票号孪生(36-R2,I-023):deps 解析认点修 <NN>-Rk 整票号;常规 NN-MM 零变化(上四条即锚) ----
  eqN(JSON.stringify(depsFromPlanText('depends_on: "36-R1"')), '["36-R1"]', "wave-dag-deps-5 内联 R 票认点修格式(整票号)");
  eqN(JSON.stringify(depsFromPlanText('depends_on:\n  - "36-R1"\n  - 30-02')), '["36-R1","30-02"]', "wave-dag-deps-6 列表形 R 票认点修格式(常规票同列表零变化)");
  const legacy = checkPlanReady({ planPath: join(dir, ".planning", "99-01-PLAN" + MD) });
  eqN(legacy.state === "blocked" || legacy.state === "missing", true, "rcv-4b 祖父路径:无收敛工件时保持票级旧判");
  // rcv-5/6/7/8:逐票预审工件契约门必须与 checkPlanReady 同一 superseded 口径(R-26)。
  // 修之前:phase 级收敛工件在场,票级工件门照样报「缺预审结论」→ 29 起的新流程每张票恒红。
  const fmParse = (p) => {
    const t = readFileSync(p, "utf8");
    const m = t.match(/^---\n([\s\S]*?)\n---/);
    const o = {};
    if (m) for (const l of m[1].split("\n")) { const i = l.indexOf(":"); if (i > 0) o[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
    return o;
  };
  writeFileSync(join(dir, ".planning", "99-02-PLAN" + MD), ["---", "phase: \"99\"", "---", "", "## T1"].join("\n"));
  writeFileSync(join(dir, ".planning", "99-02-SUMMARY" + MD), ["---", "phase: \"99\"", "status: complete", "duration: 35m", "---", "", "夹具"].join("\n"));
  const noConv = checkPlanCheckArtifacts({ dir: join(dir, ".planning"), plans: ["99-02-PLAN" + MD], summaries: ["99-02-SUMMARY" + MD], frontmatter: fmParse, supersededPhases: new Set() });
  eqN(noConv.some((m) => m.includes("99-02: 已经开工却没有预审结论")), true, "rcv-5 无 phase 级收敛工件时,缺票级预审工件照样判红(门没被放空)");
  const withConv = checkPlanCheckArtifacts({ dir: join(dir, ".planning"), plans: ["99-02-PLAN" + MD], summaries: ["99-02-SUMMARY" + MD], frontmatter: fmParse, supersededPhases: new Set(["99"]) });
  eqN(withConv.some((m) => m.includes("99-02: 已经开工却没有预审结论")), false, "rcv-6 phase 级收敛工件在场 ⇒ 票级预审被取代(R-26),不再报缺票级工件");
  writeFileSync(join(dir, ".planning", "99-03-PLAN" + MD), ["---", "phase: \"99\"", "---", "", "## T1"].join("\n"));
  writeFileSync(join(dir, ".planning", "99-03-SUMMARY" + MD), ["---", "phase: \"99\"", "status: complete", "duration: 35m", "---", "", "夹具"].join("\n"));
  writeFileSync(join(dir, ".planning", "99-03-PLAN-CHECK" + MD), fm({ status: "乱写", plan: "99-03", blockers: 0, warnings: 0 }));
  const badShape = checkPlanCheckArtifacts({ dir: join(dir, ".planning"), plans: ["99-03-PLAN" + MD], summaries: ["99-03-SUMMARY" + MD], frontmatter: fmParse, supersededPhases: new Set(["99"]) });
  eqN(badShape.some((m) => m.includes("99-03-PLAN-CHECK" + MD + ": status 非法或缺失")), true, "rcv-7 收敛取代只豁免「缺票级工件」,在场的票级工件形状非法照样判红");
  const otherPhase = checkPlanCheckArtifacts({ dir: join(dir, ".planning"), plans: ["99-02-PLAN" + MD], summaries: ["99-02-SUMMARY" + MD], frontmatter: fmParse, supersededPhases: new Set(["98"]) });
  eqN(otherPhase.some((m) => m.includes("99-02: 已经开工却没有预审结论")), true, "rcv-7b 取代按票自己的 phase 号判:别的 phase 的收敛工件不能免掉这张票的要求");
  // rcv-8:形状不合的收敛工件不算在场 —— 否则一个空文件就能让整 phase 的「缺票级工件」不再报
  const badConvDir = mkdtempSync(join(tmpdir(), "ar-conv-bad-"));
  mkdirSync(join(badConvDir, ".planning"), { recursive: true });
  writeFileSync(join(badConvDir, ".planning", "99-REVIEW-CONVERGENCE" + MD), fm({ status: "passed" }));
  eqN(readPhaseConvergence(join(badConvDir, ".planning"), "99").present, false, "rcv-8 缺 round/new_judgment 的收敛工件不算在场(取代只免「缺」,不免「坏」)");
  rmSync(badConvDir, { recursive: true, force: true });
  // rcv-9:端到端 —— 接线也在内(目录、phase 号、取代信号),在真实 .planning 上跑检查器
  const e2eDir = mkdtempSync(join(tmpdir(), "ar-conv-e2e-"));
  const e2ePlan = join(e2eDir, ".planning");
  mkdirSync(e2ePlan, { recursive: true });
  // 不写 active_phase:root 布局这时圈全 phase(冷启动/兜底那条路)——
  // 只有多 phase 同框,才测得出「取代按票自己的 phase 号判,不被别的 phase 的收敛工件顺带免掉」。
  writeFileSync(join(e2ePlan, "STATE.md"), "---\nstatus: verifying\nactive_phase: \"\"\n---\n");
  writeFileSync(join(e2ePlan, "29-CONTEXT.md"), "---\nphase: \"29\"\n---\n\n<domain>\n夹具\n</domain>\n");
  writeFileSync(join(e2ePlan, "29-01-PLAN.md"), "---\nphase: \"29\"\nplan: \"01\"\n---\n\n## T1\n");
  writeFileSync(join(e2ePlan, "29-01-SUMMARY.md"), "---\nphase: \"29\"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n\n## One-liner\n\n夹具\n");
  // 另一个 phase 的票(28-01):没有自己的收敛工件
  writeFileSync(join(e2ePlan, "28-01-PLAN.md"), "---\nphase: \"28\"\nplan: \"01\"\n---\n\n## T1\n");
  writeFileSync(join(e2ePlan, "28-01-SUMMARY.md"), "---\nphase: \"28\"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n\n## One-liner\n\n夹具\n");
  const checkerPath = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "gsd-state-check.mjs");
  // 检查器有红项时退出码非 0 → execFileSync 抛错,stdout 得从 err 里取(丢了就变成假绿)
  const runCheckerJson = (dir) => {
    let out = "";
    try {
      out = execFileSync(process.execPath, [checkerPath, "--json"], { cwd: dir, encoding: "utf8", stdio: "pipe", env: { ...process.env, GSD_SANDBOX: "1", GSD_PROJECT_DIR: "", GSD_TELEMETRY_PATH: join(dir, "telemetry.jsonl") } });
    } catch (e) { out = String(e.stdout || ""); }
    try { return JSON.parse(out); } catch { return null; }
  };
  const noConvJson = runCheckerJson(e2eDir);
  eqN(!!noConvJson, true, "rcv-9a 端到端:检查器跑完了并输出 JSON(崩了或没输出不算通过)");
  eqN((noConvJson?.errors ?? []).some((e) => String(e.message).includes("已经开工却没有预审结论")), true, "rcv-9b 端到端:无收敛工件时检查器判「缺票级预审工件」");
  writeFileSync(join(e2ePlan, "29-REVIEW-CONVERGENCE.md"), fm({ phase: "29", round: 1, new_judgment: 0, open_judgment: 0, status: "passed" }) + "\n# 29 收敛\n");
  const convJson = runCheckerJson(e2eDir);
  eqN(!!convJson, true, "rcv-9c 端到端:有收敛工件时检查器也跑完了");
  eqN((convJson?.errors ?? []).some((e) => String(e.message).includes("29-01: 已经开工却没有预审结论")), false, "rcv-9d 端到端:有 phase 级收敛工件时,29 的票不再报「缺票级预审工件」");
  eqN((convJson?.errors ?? []).some((e) => String(e.message).includes("28-01: 已经开工却没有预审结论")), true, "rcv-9e 端到端:别的 phase(28)的票仍判红 —— 取代按票自己的 phase 号,不按 active_phase");
  rmSync(e2eDir, { recursive: true, force: true });
  // rcv-10:phases 布局 —— 收敛工件落在 phase 目录里(.planning/phases/<NN>/),root 布局那条路覆盖不到
  const phDir = mkdtempSync(join(tmpdir(), "ar-conv-phases-"));
  const phPhase = join(phDir, ".planning", "phases", "29");
  mkdirSync(phPhase, { recursive: true });
  writeFileSync(join(phDir, ".planning", "STATE.md"), "---\nstatus: verifying\nactive_phase: \"29\"\n---\n");
  writeFileSync(join(phPhase, "29-CONTEXT.md"), "---\nphase: \"29\"\n---\n\n<domain>\n夹具\n</domain>\n");
  writeFileSync(join(phPhase, "29-01-PLAN.md"), "---\nphase: \"29\"\nplan: \"01\"\n---\n\n## T1\n");
  writeFileSync(join(phPhase, "29-01-SUMMARY.md"), "---\nphase: \"29\"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n\n## One-liner\n\n夹具\n");
  writeFileSync(join(phPhase, "29-REVIEW-CONVERGENCE.md"), fm({ phase: "29", round: 1, new_judgment: 0, open_judgment: 0, status: "passed" }) + "\n# 29 收敛\n");
  const phJson = runCheckerJson(phDir);
  eqN(!!phJson, true, "rcv-10a phases 布局:检查器跑完了并输出 JSON");
  eqN((phJson?.errors ?? []).some((e) => String(e.message).includes("已经开工却没有预审结论")), false, "rcv-10b phases 布局:收敛工件落在 phase 目录里时,票级「缺预审工件」不报 —— 两种布局同一口径");
  rmSync(phDir, { recursive: true, force: true });
  // ---- 13-R1 孪生(I-021 类级修复):BLOCKER 扫描认全真实格式 + 轮次上限落地 ----
  // 夹具吃真实产出现场样本(T-22),不再按实现形状自造 —— 夹具与实现同盲是 I-021 复发的直接机制:
  // · 标题形 = mm-gsd-plan-reviewer 卡原生输出(**F1 [BLOCKER] …**;宿主侧卡不进版本控制,
  //   逐字样本按 .planning/issues/I-021.md「根因」节引用的形态自造)
  // · 列表形 = 本仓 .planning/36-REVIEW-CONVERGENCE.md「BLOCKER 处置」节真实列表行(F1,逐字)
  //   + PLAN-CHECK 工件的 severity 记号(- [BLOCKER] )成工件形状
  const shapeDir = mkdtempSync(join(tmpdir(), "ar-conv-shape-"));
  mkdirSync(join(shapeDir, ".planning"), { recursive: true });
  const shapeCf = (n) => join(shapeDir, ".planning", n + MD);
  const headingForm = "**F1 [BLOCKER] 34-01 T2「清理 gsd-state-check.mjs 正则」子句零认领 —— state-derive 必须单一导出 VAGUE_FILE/DEP_RE";
  const listForm = "- [BLOCKER] **F1 commit-tree 路线静默拆除 pre-commit 门禁** → T1 改回「正常 git commit」(钩子照跑)";
  const proseMention = "复核结论:四件套齐、前提存在、判据有判别力,机械判据零 ✗;".repeat(4) + "全文无 [BLOCKER] 级发现。";
  writeFileSync(shapeCf("hd"), headingForm);
  eqN(classifyArtifactBlockers(shapeCf("hd")).total, 1, "13R1-a 标题形计数:reviewer 卡原生 **F1 [BLOCKER]** 行计入(列表项不再垄断)");
  writeFileSync(shapeCf("li"), listForm);
  eqN(classifyArtifactBlockers(shapeCf("li")).total, 1, "13R1-b 列表形计数:- [BLOCKER] 列表行照旧计入(28-11 口径不回归)");
  writeFileSync(shapeCf("pr"), proseMention);
  eqN(classifyArtifactBlockers(shapeCf("pr")).total, 0, "13R1-c 散文提及不计负例:记号在行首区域(去空白后 80 字符)之外 → 零计数(W8 假红方向)");
  // 轮次上限:作用域钉死票级 PLAN-CHECK;收敛工件自己的 round 语义(readPhaseConvergence)不动
  const shapePlan = join(shapeDir, ".planning", "13-R1-PLAN" + MD);
  writeFileSync(shapePlan, '---\nphase: "13"\n---\n');
  const putShapeCheck = (o) => writeFileSync(shapeCf("13-R1-PLAN-CHECK"), fm(o));
  putShapeCheck({ status: "passed", blockers: 0, warnings: 0, round: 3 });
  eqN(checkPlanReady({ planPath: shapePlan }).state, "blocked", "13R1-d round>2 判红:整改轮次到顶,升级到人");
  putShapeCheck({ status: "passed", blockers: 0, warnings: 0 });
  eqN(checkPlanReady({ planPath: shapePlan }).state, "passed", "13R1-e 无 round 字段不判(历史工件零误伤)");
  putShapeCheck({ status: "passed", blockers: 2, warnings: 0 });
  eqN(checkPlanReady({ planPath: shapePlan }).state, "blocked", "13R1-f status=passed 且 blockers≠0 照红(:567 不变式在宽化后原样保留)");
  rmSync(shapeDir, { recursive: true, force: true });
}

/** 可选包机制用例组(28-01,D-03/D-07/REQ-58):判定只认 packs.mjs 公开 API,夹具唯一来自 makePackFixture */
export function runPackCases({ eqN }) {
  const fx = makePackFixture();
  const packs = discoverPacks(fx.root);
  const fake = packs.find((p) => p.name === fx.fake);
  eqN(fake ? [fake.entry === fx.fakeEntry, fake.display === fx.display, (fake.aliases ?? []).join(",")].join(",") : "missing", "true,true,fk,version", "pack-1 声明 entry 的目录被认成包且 entry/display/aliases 读对");
  eqN(packs.some((p) => p.name === fx.plain), false, "pack-2 没声明 entry 的目录不算包");
  eqN(resolvePack(packs, "fake")?.name, fx.fake, "pack-3 resolvePack 按包名命中");
  eqN([resolvePack(packs, "fk")?.name, resolvePack(packs, "nk")?.name].join(","), [fx.fake, fx.noopt].join(","), "pack-4 按 aliases 命中(无引号与带引号两种写法都认)");
  eqN(resolvePack(packs, "nope") ?? null, null, "pack-5 不存在的命令返回空(不误命中)");
  const ar = buildRouteBrief({ stage: null, skillsRoot: fx.root, projectRoot: ".", home: tmpdir(), activePhase: null });
  eqN([ar.skills.some((s) => s.skill === fx.fake), ar.packs.some((p) => p.name === fx.fake), ar.skills.some((s) => s.skill === fx.noopt)].join(","), "false,true,true", "pack-6 optional 包不进环进 packs 栏;无 optional 的照旧在环里");
  const en = resolveEntry(packs.find((p) => p.name === fx.broken));
  eqN([String(en.missing), en.message.includes(fx.brokenEntry)].join(","), "true,true", "pack-7 入口缺失报 missing 并给带入口路径的人话");
  rmSync(fx.root, { recursive: true, force: true });
  rmSync(fx.plainRoot, { recursive: true, force: true });
}

/** 工具遥测视图纯函数用例组(28-02 T2 自核心 selftests 搬入):按本地日切桶/异 cwd 过滤/空态/import 无副作用。
 *  服务层与模板断言在 包自测 board-probe(28-02 D-03)。 */
export function runTelemetryViewCases({ eqN, eqArr }) {
  const MODULE_PATH = fileURLToPath(new URL("./telemetry-view.mjs", import.meta.url));
  const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const localDay = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const pathVariant = (p) => {
    const seg = p.split(/[\\/]/);
    seg[seg.length - 1] = seg[seg.length - 1].toUpperCase();
    return seg.join("\\") + "\\";
  };
  // 夹具 instant:本地凌晨 02:00 与次日 02:00 —— 东八区宿主上落前一个 UTC 日,「本地日切桶」与「UTC 日切桶」可判别
  const now = new Date();
  const instantA = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 2, 0, 0);
  const instantB = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 2, 0, 0);
  const tsA = instantA.toISOString(), tsB = instantB.toISOString();
  const dayA = localDay(new Date(tsA)), dayB = localDay(new Date(tsB));
  const variant = pathVariant(PROJECT_ROOT);
  const otherDir = PROJECT_ROOT + "-other";
  const fixtureDir = mkdtempSync(join(tmpdir(), "mm-gsd-tel-fixture-"));
  const fixtureFile = join(fixtureDir, "tools.jsonl");
  const fixtureRows = [
    { ts: tsA, cwd: variant, tool: "Bash" },
    { ts: tsA, cwd: PROJECT_ROOT, tool: "Bash" },
    { ts: tsB, cwd: PROJECT_ROOT, tool: "Read" },
    { ts: tsB, cwd: otherDir, tool: "Write" },
  ];
  writeFileSync(fixtureFile, fixtureRows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
  const rows = readFileSync(fixtureFile, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  const tel = aggregateByDay(rows, PROJECT_ROOT);
  eqN(dayA !== dayB, true, "遥测夹具自证:两个 instant 落在两个本地日(判别力前提)");
  eqArr([...new Set(tel.series.map((s) => s.date))].sort(), [dayA, dayB].sort(), "遥测日切桶按本地日期");
  eqN(tel.byTool.Write === undefined && tel.total === 3, true, "遥测异 cwd 不计入");
  eqArr({ Bash: tel.byTool.Bash, Read: tel.byTool.Read, keys: Object.keys(tel.byTool).sort() }, { Bash: 2, Read: 1, keys: ["Bash", "Read"] }, "遥测硬编码期望:Bash 2 / Read 1");
  eqN(tel.series.length, 2, "遥测序列长度 2");
  const emptyTel = aggregateByDay([], PROJECT_ROOT);
  eqN(emptyTel.series.length === 0 && emptyTel.empty === true, true, "遥测空夹具走空态");
  // import 副作用探针(R-16 真导入 references/:顶层 exit 会让整场 health 假绿)
  const marker = "TELEMETRY_VIEW_IMPORT_OK";
  const emptyDir = mkdtempSync(join(tmpdir(), "telemetry-view-empty-"));
  const url = pathToFileURL(MODULE_PATH).href;
  const code = `await import(${JSON.stringify(url)});\nprocess.stdout.write(${JSON.stringify(marker)});`;
  const res = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: emptyDir, encoding: "utf8" });
  const left = readdirSync(emptyDir);
  rmSync(emptyDir, { recursive: true, force: true });
  eqN(res.status === 0 && res.stdout === marker && res.stderr === "" && left.length === 0, true, "遥测 import 无副作用");
  rmSync(fixtureDir, { recursive: true, force: true });

  // ---- 42-02(REQ-87):派生函数(真调 derive*)+ 实例归并 + 三个数的判别用例 ----
  // 反方向纪律:每条都有孪生(该红的不红 / 该不红的不红),不许只断言「不抛异常」。
  // 夹具走注入的临时文件(mkdtemp + GSD_TOOL_TELEMETRY_PATH),**不碰真实 ~/.agents/mm-gsd-tools.jsonl**。
  const ROLE_LINE = "你是 mm-gsd 的施工方,照 PLAN 施工,只做这一票:phase 42 的 42-02 遥测实例身份与三个数。";
  const PROMPT_BODY = [
    "- 仓库根:D:/workspace/gsd-monster/mm-gsd-core",
    "- 你的票面(唯一权威的四件套):.planning/42-02-PLAN.md",
    "- 方向:同一评审对象 + 同一打分口径(评审员按方向固定,I-036)",
    "- 白名单理由:① 全新模块首次进场",
    "- 施工纪律:不重做调研、不审批图纸;偏差记进 SUMMARY 并停下升级",
    "- 验证:node skills/mm-gsd-loop/scripts/gsd-state-check.mjs --selfcheck",
    "- 回报:改了哪些文件、实测提交号、SUMMARY 路径、验证命令与结果、偏差",
  ].join("\n");
  const PROMPT = ROLE_LINE + "\n\n" + PROMPT_BODY + "\n";
  const fpFull = deriveDirectionFingerprint(PROMPT, "", "gsd-worker");
  // ① 派生:角色段 / 首行 / 票号
  eqN(deriveRole(PROMPT).includes("你是 mm-gsd 的施工方"), true, "42-02-d1 角色段取到派发提示词首段的角色声明");
  eqN(derivePromptLine1(PROMPT) === ROLE_LINE, true, "42-02-d2 首行机械截取(白名单落点的锚)");
  eqN(deriveTicketKey(PROMPT, "") === "42-02", true, "42-02-d3 票号抽到 42-02");
  eqN(deriveTicketKey("这活没有票号", "") === "", true, "42-02-d4 票号抽不到返回空串(不许拿项目根冒充 phase)");
  eqN(deriveTicketKey("今天 2026-12-10 的活", "") === "", true, "42-02-d5 ISO 日期不被抽成票号(否则 phase 串号)");
  // ② 去掉角色首段后余下正文非空 —— 「80 字窗口被角色段吃空 → 指纹退化成常量」那个坑的防线
  eqN(fpFull !== "", true, "42-02-d6 去掉角色首段后余下正文非空(指纹非空,没退化成常量)");
  eqN(deriveDirectionFingerprint(ROLE_LINE, "", "gsd-worker") === "", true, "42-02-d6b 去掉角色首段后正文为空 → 指纹给空串,不给常量哈希");
  // ③ 归一化:轮次标记与票号不进指纹
  eqN(deriveDirectionFingerprint(PROMPT + "\n- 第 2 轮\n", "", "gsd-worker") === deriveDirectionFingerprint(PROMPT + "\n- 第 3 轮\n", "", "gsd-worker"), true, "42-02-d7 轮次标记去掉后同一方向的指纹相同");
  eqN(deriveDirectionFingerprint(PROMPT.replace("42-02", "43-01"), "", "gsd-worker") === fpFull, true, "42-02-d8 票号不进指纹(票号是独立的分组键)");
  // ④ 截断窗口不改变指纹:指纹是**全篇**算的,不是落库的 80 字窗口算的
  eqN(deriveDirectionFingerprint(PROMPT.slice(0, 80), "", "gsd-worker") !== fpFull, true, "42-02-d9 用 80 字窗口算会得到不同指纹 ⇒ 实现没把窗口当输入");
  const stored80 = { prompt_head: PROMPT.slice(0, 80), fp: deriveDirectionFingerprint(PROMPT, "", "gsd-worker") };
  const stored300 = { prompt_head: PROMPT.slice(0, 300), fp: deriveDirectionFingerprint(PROMPT, "", "gsd-worker") };
  eqN(stored80.fp === stored300.fp && stored80.fp === fpFull, true, "42-02-d9b 落库窗口从 80 改成 300,指纹不变(派生在截断之前做完)");
  // ⑤ 白名单声明窗口
  eqN(derivePromptScan(PROMPT).length === 300, true, "42-02-d10 白名单窗口 = 前 300 字");
  eqN(derivePromptScan(PROMPT).includes("白名单理由"), true, "42-02-d11 白名单声明落在 prompt_scan 窗口内(写到后面就认不出)");
  // ⑥ hook 真跑一遍:五个新独立键 + 截断口径不变 + 34-02 语义没动
  const hookPath = join(dirname(fileURLToPath(import.meta.url)), "..", "hooks", "mm-gsd-tool-telemetry.mjs");
  const hookTmp = mkdtempSync(join(tmpdir(), "mm-gsd-hook-t42-"));
  const hookLog = join(hookTmp, "tools.jsonl");
  const hookPayload = {
    tool_name: "Task", cwd: PROJECT_ROOT,
    tool_input: { subagent_type: "gsd-worker", prompt: PROMPT, description: "42-02 遥测实例身份与三个数", agent_id: "inst-abc" },
  };
  execFileSync(process.execPath, [hookPath], {
    input: JSON.stringify(hookPayload), encoding: "utf8",
    env: { ...process.env, GSD_TOOL_TELEMETRY: "1", GSD_TOOL_TELEMETRY_PATH: hookLog },
  });
  const hookRow = JSON.parse(readFileSync(hookLog, "utf8").trim());
  eqN(String(hookRow.role ?? "").includes("你是 mm-gsd 的施工方"), true, "42-02-h1 子代理行带 role(独立键,不折进 brief)");
  eqN(hookRow.fp === fpFull, true, "42-02-h2 子代理行带 fp,且与 derive* 同源同值");
  eqN(hookRow.tk === "42-02", true, "42-02-h3 子代理行带 tk");
  eqN(String(hookRow.prompt_scan ?? "").length === 300 && String(hookRow.prompt_scan).includes("白名单理由"), true, "42-02-h4 子代理行带 prompt_scan(前 300 字,含白名单声明)");
  eqN(hookRow.instance_id === "inst-abc", true, "42-02-h5 子代理行带 instance_id(宿主给的稳定标识)");
  eqN(String(hookRow.prompt_head ?? "").length === 80 && hookRow.prompt_head !== hookRow.prompt_scan, true, "42-02-h6 prompt_head 仍截 80(可读字段口径不变),派生在截断之前做完");
  eqN(hookRow.is_resume === false && hookRow.resume_src === "", true, "42-02-h7 is_resume/resume_src 语义一个字没改(34-02 既定口径)");
  rmSync(hookTmp, { recursive: true, force: true });
  // ⑦ 实例归并与三个数(夹具写进临时文件再读回,不读真实日志)
  const mergeTmp = mkdtempSync(join(tmpdir(), "mm-gsd-inst-42-"));
  const mergeFile = join(mergeTmp, "tools.jsonl");
  const trow = (min, o) => ({ ts: new Date(Date.UTC(2026, 0, 5, 10, min)).toISOString(), cwd: PROJECT_ROOT, ...o });
  const writeRows = (rs) => {
    writeFileSync(mergeFile, rs.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
    return readFileSync(mergeFile, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  };
  const a = computeInstanceIdentity(writeRows([trow(0, { tool: "Task", fp: "fp-a", tk: "42-02" }), trow(10, { tool: "Task", fp: "fp-a", tk: "42-02" })]));
  eqN(a.instances.length === 2 && a.inferred === 2 && a.directions[0].instances === 2, true, "42-02-m1 同 (cwd,fp) 两条无标记行 → 实例数 2、src 推断");
  const b = computeInstanceIdentity(writeRows([trow(0, { tool: "Task", fp: "fp-a", tk: "42-02", instance_id: "i-1" }), trow(10, { tool: "Task", fp: "fp-a", tk: "42-02", instance_id: "i-1" })]));
  eqN(b.instances.length === 1 && b.observed === 1 && b.directions[0].instances === 1, true, "42-02-m2 两条同 instance_id → 归并成 1 个实例、src 观测");
  const c = computeInstanceIdentity(writeRows([trow(0, { tool: "Task", fp: "fp-a", tk: "42-02" }), trow(10, { tool: "Task", fp: "fp-a", tk: "42-02", resume_src: "resume" })]));
  eqN(c.instances.length === 1 && c.observed === 1, true, "42-02-m3 带 resume_src 的行归并进本组未闭合实例 → 实例数 1、src 观测");
  eqN(c.rows.map((r) => r.instance_src).join(",") === "推断,观测", true, "42-02-m3b 同方向两行可分:一行观测、一行推断");
  const dd = computeInstanceIdentity(writeRows([trow(0, { tool: "Task", tk: "42-02" })]));
  eqN(dd.unavailable.rows === 1 && dd.directions.length === 0, true, "42-02-m4 缺 fp 的行 → 不可得 +1 且不进方向级计数");
  const e = computeInstanceIdentity(writeRows([
    trow(0, { tool: "Task", fp: "fp-a", tk: "42-02" }),
    trow(5, { tool: "Read", target_path: "/p/a.md" }),
    trow(10, { tool: "Task", fp: "fp-a", tk: "42-02" }),
    trow(15, { tool: "Read", target_path: "/p/a.md" }),
  ]));
  eqN(e.crossInstance.length === 1 && e.crossInstance[0].instances === 2 && e.withinInstance.length === 0, true, "42-02-m5 同一 target_path 被两个实例各读一次 → 跨实例重复读 1、同实例内重复读 0");
  const e2 = computeInstanceIdentity(writeRows([
    trow(0, { tool: "Task", fp: "fp-a", tk: "42-02" }),
    trow(5, { tool: "Read", target_path: "/p/b.md" }),
    trow(6, { tool: "Read", target_path: "/p/b.md" }),
    trow(7, { tool: "Read", target_path: "/p/b.md" }),
  ]));
  eqN(e2.crossInstance.length === 0 && e2.withinInstance.length === 1 && e2.withinInstance[0].reads === 3, true, "42-02-m5b 反方向:同实例内读满 3 次 → 同实例内重复读 1、跨实例 0(两栏不混)");
  const f = computeInstanceIdentity(writeRows([
    trow(0, { tool: "Task", fp: "fp-a", tk: "42-02", instance_id: "i-1" }),
    trow(10, { tool: "Task", fp: "fp-a", tk: "42-02", instance_id: "i-1" }),
    trow(30, { tool: "Task", fp: "fp-a", tk: "42-02" }),
  ]));
  const ft = f.ticketDurations[0];
  eqN(ft.segments === 2, true, "42-02-m6 同 tk 的三行 → 时长按实例分两段(不是整票一个窗口)");
  eqN(ft.totalMs === 30 * 60000, true, "42-02-m6b 单票时长 = 各实例时长之和(闭段 30m;进行中的那段单列,不混进合计)");
  eqN(f.instances[0].phase === "42", true, "42-02-m7 phase 键取票号 tk 的前两位");
  const g = computeInstanceIdentity(writeRows([trow(0, { tool: "Task", fp: "fp-a" })]));
  eqN(g.instances[0].phase === "" && g.phases.length === 0, true, "42-02-m7b tk 空 → phase 也空(不许拿项目根冒充 phase)");
  const h = computeInstanceIdentity(writeRows([trow(0, { tool: "Task", fp: "fp-a", tk: "42-01" }), trow(1, { tool: "Task", fp: "fp-b", tk: "42-02" })]));
  eqN(h.phases[0].modules === 2 && h.phases[0].teamShape === 3, true, "42-02-m8 团队形状 = 该 phase 模块数 + 1");
  const eff = computeEfficiency(writeRows([trow(0, { tool: "Task", fp: "fp-a", tk: "42-02" })]));
  eqN(eff.reuseRate === null, true, "42-02-m9 复用率取不到仍是 null(不可得),没被本票改成 0%");
  eqN(renderEfficiencyOverview(eff).some((l) => l.includes("不可得")), true, "42-02-m9b 呈现层把复用率标「不可得」");
  const view = renderInstanceOverview(f).join("\n");
  eqN(["① 方向级实例数", "② 跨实例重复读", "③ 单票时长", "复用面（推断）", "近似"].every((k) => view.includes(k)), true, "42-02-m10 三个数 + 复用面(推断) + 「近似」标注都出现在遥测视图里");
  eqN(view.includes("推断不是观测"), true, "42-02-m10b 复用面那行标明是推断不是观测");
  rmSync(mergeTmp, { recursive: true, force: true });

  // ---- 42-03(REQ-88):复用纪律判红 —— 观测档才判红,推断档只报疑似,不可得单独计数 ----
  // 反方向纪律:每个用例都断言**两个方向**(该红的红 / 该不红的不红),不许只断言「不抛异常」。
  // 「造一个违规输入,证明它真的会红」:端到端那条真跑 gsd-state-check.mjs --stats --tools,断言退出码。
  // 夹具走注入的临时文件,**不碰真实 ~/.agents/mm-gsd-tools.jsonl**。
  const J_BUILD = "你是 mm-gsd 的施工方,照 PLAN 施工,只做这一票";
  const J_REVIEW = "你是 mm-gsd 的审核代理,只审不修";
  const jrow = (min, o) => ({ ts: new Date(Date.UTC(2026, 0, 6, 9, min)).toISOString(), cwd: PROJECT_ROOT, tool: "Task", subagent_type: "gsd-worker", ...o });
  const judgeTmp = mkdtempSync(join(tmpdir(), "mm-gsd-reuse-42-"));
  const judgeFile = join(judgeTmp, "tools.jsonl");
  const writeJudge = (rs) => writeFileSync(judgeFile, rs.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
  const judgeExit = (rs) => { writeJudge(rs); return runToolStats({ path: judgeFile, log: () => {} }); };
  const judgeOut = (rs) => { writeJudge(rs); let o = ""; runToolStats({ path: judgeFile, log: (s) => { o += s + "\n"; } }); return o; };
  // ① 观测档违规样例:同 (cwd, phase, tk, fp)、不同 instance_key、role 相同、无白名单声明
  const jvio = [jrow(0, { fp: "fp-v", tk: "42-03", instance_id: "inst-v1", role: J_BUILD }), jrow(10, { fp: "fp-v", tk: "42-03", instance_id: "inst-v2", role: J_BUILD })];
  const jv = judgeReuse(jvio);
  eqN(jv.reds.length, 1, "42-03-j1 观测档违规样例判红(同向多实例、无白名单声明)");
  eqN([jv.reds[0]?.phase, jv.reds[0]?.tk, jv.reds[0]?.fp, jv.reds[0]?.instances].join("|"), "42|42-03|fp-v|2", "42-03-j2 红项指名 phase/票/方向/实例数");
  eqN(["phase 42", "票 42-03", "方向 fp-v", "2 个实例"].every((k) => renderReuseJudge(jv).join("\n").includes(k)), true, "42-03-j2b 红项在输出文本里指名 phase/票/方向/实例数");
  eqN(judgeExit(jvio), 1, "42-03-j3 违规样例退出码 1(退出码跟着红项走)");
  eqN(judgeOut(jvio).includes("本机宿主给实例标识,这条纪律会拦你"), true, "42-03-j4 观测档自报那一行在输出里");
  // ② 白名单①:组内首个是审核/评审、该实例是施工/修复 → 不红,并写明命中哪一种
  const jwl1 = [jrow(0, { fp: "fp-w", tk: "42-03", instance_id: "inst-w1", role: J_REVIEW }), jrow(10, { fp: "fp-w", tk: "42-03", instance_id: "inst-w2", role: J_BUILD })];
  eqN(judgeReuse(jwl1).reds.length, 0, "42-03-j5 白名单①样例不红");
  eqN(judgeExit(jwl1), 0, "42-03-j6 白名单①样例退出码 0");
  eqN(judgeOut(jwl1).includes("白名单①"), true, "42-03-j7 输出写明白名单命中的是哪一种");
  // ③ 白名单③:prompt_scan 里声明「触顶」→ 不红
  const jwl3 = [jrow(0, { fp: "fp-c", tk: "42-03", instance_id: "inst-c1", role: J_BUILD }), jrow(10, { fp: "fp-c", tk: "42-03", instance_id: "inst-c2", role: J_BUILD, prompt_scan: "上下文触顶,本票强制新开" })];
  eqN(judgeReuse(jwl3).reds.length, 0, "42-03-j8 白名单③样例不红");
  eqN(judgeExit(jwl3), 0, "42-03-j9 白名单③样例退出码 0");
  eqN(judgeOut(jwl3).includes("白名单③"), true, "42-03-j10 输出写明白名单③命中");
  // ③′ 白名单②:prompt_scan 里声明「全新模块」→ 不红(三种白名单各有样例,T-42-03-C)
  const jwl2 = [jrow(0, { fp: "fp-n", tk: "42-03", instance_id: "inst-n1", role: J_BUILD }), jrow(10, { fp: "fp-n", tk: "42-03", instance_id: "inst-n2", role: J_BUILD, prompt_scan: "全新模块首次进场,本方向第一次开工" })];
  eqN(judgeReuse(jwl2).reds.length, 0, "42-03-j10b 白名单②样例不红");
  eqN(judgeExit(jwl2), 0, "42-03-j10c 白名单②样例退出码 0");
  eqN(judgeOut(jwl2).includes("白名单②"), true, "42-03-j10d 输出写明白名单②命中");
  // ④ 推断档:两条无宿主 instance_id、无续接标记 → 疑似 + 计数,不判红、退出码 0
  const jinf = [jrow(0, { fp: "fp-i", tk: "42-03", role: J_BUILD }), jrow(10, { fp: "fp-i", tk: "42-03", role: J_BUILD })];
  const ji = judgeReuse(jinf);
  eqN([ji.reds.length, ji.suspected.length].join(","), "0,1", "42-03-j11 推断档只报疑似、不判红(疑似计数 +1)");
  eqN(judgeExit(jinf), 0, "42-03-j12 推断档退出码 0(疑似不影响退出码)");
  eqN(judgeOut(jinf).includes("本机宿主未给实例标识,只报疑似不拦你 —— 这是设计,不是坏了"), true, "42-03-j13 推断档自报那一行在输出里");
  // ⑤ 不可得:一行缺 tk → 不可得计数 +1、不红、退出码 0
  const jun = [jrow(0, { fp: "fp-u", tk: "", instance_id: "inst-u1", role: J_BUILD })];
  const ju = judgeReuse(jun);
  eqN([ju.unavailable.rows, ju.reds.length].join(","), "1,0", "42-03-j14 不可得样例:计数 +1、不红");
  eqN(judgeExit(jun), 0, "42-03-j15 不可得样例退出码 0");
  // ⑥ 团队形状那条红条件(分子分母同层):4 个实例 / 2 张票 → 4 > 2+1=3 → 判红
  const jps = [
    jrow(0, { fp: "fp-p1", tk: "42-03", instance_id: "inst-p1", role: J_BUILD }),
    jrow(10, { fp: "fp-p2", tk: "42-03", instance_id: "inst-p2", role: J_BUILD }),
    jrow(20, { fp: "fp-p3", tk: "42-04", instance_id: "inst-p3", role: J_BUILD }),
    jrow(30, { fp: "fp-p4", tk: "42-04", instance_id: "inst-p4", role: J_BUILD }),
  ];
  const jp = judgeReuse(jps);
  eqN([jp.reds.length, jp.reds[0]?.kind].join(","), "1,phase", "42-03-j16 团队形状那条红条件也实现(phase 内实例总数 > 模块数+1)");
  eqN([jp.reds[0]?.instances, jp.reds[0]?.teamShape].join("/"), "4/3", "42-03-j17 团队形状红项分子分母同层(4 个实例 vs 2 张票+1=3)");
  // ⑦ cwd 进分组键:不同项目的同 (phase,票,方向) 不串号(遥测是用户级全局文件)
  const jxc = [jrow(0, { fp: "fp-x", tk: "42-03", instance_id: "inst-x1", role: J_BUILD, cwd: "D:/mm-gsd-other-proj" }), jrow(10, { fp: "fp-x", tk: "42-03", instance_id: "inst-x2", role: J_BUILD })];
  eqN(judgeReuse(jxc).reds.length, 0, "42-03-j18 分组键带 cwd:不同项目同向不串号(不误红)");
  // ⑧ 端到端:真跑 gsd-state-check.mjs --stats --tools,断言退出码 —— 「造违规输入,证明它真的会红」
  const checkerPath = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "gsd-state-check.mjs");
  const e2eDir = mkdtempSync(join(tmpdir(), "mm-gsd-reuse-e2e-"));
  const e2eTool = join(e2eDir, "tools.jsonl");
  const runStatsCli = (rs) => {
    writeFileSync(e2eTool, rs.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
    const res = spawnSync(process.execPath, [checkerPath, "--stats", "--tools"], {
      cwd: e2eDir, encoding: "utf8",
      env: { ...process.env, GSD_TOOL_TELEMETRY_PATH: e2eTool, GSD_TELEMETRY_PATH: join(e2eDir, "runs.jsonl"), GSD_SANDBOX: "1" },
    });
    return { code: res.status, out: String(res.stdout ?? "") };
  };
  const eVio = runStatsCli(jvio);
  eqN(eVio.code !== 0, true, "42-03-j19 端到端:违规样例跑 --stats --tools 退出码非 0");
  eqN(eVio.out.includes("复用纪律判定"), true, "42-03-j20 端到端:输出里有复用纪律判定块(非零退出码不是崩了)");
  eqN(runStatsCli(jwl1).code, 0, "42-03-j21 端到端:合规样例退出码 0");
  eqN(runStatsCli(jinf).code, 0, "42-03-j22 端到端:疑似样例退出码 0");
  rmSync(e2eDir, { recursive: true, force: true });
  rmSync(judgeTmp, { recursive: true, force: true });
}

/** 核心边界门用例组(28-04,R-28):脏树/净树/无包树/包内豁免真调 checkCoreBoundary;夹具只用假包名 */
export function runCoreBoundaryCases({ eqN }) {
  const tree = (files) => {
    const root = mkdtempSync(join(tmpdir(), "mm-gsd-coreb-"));
    for (const k of Object.keys(files)) {
      const p = join(root, k);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, files[k]);
    }
    return root;
  };
  const packSkill = '---\nname: "mm-gsd-fake"\nentry: scripts/entry.mjs\noptional: true\ndisplay: 假包\n---\n\n包自己的正文(显示名 假包 与目录名 mm-gsd-fake 在这里合法)';
  const coreMd = "skills/mm-gsd-loop/references/doc.md";
  const coreMjs = "skills/mm-gsd-loop/references/code.mjs";
  const packMd = "skills/mm-gsd-fake/SKILL.md";
  const packEntry = "skills/mm-gsd-fake/scripts/entry.mjs";
  const rules = (root) => checkCoreBoundary({ skillsRoot: join(root, "skills"), binPath: join(root, "bin") }).map((p) => p.rule);
  const r1 = rules(tree({ [coreMd]: "核心文档点了显示名:假包\n", [packMd]: packSkill, [packEntry]: "export const x = 1;\n" }));
  eqN(r1.join(","), "1", "core-1 核心 .md 有包显示名 → 规则一");
  const r2 = rules(tree({ [coreMjs]: "核心代码点了包目录名:mm-gsd-fake\n", [packMd]: packSkill, [packEntry]: "export const x = 1;\n" }));
  eqN(r2.join(","), "2", "core-3 核心 .mjs 有包目录名 → 规则二");
  const r4 = rules(tree({ [coreMd]: "核心文档不提包\n", [coreMjs]: "核心代码不提包\n", [packMd]: packSkill, [packEntry]: "export const x = 1;\n" }));
  eqN(r4.length, 0, "core-2 干净的树 → 0 条");
  const r5 = rules(tree({ [coreMd]: "没有可选包的树\n" }));
  eqN(r5.length, 0, "core-5 没有可选包 → 0 条");
  const r6 = rules(tree({ [packMd]: packSkill + "\n包自己的文件里写显示名与目录名 mm-gsd-fake", [packEntry]: "export const x = 1;\n" }));
  eqN(r6.length, 0, "core-6 可选包自己的文件豁免");
  const r7 = rules(tree({ [coreMd]: "核心文档点了命令调用形:mm-gsd fake\n", [packMd]: packSkill, [packEntry]: "export const x = 1;\n" }));
  eqN(r7.join(","), "2", "core-4 核心文件有命令调用形 → 规则二");
}

/** 模板脚本门禁用例组(R-30):三条判据各造一个违规输入 —— 门真的会红才算数(AGENTS.md「造门禁的判据」) */
export function runWebTemplateGateCases({ eqN }) {
  const tree = (files) => {
    const root = mkdtempSync(join(tmpdir(), "mm-gsd-webgate-"));
    for (const k of Object.keys(files)) {
      const p = join(root, k);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, files[k]);
    }
    return root;
  };
  const rel = "skills/mm-gsd-fake/templates/page.html";
  const rulesOf = (root) => checkWebTemplateJs({ skillsRoot: join(root, "skills") }).map((p) => p.rule);
  const css = ".view{display:flex}\n.view[hidden]{display:none !important}\n";
  const cleanJs = 'const a = 1;\nfunction boot() { return a; }\nboot();\n';
  const r0 = rulesOf(tree({ [rel]: "<html><style>" + css + "</style><body><script>" + cleanJs + "</script></body></html>" }));
  eqN(r0.length, 0, "webgate-1 干净模板 → 0 条");
  const r1 = rulesOf(tree({ [rel]: "<html><style>" + css + "</style><body><script>const a = 1;\n}\n</script></body></html>" }));
  eqN(r1.join(","), "1", "webgate-2 内联脚本有游离大括号 → 判据一(语法)");
  const r2 = rulesOf(tree({ [rel]: "<html><style>.view{display:flex}\n</style><body><script>" + cleanJs + "</script></body></html>" }));
  eqN(r2.join(","), "2", "webgate-3 CSS 没有显式隐藏 [hidden] → 判据二");
  const r3 = rulesOf(tree({ [rel]: "<html><style>" + css + "</style><body><script>boot();\nconst a = 1;\nfunction boot() { return a; }\n</script></body></html>" }));
  eqN(r3.join(","), "3", "webgate-4 顶层调用早于顶层声明 → 判据三(TDZ)");
  const r4 = rulesOf(tree({ [rel]: "<html><style>" + css + "</style><body><script>" + cleanJs + "</script></body></html>" }));
  eqN(r4.length, 0, "webgate-5 同一棵干净的树复跑 → 仍 0 条(门不是随机红)");
}

/** update 映射门用例组(R-31):版本决策是纯函数(四个结局),门禁本身拿一个「只覆盖不问 registry」的旧版 stub 当违规输入 */
export function runUpdateGateCases({ eqN }) {
  eqN(pickUpdateAction("0.7.0", "0.7.7"), "upgrade", "update-1 registry 上更新 → 换新再盖");
  eqN(pickUpdateAction("0.7.7", "0.7.7"), "current", "update-2 registry 上同版 → 盖当前这份");
  eqN(pickUpdateAction("0.7.8", "0.7.7"), "older", "update-3 registry 上更旧 → 不降级");
  eqN(pickUpdateAction("0.7.7", null), "offline", "update-4 registry 问不到 → 照旧覆盖并说清");
  eqN(cmpVersion("0.7.10", "0.7.9"), 1, "update-5 版本比较按数字比(0.7.10 比 0.7.9 新)");
  eqN(parseInstallTarget(["install", "--prefix", "/tmp/x", "--no-audit", "mm-gsd-core@0.7.7"]).version, "0.7.7", "update-6 解析 npm install 要取的那一版");
  eqN(pickCoverAction("0.7.9", "0.7.0"), "skip", "update-7 已装的比要盖的新 → 不许盖(全局命令旧、主仓新的现场)");
  eqN(pickCoverAction("0.7.0", "0.7.9"), "cover", "update-8 已装的更旧 → 照盖");
  eqN(pickCoverAction(null, "0.7.9"), "cover", "update-9 没装过 → 照盖");

  // 违规输入:旧版 update 的行为 —— 只覆盖、从不问 registry。门必须判红,不然这道门是装饰。
  const d = mkdtempSync(join(tmpdir(), "mm-gsd-update-gate-"));
  const stub = join(d, "stub.mjs");
  writeFileSync(stub, [
    'import { mkdirSync, writeFileSync } from "node:fs";',
    'import { join, resolve } from "node:path";',
    'const i = process.argv.indexOf("--home");',
    'const target = join(resolve(process.argv[i + 1]), ".agents", "skills");',
    'mkdirSync(target, { recursive: true });',
    'writeFileSync(join(target, ".mm-gsd-install.json"), JSON.stringify({ version: "0.0.1", source: "npm:mm-gsd-core@0.0.1", installedAt: new Date().toISOString(), skills: {} }));',
    'console.log("update —— 机械覆盖更新");',
    'console.log("  3 个技能已覆盖");',
  ].join("\n"));
  const res = checkUpdateScenarios({ installer: stub, version: "0.7.7", workRoot: join(d, "run") });
  eqN(res.problems.length > 0, true, "update-10 旧版 stub(不问 registry)→ 门必须判红");
  rmSync(d, { recursive: true, force: true });
}

/** 决策声明口径用例组(28-08):只认带方括号的大写 ID,散文裸引用不算;三条契约同一把尺 */
export function runDecisionScopeCases({ eqN }) {
  const rev = (t) => {
    const errs = [];
    checkReversibility({ ctxName: "t", ctxText: t, e: (m) => errs.push(m) });
    return errs;
  };
  const prose = "<decisions>\n### [D-01] reversible title\n</decisions>\n- D-04 要加 action 两个字段\n";
  eqN(rev(prose).length, 0, "decscope-1 散文里的裸引用不算决策");
  const missing = "<decisions>\n### [D-02] title\n</decisions>\n";
  eqN(rev(missing).length > 0, true, "decscope-2 真决策缺可逆性标记仍判红");
  const forms = ["### [D-01] title", "- [D-03] title", "**[D-04]** title", "[D-05] title"];
  eqN(forms.filter((f) => rev("<decisions>\n" + f + "\n</decisions>\n").length > 0).length, 4, "decscope-3 四种前缀形态照旧被认");
  const mixed = "<decisions>\n### [D-01] t1\n### [D-02] t2\n### [D-03] t3\n</decisions>\n- D-04 要加 action 两个字段\n";
  const ids = [...mixed.matchAll(/\[(D-\d+)\]/g)].map((m) => m[1]);
  eqN([new Set(ids).size, rev(mixed).length].join(","), "3,3", "decscope-4 三条契约同一口径(3 条决策各报一条缺标记,散文行不加第 4 条)");
}

/** 深挖需求门用例组(28-07,R-29;39-01,REQ-82):五行(四问+来源)核对真调 checkRequirementMining,豁免两套口径各一条 */
export function runRequirementMiningCases({ eqN }) {
  const ctx = (rows) => ["<mining>", "### REQ-51 夹具"].concat(rows).concat(["</mining>"]).join("\n");
  const q4 = ["- **真实需求**: 有人在动作", "- **谁消费**: 人看", "- **什么时候会废**: 没人用", "- **做完长什么样**: 看得到"];
  const full = q4.concat(["- **来源**: 用户原话「有人在动作」"]);
  const p1 = checkRequirementMining({ ctxText: ctx(full), reqs: [{ id: "REQ-51" }] });
  eqN(p1.length, 0, "mining-1 五行(四问+来源)齐全 → 0 条问题");
  const p2 = checkRequirementMining({ ctxText: ctx(["- **真实需求**: 有人在动作", "- **什么时候会废**: 没人用", "- **做完长什么样**: 看得到", "- **来源**: 用户原话「测试」"]), reqs: [{ id: "REQ-51" }] });
  eqN(p2.length >= 1 && p2[0].message.includes("谁消费"), true, "mining-2 缺谁消费 → 判红且点名");
  const p3 = checkRequirementMining({ ctxText: ctx(["- **真实需求**: 有人在动作"]), reqs: [{ id: "REQ-51" }, { id: "REQ-52" }] });
  eqN(p3.some((p) => p.message.includes("REQ-52") && p.message.includes("没有深挖块")), true, "mining-3 缺整块 → 判红点名 REQ-52");
  const p4 = checkRequirementMining({ ctxText: ctx(["- **真实需求**: ", "- **谁消费**: 人看", "- **什么时候会废**: 没人用", "- **做完长什么样**: 看得到", "- **来源**: 用户原话「测试」"]), reqs: [{ id: "REQ-51" }] });
  eqN(p4.some((p) => p.message.includes("真实需求")), true, "mining-4 答案为空 → 判红");
  const p5 = checkRequirementMining({ ctxText: "没有 <mining> 节的旧 CONTEXT", reqs: [{ id: "REQ-51" }] });
  eqN(p5.length, 0, "mining-5 无 <mining> 节 → 豁免");
  // ---- 39-01(REQ-82/D-01)五行来源字段孪生:缺来源红/非法前缀红/三前缀各认一条/既有项目豁免保留 ----
  const p8 = checkRequirementMining({ ctxText: ctx(q4), reqs: [{ id: "REQ-51" }] });
  eqN(p8.some((p) => p.message.includes("来源") && p.fix.includes("用户原话") && p.fix.includes("文档:") && p.fix.includes("既有决策:")), true, "mining-8 缺来源行 → 判红并给三选一指引");
  const p9 = checkRequirementMining({ ctxText: ctx(q4.concat(["- **来源**: agent 自己猜的"])), reqs: [{ id: "REQ-51" }] });
  eqN(p9.some((p) => p.message.includes("来源") && p.fix.includes("用户原话") && p.fix.includes("文档:") && p.fix.includes("既有决策:")), true, "mining-9 来源前缀不合法 → 判红并给三选一指引");
  eqN(checkRequirementMining({ ctxText: ctx(q4.concat(["- **来源**: 用户原话「小步快跑」"])), reqs: [{ id: "REQ-51" }] }).length, 0, "mining-10a 来源前缀 用户原话 → 通过");
  eqN(checkRequirementMining({ ctxText: ctx(q4.concat(["- **来源**: 文档:specs/prd.md"])), reqs: [{ id: "REQ-51" }] }).length, 0, "mining-10b 来源前缀 文档: → 通过");
  eqN(checkRequirementMining({ ctxText: ctx(q4.concat(["- **来源**: 既有决策:D-01"])), reqs: [{ id: "REQ-51" }] }).length, 0, "mining-10c 来源前缀 既有决策: → 通过");
  eqN(checkRequirementMining({ ctxText: "<decisions>\n### [D-01] reversible — 既有项目\n</decisions>", reqs: [{ id: "REQ-51" }, { id: "REQ-52" }] }).length, 0, "mining-11 既有项目豁免保留:无 <mining> 节的多 REQ CONTEXT 仍 0 条问题");
  const root = mkdtempSync(join(tmpdir(), "mm-gsd-mining-"));
  mkdirSync(join(root, ".planning"), { recursive: true });
  writeFileSync(join(root, ".planning", "REQUIREMENTS.md"), "- REQ-51: 活需求\n- REQ-52: baseline 已交付(baseline 0.7.0)\n");
  writeFileSync(join(root, ".planning", "28-01-PLAN.md"), "### T1\n- **covers**: REQ-51");
  writeFileSync(join(root, ".planning", "28-02-PLAN.md"), "### T1\n- **covers**: REQ-52");
  writeFileSync(join(root, ".planning", "req-ledger.md"), "| REQ | 处置 | 指向 | 说明 |\n|---|---|---|---|\n");
  eqN(phaseReqs(root, "28").join(","), "REQ-51", "mining-6 phaseReqs 剔 baseline 行的 REQ");
  writeFileSync(join(root, ".planning", "req-ledger.md"), "| REQ | 处置 | 指向 | 说明 |\n|---|---|---|---|\n| REQ-51 | delivered | 0.7.5 | 已交付 |\n");
  eqN(phaseReqs(root, "28").join(","), "", "mining-7 phaseReqs 剔 req-ledger 已处置的 REQ");
  // ---- 39-R1 对抗审查孪生断言(I-024: B-04 / B-05 / W-01..W-04 / W-06) ----
  // B-04 + W-06: covers 变体写法与主检查器 FIELD_RE 同口径 + REQ 号剥句末点号 + Baseline /i
  const root2 = mkdtempSync(join(tmpdir(), "mm-gsd-mining-39r1-"));
  mkdirSync(join(root2, ".planning"), { recursive: true });
  writeFileSync(join(root2, ".planning", "REQUIREMENTS.md"), [
    "- REQ-61: 活需求1",
    "- REQ-62: 活需求2",
    "- REQ-63: 活需求3",
    "- REQ-64: 活需求4",
    "- REQ-65.1: 活需求5",
    "- REQ-66: 大写首字母(Baseline 0.7.0)",
    "- REQ-67: 全角全大写（BASELINE 0.7.0）",
  ].join("\n") + "\n");
  writeFileSync(join(root2, ".planning", "39-01-PLAN.md"), "### T1\n* **covers**: REQ-61\n");
  writeFileSync(join(root2, ".planning", "39-02-PLAN.md"), "### T1\n  - covers: REQ-62\n");
  writeFileSync(join(root2, ".planning", "39-03-PLAN.md"), "### T1\n* **covers** : REQ-63, REQ-64., REQ-65.1., REQ-66, REQ-67\n");
  writeFileSync(join(root2, ".planning", "req-ledger.md"), "| REQ | 处置 | 指向 | 说明 |\n|---|---|---|---|\n");
  const pr39 = phaseReqs(root2, "39");
  eqN(pr39.includes("REQ-61"), true, "39R1-b04-1 phaseReqs 认星号列表 * **covers**:");
  eqN(pr39.includes("REQ-62"), true, "39R1-b04-2 phaseReqs 认缩进无加粗 covers:");
  eqN(pr39.includes("REQ-63"), true, "39R1-b04-3 phaseReqs 认冒号前空格 * **covers** :");
  eqN(pr39.includes("REQ-64") && !pr39.includes("REQ-64.") && pr39.includes("REQ-65.1"), true, "39R1-w06-1 phaseReqs 剥离句末点号并保留内部点号");
  eqN(!pr39.includes("REQ-66") && !pr39.includes("REQ-67"), true, "39R1-w06-2 phaseReqs Baseline 剔除大小写不敏感(/i)");
  rmSync(root2, { recursive: true, force: true });
  // B-05(判红方向): 未闭合 / 逆序 / 孤立闭合 / HTML 注释包裹整节 / 块内多行注释包裹来源行
  const b05Unclosed = checkRequirementMining({ ctxText: ["<mining>", "### REQ-51 夹具", ...full].join("\n"), reqs: [{ id: "REQ-51" }] });
  eqN(b05Unclosed.some((p) => p.message.includes("格式错") && p.message.includes("未闭合")), true, "39R1-b05-1 <mining> 未闭合 → 判格式错而非豁免");
  const b05Rev = checkRequirementMining({ ctxText: ["</mining>", "### REQ-51 夹具", ...full, "<mining>"].join("\n"), reqs: [{ id: "REQ-51" }] });
  eqN(b05Rev.some((p) => p.message.includes("格式错") && p.message.includes("逆序")), true, "39R1-b05-2 </mining> 先于 <mining>(逆序) → 判格式错而非豁免");
  const b05Orphan = checkRequirementMining({ ctxText: "</mining>\n", reqs: [{ id: "REQ-51" }] });
  eqN(b05Orphan.some((p) => p.message.includes("格式错") && p.message.includes("孤立")), true, "39R1-b05-3 孤立 </mining> → 判格式错而非豁免");
  const b05Wrap = checkRequirementMining({ ctxText: `<!--\n${ctx(full)}\n-->`, reqs: [{ id: "REQ-51" }] });
  eqN(b05Wrap.some((p) => p.message.includes("格式错") && p.message.includes("注释")), true, "39R1-b05-4 HTML 注释包裹整节 <mining> → 判格式错而非豁免");
  const b05InlineComment = checkRequirementMining({ ctxText: ctx(q4.concat(["<!--", "- **来源**: 用户原话「藏在注释里」", "-->"])), reqs: [{ id: "REQ-51" }] });
  eqN(b05InlineComment.some((p) => p.message.includes("来源")), true, "39R1-b05-5 块内多行 HTML 注释包裹来源行 → 剥注释后判缺来源");
  // W-02(判红方向): 空壳来源(文档:/既有决策:)与占位答案(TBD/待补/-/N/A)
  const w02DocEmpty = checkRequirementMining({ ctxText: ctx(q4.concat(["- **来源**: 文档:"])), reqs: [{ id: "REQ-51" }] });
  eqN(w02DocEmpty.some((p) => p.message.includes("空壳") && p.fix.includes("文档:")), true, "39R1-w02-1 空壳来源 文档: → 判红并给补法");
  const w02DecEmpty = checkRequirementMining({ ctxText: ctx(q4.concat(["- **来源**: 既有决策:   "])), reqs: [{ id: "REQ-51" }] });
  eqN(w02DecEmpty.some((p) => p.message.includes("空壳") && p.fix.includes("既有决策:")), true, "39R1-w02-2 空壳来源 既有决策: → 判红并给补法");
  const w02Ph = checkRequirementMining({
    ctxText: ctx(["- **真实需求**: TBD", "- **谁消费**: 待补", "- **什么时候会废**: -", "- **做完长什么样**: N/A", "- **来源**: 用户原话「测试」"]),
    reqs: [{ id: "REQ-51" }],
  });
  eqN(["真实需求", "谁消费", "什么时候会废", "做完长什么样"].every((q) => w02Ph.some((p) => p.message.includes(q) && p.message.includes("占位"))), true, "39R1-w02-3 四问占位答案(TBD/待补/-/N/A)全部判红");
  const w02SrcPh1 = checkRequirementMining({ ctxText: ctx(q4.concat(["- **来源**: 文档: TBD"])), reqs: [{ id: "REQ-51" }] });
  const w02SrcPh2 = checkRequirementMining({ ctxText: ctx(q4.concat(["- **来源**: 既有决策: N/A"])), reqs: [{ id: "REQ-51" }] });
  eqN(w02SrcPh1.some((p) => p.message.includes("占位")) && w02SrcPh2.some((p) => p.message.includes("占位")), true, "39R1-w02-4 来源前缀后跟占位词(文档: TBD / 既有决策: N/A)判红");
  // W-03(判红/去重方向): 同名 REQ 重复块判红;同块重复字段行一空一非空取非空,双非空判红
  const w03DupBlock = checkRequirementMining({
    ctxText: ["<mining>", "### REQ-51 块一", ...full, "### REQ-51 块二", ...full, "</mining>"].join("\n"),
    reqs: [{ id: "REQ-51" }],
  });
  eqN(w03DupBlock.some((p) => p.message.includes("重复块,以后一个为准前先清理")), true, "39R1-w03-1 同名 REQ 重复块判红并指明清理");
  const w03OneEmpty = checkRequirementMining({
    ctxText: ctx(["- **真实需求**: ", "- **真实需求**: 真实答案", "- **谁消费**: 人看", "- **什么时候会废**: 没人用", "- **做完长什么样**: 看得到", "- **来源**: ", "- **来源**: 用户原话「测试」"]),
    reqs: [{ id: "REQ-51" }],
  });
  eqN(w03OneEmpty.length, 0, "39R1-w03-2 同块重复字段行一空一非空 → 取非空者放行");
  const w03TwoNonEmpty = checkRequirementMining({
    ctxText: ctx(["- **真实需求**: 答案甲", "- **真实需求**: 答案乙", "- **谁消费**: 人看", "- **什么时候会废**: 没人用", "- **做完长什么样**: 看得到", "- **来源**: 用户原话「甲」", "- **来源**: 用户原话「乙」"]),
    reqs: [{ id: "REQ-51" }],
  });
  eqN(w03TwoNonEmpty.some((p) => p.message.includes("真实需求") && p.message.includes("重复")) && w03TwoNonEmpty.some((p) => p.message.includes("来源") && p.message.includes("重复")), true, "39R1-w03-3 同块重复字段行双非空(四问+来源)判红");
  // W-04(放行方向): 七种合法中文 Markdown 写法不误红
  eqN(checkRequirementMining({
    ctxText: ctx(["- **真实需求**：全角冒号需求", "- **谁消费**：日常用户", "- **什么时候会废**：推模式替代时", "- **做完长什么样**：打开页面即见", "- **来源**：文档：specs/prd.md"]),
    reqs: [{ id: "REQ-51" }],
  }).length, 0, "39R1-w04-1 全角冒号(四问行+来源行+文档：前缀)放行");
  eqN(checkRequirementMining({
    ctxText: ctx(["- **真实需求:** 冒号在加粗内", "- **谁消费:** 人看", "- **什么时候会废:** 没人用", "- **做完长什么样:** 看得到", "- **来源:** 既有决策:D-01"]),
    reqs: [{ id: "REQ-51" }],
  }).length, 0, "39R1-w04-2 冒号在加粗内(**真实需求:** / **来源:**)放行");
  eqN(checkRequirementMining({
    ctxText: ctx(["- **真实需求** : 冒号前有空格", "- **谁消费** : 人看", "- **什么时候会废** : 没人用", "- **做完长什么样** : 看得到", "- **来源** : 文档:specs/prd.md"]),
    reqs: [{ id: "REQ-51" }],
  }).length, 0, "39R1-w04-3 冒号前空格(**来源** :)放行");
  eqN(checkRequirementMining({
    ctxText: ctx(["* **真实需求**: 星号列表", "* **谁消费**: 人看", "* **什么时候会废**: 没人用", "* **做完长什么样**: 看得到", "* **来源**: 用户原话「星号」"]),
    reqs: [{ id: "REQ-51" }],
  }).length, 0, "39R1-w04-4 星号列表符(* **标签**:)放行");
  eqN(checkRequirementMining({
    ctxText: ctx(["- **真实需求**:", "  下一行缩进续写答案", "- **谁消费**:", "下一行懒续写答案", "- **什么时候会废**: 没人用", "- **做完长什么样**: 看得到", "- **来源**: 用户原话「续行」"]),
    reqs: [{ id: "REQ-51" }],
  }).length, 0, "39R1-w04-5 四问答案跨行续写(缩进+懒续行并入)放行");
  eqN(checkRequirementMining({
    ctxText: ctx(["- **真实需求**: 同行概要:", "  - 子项一", "  - 子项二", "- **谁消费**:", "  - 维护者", "  - 使用方", "- **什么时候会废**: 没人用", "- **做完长什么样**: 看得到", "- **来源**: 用户原话「嵌套列表」"]),
    reqs: [{ id: "REQ-51" }],
  }).length, 0, "39R1-w04-6 同行概要+嵌套列表与空同行+嵌套列表放行");
  eqN(checkRequirementMining({
    ctxText: ["<mining>", "### REQ-51 第一节", ...full, "</mining>", "", "中间散文说明", "", "<mining>", "### REQ-52 第二节", ...full, "</mining>"].join("\n"),
    reqs: [{ id: "REQ-51" }, { id: "REQ-52" }],
  }).length, 0, "39R1-w04-7 多个 <mining> 节合并读取放行");
  eqN(checkRequirementMining({
    ctxText: ["<domain>", "前文散文提及 `<mining>` 与 `</mining>`，也提到没有 <mining> 节的老项目豁免。", "</domain>", "", ...ctx(full).split("\n")].join("\n"),
    reqs: [{ id: "REQ-51" }],
  }).length, 0, "39R1-w04-8 前文散文提及标签不误抓(按真标签对切)");
  // W-01: 官方 context.md 模板原文过自家门(含反证:查不存在 REQ-999 必红,证非静默豁免)
  const ctxTemplatePath = fileURLToPath(new URL("../../mm-gsd-plan/templates/context.md", import.meta.url));
  const ctxTemplateText = readFileSync(ctxTemplatePath, "utf8");
  eqN(checkRequirementMining({ ctxText: ctxTemplateText, reqs: [{ id: "REQ-51" }] }).length, 0, "39R1-w01-1 官方 templates/context.md 原文过 checkRequirementMining 零问题");
  eqN(checkRequirementMining({ ctxText: ctxTemplateText, reqs: [{ id: "REQ-999" }] }).some((p) => p.message.includes("REQ-999")), true, "39R1-w01-2 官方模板反证:查 REQ-999 判红(证真走解析而非静默豁免)");
  rmSync(root, { recursive: true, force: true });
}

/**
 * 工件三态 + 记账台账用例组(原在 gate-selftest.mjs,现搬到这里给新用例腾位置)。
 * 互斥是硬要求:两种毛病同时存在时若能返回两种态,调用方就得自己决定先修哪个,判定就退化成建议。
 */
export function runArtifactCases({ eqN, eqArr }) {
  const HEALTHY = { hasSummary: true, summaryStatus: "complete", commits: 2 };
  eqN(classifyArtifact(HEALTHY).state, "accounted", "三样齐全 → accounted(不需要任何处置)");
  eqN(classifyArtifact({ ...HEALTHY, hasSummary: false }).state, "incomplete", "缺 SUMMARY → incomplete");
  eqN(classifyArtifact({ ...HEALTHY, summaryStatus: "" }).state, "incomplete", "SUMMARY 缺 status → incomplete");
  eqN(classifyArtifact({ ...HEALTHY, stale: true }).state, "overdue", "CONTEXT 决策已改 → overdue");
  eqN(classifyArtifact({ ...HEALTHY, commits: 0 }).state, "unaccounted", "零 commit → unaccounted");
  eqN(classifyArtifact({ ...HEALTHY, fourPieceOk: false }).state, "unaccounted", "四件套不齐全 → unaccounted");
  eqArr(classifyArtifact({ ...HEALTHY, commits: 0, fourPieceOk: false }).reasons, ["commits", "done"], "两种毛病同时在 → 理由是两个,态仍是一个");
  // 退役回归(2026-10-22):「零 D-NN 引用」不再是毛病 —— 核销归 phase 级 union 门(D-03)。谁把 per-plan 判定塞回分类器,这里立刻红。
  eqN(classifyArtifact({ ...HEALTHY, planDecisionRefs: [], ctxDecisionIds: ["D-01"] }).state, "accounted", "零 D-NN 引用不再产生理由(核销归 phase 级 union)");
  // 记账台账解析:表头 / 分隔行 / 不认的缺口 / 不像 sha 的值,一律不作数
  const accRows = parseAccounting([
    "| 件 | 缺口 | 记账 commit | 说明 |", "|---|---|---|---|",
    "| 02-01-SUMMARY.md | commits | c5c64f9 | 真记账 |",
    "| 02-02-SUMMARY.md | 瞎写 | c5c64f9 | 缺口不认 |",
    "| 02-03-SUMMARY.md | commits | zzzz | 不是 sha |",
  ].join("\n"));
  eqArr(accRows, [{ file: "02-01-SUMMARY.md", gap: "commits", commit: "c5c64f9" }], "记账台账只认合法行");
  // 记账指向不存在的 commit → 不算记账。git 缺席时同样为 false(fail-closed)
  eqN(commitExists(process.cwd(), "0000000000000000000000000000000000000000"), false, "不存在的 commit 不算记账");
}

/**
 * 决策核销用例组(D-01 反向核销 + D-03 phase 级 union + 批注免单)。
 * fixture 用本仓真实工件格式:phase 与 plan 分两个字段,plan 存票号后缀。
 */
export function runCoverageCases({ eqN, eqArr }) {
  const CTX = "<decisions>\n### [D-01] reversible — 用 JWT\n### [D-02] reversible — 用 Postgres\n</decisions>";
  // covers 只认 covers 字段:正文里提到 D-NN 不算认领(G-08 前半段)
  const plan = (covers, body = "") =>
    `---\nphase: "06"\nplan: "01"\n---\n\n### T1 干活\n- **covers**: ${covers}\n${body}`;
  eqArr(coveredDecisions(plan("D-01")), ["D-01"], "covers 字段里的决策算认领");
  eqArr(coveredDecisions(plan("D-01", "正文里提到 D-02 但那不是认领")), ["D-01"], "正文提到 D-NN 不算认领");
  eqArr(coveredDecisions("没有 covers 字段"), [], "没有 covers 字段 → 认领零条");
  // 反向核销:票认领的决策不在 CONTEXT 里 → 过时信号
  eqArr(staleDecisions(CTX, ["D-01"]), [], "认领的决策还在 CONTEXT 里 → 不过时");
  eqArr(staleDecisions(CTX, ["D-01", "D-09"]), ["D-09"], "认领了 CONTEXT 里没有的决策 → 过时");
  // phase 级 union:并集齐了才绿,少一条指名
  const covErrs = (ids) => { const errs = []; checkPhaseCoverage({ name: "t", ctxText: CTX, coveredIds: ids, e: (m) => errs.push(m) }); return errs; };
  eqN(covErrs(["D-01", "D-02"]).length, 0, "union 覆盖全部决策 → 不判红");
  eqN(covErrs(["D-01"]).length, 1, "union 少一条 → 判红");
  eqN(covErrs(["D-01"]).join().includes("D-02"), true, "少的那条要指名");
  // 批注:stale_note 是免单凭据,但接替票必须真实存在
  eqN(staleNote('---\nstale_note: "D-09 已于 2026-10-22 推翻,本票由 06-02 接替"\n---\n'), "D-09 已于 2026-10-22 推翻,本票由 06-02 接替", "批注要读得出来");
  eqN(staleNote('---\nphase: "06"\n---\n'), null, "没有批注 → null");

  // 端到端:一张活票引用了被推翻的决策 → 报红;加了有效批注 → 免单;接替票不存在 → 照红
  const dir = mkdtempSync(join(tmpdir(), "mm-gsd-stale-"));
  const planning = join(dir, ".planning");
  mkdirSync(planning, { recursive: true });
  writeFileSync(join(planning, "06-CONTEXT.md"), CTX);
  const mkPlan = (name, covers, note = "") =>
    writeFileSync(join(planning, name), `---\nphase: "06"\nplan: "${name.slice(3, 5)}"\n${note}---\n\n### T1 干活\n- **covers**: ${covers}\n`);
  const run = (name) => {
    const errs = [], warns = [];
    runDecisionContracts({
      name, planPath: join(planning, name), ctxs: [{ file: "06-CONTEXT.md", path: join(planning, "06-CONTEXT.md") }],
      root: dir, readFile: (p) => readFileSync(p, "utf8"),
      check: { checkReversibility: () => {}, checkPhaseCoverage: () => {}, checkDrift: () => {} },
      e: (m) => errs.push(m), w: (m) => warns.push(m),
    });
    return { errs, warns };
  };
  mkPlan("06-01-PLAN.md", "D-01, D-09");
  eqN(run("06-01-PLAN.md").errs.length, 1, "活票认领了被推翻的决策 → 报红");
  mkPlan("06-02-PLAN.md", "D-01, D-09", 'stale_note: "D-09 已于 2026-10-22 推翻,本票由 06-01 接替"\n');
  eqN(run("06-02-PLAN.md").errs.length, 0, "批注有效且接替票真实存在 → 免单");
  mkPlan("06-03-PLAN.md", "D-01, D-09", 'stale_note: "D-09 已于 2026-10-22 推翻,本票由 06-99 接替"\n');
  eqN(run("06-03-PLAN.md").errs.length, 1, "批注点名的接替票不存在 → 照红(免单不成立)");
  // phase 级 union 的输入:并集来自本 phase 全部票的 covers
  eqArr(phaseCovered(dir, "06").sort(), ["D-01", "D-09"], "phase union 取本 phase 各票 covers 的并集");
  eqN(planExists(dir, "06-01"), true, "接替票存在性:真实存在的 PLAN 算存在");
  eqN(planExists(dir, "06-99"), false, "不存在的票不算存在");
  // ---- R 票票号孪生(36-R2,I-023):判活票名解析认点修 <NN>-Rk 整票号 —— 修前解析 null,已收口 R 票豁免永不生效(活票误红) ----
  mkPlan("06-R1-PLAN.md", "D-01, D-09");
  writeFileSync(join(planning, "06-R1-SUMMARY.md"), '---\nphase: "06"\nplan: "R1"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n');
  eqN(run("06-R1-PLAN.md").errs.length, 0, "R 票名解析认点修格式:已收口 R 票走判活豁免(修前解析 null 判活误红)");
  rmSync(dir, { recursive: true, force: true });
}

/** 路由门禁用例组(D-05):小节在不在、小节点名的技能存不存在 */
export function runRouteCases({ eqN }) {
  const dir = mkdtempSync(join(tmpdir(), "mm-gsd-routes-"));
  const sk = join(dir, "skills");
  const mk = (n, b) => { mkdirSync(join(sk, n), { recursive: true }); writeFileSync(join(sk, n, "SKILL.md"), b); };
  for (const [n, b] of [["mm-gsd-a", "# A\n\n## 完成后\n\n- 下一步:调用 `mm-gsd-b`\n"], ["mm-gsd-b", "# B\n\n## 完成后\n\n- 下一步:调用 `mm-gsd-a`\n"],
    ["mm-gsd-c", "# C\n\n## 干活\n\n- 没什么可说的\n"], ["mm-gsd-d", "# D\n\n## 完成后\n\n- 下一步:调用 `mm-gsd-zzz`\n"]]) mk(n, b);
  const ps = checkRoutes(sk);
  eqN(ps.length, 2, "缺「完成后」小节与点名不存在的技能,各报一条");
  eqN(ps.some((p) => p.skill === "mm-gsd-c"), true, "缺小节要指名是哪个技能");
  eqN(ps.some((p) => p.problem.includes("mm-gsd-zzz")), true, "点名不存在的技能要打出那个名字");
  eqN(ps.every((p) => p.fix && p.fix.length > 8), true, "每条问题都要带改法(三种问题要改的东西不一样)");
  eqN(ps.some((p) => p.skill === "mm-gsd-a"), false, "齐全的技能不该被报");
  eqN(routeSection("## 完成后\n- x\n\n## 别的\n- mm-gsd-zzz\n").includes("mm-gsd-zzz"), false, "「完成后」只到下一个标题为止");
  rmSync(dir, { recursive: true, force: true });
}

/**
 * phase 过程健康三数(D-04):票数 / 受阻票数 / 缺口数,数的是工件不是遥测。
 */
export function runPhaseHealthCases({ eqN }) {
  const dir = mkdtempSync(join(tmpdir(), "mm-gsd-health-"));
  const pl = join(dir, ".planning");
  mkdirSync(pl, { recursive: true });
  writeFileSync(join(pl, "06-01-PLAN.md"), "x");
  writeFileSync(join(pl, "06-02-PLAN.md"), "x");
  writeFileSync(join(pl, "06-01-SUMMARY.md"), '---\nphase: "06"\nplan: "01"\nstatus: complete\ncommits: 2\n---\n');
  writeFileSync(join(pl, "06-02-SUMMARY.md"), '---\nphase: "06"\nplan: "02"\nstatus: halted\ncommits: 0\n---\n');
  writeFileSync(join(pl, "06-VERIFICATION.md"), "缺口 G-06-1 与 G-06-2,还有重复提到的 G-06-1\n");
  writeFileSync(join(pl, "05-01-PLAN.md"), "别的 phase 不算数");
  const h = phaseHealth(dir, "06");
  eqN(h.tickets, 2, "票数 = 本 phase 的 PLAN 件数");
  eqN(h.blocked, 1, "受阻票数 = status=halted 的 SUMMARY 件数");
  eqN(h.gaps, 2, "缺口数 = VERIFICATION 里的 G-NN-N 个数(重复的只算一次)");
  eqN(phaseHealth(dir, "05").tickets, 1, "别的 phase 的票不算进本 phase");
  rmSync(dir, { recursive: true, force: true });
}

/**
 * 记账纪律进分发包(D-02):「声称完成却零 commit」判红,豁免台账能免单。
 *
 * fixture 是个真的 git 仓库 —— 豁免条件是「记账 commit 真实存在」,
 * 不真的建一个仓库,这条豁免路径就测不到(测的是「不存在的 sha → 照红」那一半)。
 */
export function runLedgerGateCases({ eqN }) {
  const dir = mkdtempSync(join(tmpdir(), "mm-gsd-ledger-"));
  execFileSync("git", ["init", "-q"], { cwd: dir, stdio: "pipe" });
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "记账用"], { cwd: dir, stdio: "pipe" });
  const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
  const pl = join(dir, ".planning");
  mkdirSync(pl, { recursive: true });
  writeFileSync(join(pl, "06-CONTEXT.md"), "<decisions>\n### [D-01] reversible — 甲\n</decisions>");
  writeFileSync(join(pl, "06-01-PLAN.md"), '---\nphase: "06"\nplan: "01"\n---\n\n### T1 干活\n- **covers**: 无\n');
  writeFileSync(join(pl, "06-01-SUMMARY.md"), '---\nphase: "06"\nplan: "01"\nstatus: complete\ncommits: 0\n---\n');
  const problems = () => {
    const out = [];
    checkArtifactLedger({ root: dir, report: { pass: () => {}, fail: (m) => out.push(m), info: () => {} } });
    return out;
  };
  eqN(problems().length, 1, "零 commit 的 complete SUMMARY 判红");
  // 预审工件契约(phase 09 D-08):开工了却没预审结论 → 判红(不许静默跳过);还没开工 → 不判红
  const pre = (plans, summaries) => checkPlanCheckArtifacts({ dir: pl, plans, summaries, frontmatter: () => ({ status: "passed" }) });
  eqN(pre(["06-01-PLAN.md"], ["06-01-SUMMARY.md"]).length, 1, "开工却没有 PLAN-CHECK → 判红"); eqN(pre(["06-01-PLAN.md"], []).length, 0, "还没开工 → 不判红");
  writeFileSync(join(pl, "06-01-PLAN-CHECK.md"), '---\nstatus: passed\n---\n'); eqN(pre(["06-01-PLAN.md"], ["06-01-SUMMARY.md"]).length, 0, "预审工件在且 passed → 转绿");
  // 退役回归(2026-10-22):纯实现票(covers: 无)不再是「没记账」—— D-03 之后核销由 phase 级 union 门判,记账门若还按 per-plan 判这里会是 2 条。
  writeFileSync(join(pl, "06-02-PLAN.md"), '---\nphase: "06"\nplan: "02"\n---\n\n### T1 干活\n- **covers**: 无\n');
  writeFileSync(join(pl, "06-02-SUMMARY.md"), '---\nphase: "06"\nplan: "02"\nstatus: complete\ncommits: 2\n---\n');
  eqN(problems().length, 1, "纯实现票(零 D-NN 引用)不进问题清单 —— 核销归 phase 级 union");
  // 豁免台账:记一行指向真实存在的 commit → 免单
  writeFileSync(join(pl, "artifact-ledger.md"), `| 件 | 缺口 | 记账 commit | 说明 |\n|---|---|---|---|\n| 06-01-SUMMARY.md | commits | ${sha} | 这批改动在别处 |\n`);
  eqN(problems().length, 0, "台账记了一行且 sha 真实存在 → 免单");
  // sha 不存在 → 记账不算数
  writeFileSync(join(pl, "artifact-ledger.md"), `| 件 | 缺口 | 记账 commit | 说明 |\n|---|---|---|---|\n| 06-01-SUMMARY.md | commits | 0000000 | 假的 sha |\n`);
  eqN(problems().length, 1, "台账行的 sha 不存在 → 照红(一句「已知悉」不算记账)");
  // halted 的工件本来就没有 commit —— 不能冤枉它
  writeFileSync(join(pl, "06-01-SUMMARY.md"), '---\nphase: "06"\nplan: "01"\nstatus: halted\ncommits: 0\n---\n');
  eqN(problems().length, 0, "halted 的工件零 commit 不算毛病(它没声称完成)");
  rmSync(dir, { recursive: true, force: true });
}

// ---- 显式开工判定(--plan-check 的判定核心):fail-closed,看不清的状态一律不能开工 ----
export function runPlanReadyCases(st) {
  const { eqN } = st;
  const dir = mkdtempSync(join(tmpdir(), "mm-gsd-planready-"));
  const plan = join(dir, "07-01-PLAN.md");
  const check = join(dir, "07-01-PLAN-CHECK.md");
  writeFileSync(plan, "---\nphase: \"07\"\n---\n");
  const ready = () => checkPlanReady({ planPath: plan });
  const put = (body) => writeFileSync(check, body);
  try {
    eqN(ready().state, "missing", "没有预审工件 → missing(不是默认可行)");
    eqN(ready().problems.length, 1, "没有预审工件 → 报一条");
    put('---\nstatus: 看情况\n---\n');
    eqN(ready().state, "invalid", "status 非法 → invalid(fail-closed)");
    put('---\nstatus: blocked\nblockers: 1\nwarnings: 0\nplan: "07-01"\n---\n');
    eqN(ready().state, "blocked", "status=blocked → 不能开工(blocked 仍照红)");
    eqN(ready().problems.length, 1, "blocked → 报一条");
    put('---\nstatus: passed\nblockers: 1\nwarnings: 0\nplan: "07-01"\n---\n');
    eqN(ready().state, "blocked", "status=passed 却 blockers≠0 → 照红(BLOCKER 仍挡)");
    put('---\nstatus: passed\nblockers: 0\nwarnings: 2\nplan: "07-01"\n---\n');
    eqN(ready().state, "passed", "passed 带 warnings → 转绿(WARNING 归 Deferred)");
    eqN(ready().problems.length, 0, "passed 带 warnings → 零问题项");
    put('---\nstatus: passed\nblockers: 0\nwarnings: 0\nplan: "07-02"\n---\n');
    eqN(ready().problems.length, 1, "预审结论指向别的票 → 照红(别复用别人的结论)");
    put('---\nstatus: passed\nblockers: 0\nwarnings: 0\nplan: "07-01"\n---\n');
    eqN(ready().state, "passed", "工件在、结论 passed、票号对得上 → 可以开工");
    eqN(ready().problems.length, 0, "可以开工 → 没有问题项");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
// ---- 端到端:用户敲的那条命令,真跑一遍,断言退出码与结论(phase 10 预审 B2/B3/W1) ----
// 只测单元级函数是不够的:bin → checker → 判定 → 渲染 → 退出码,任何一环断掉,单元用例照样全绿。
export function runPlanCheckE2ECases(st) {
  const { eqN } = st;
  const dir = mkdtempSync(join(tmpdir(), "mm-gsd-e2e-"));
  const checker = fileURLToPath(new URL("../scripts/gsd-state-check.mjs", import.meta.url));
  const plan = "---\nphase: \"01\"\nplan: \"01\"\ngoal: 夹具计划:跑通 --plan-check 的机器判据\nrollback: 删掉夹具即可\nfiles_modified:\n  - a.mjs\n---\n\n# 01-01 PLAN\n\n### T1 改一个常量\n\n- **files**: a.mjs\n- **read_first**: a.mjs\n- **action**: 把常量改成 2,然后跑测试。\n- **verify**: node test.js\n- **fails_when**: 测试退出码非 0(输出里没有 ok)\n- **done**: 测试输出 ok\n";
  const run = (args) => {
    // 夹具必须显式传 env:GSD_PROJECT_DIR 会让检查器改用别的 root(读不到自己的 .planning),
    // 遥测开关只认环境变量 —— 不写死就会把自测夹具写进跨项目遥测(phase 26 D-07)
    const env = { ...process.env, GSD_TELEMETRY: "0", GSD_SANDBOX: "1", GSD_PROJECT_DIR: "" };
    try { return { code: 0, out: execFileSync(process.execPath, [checker, ...args], { cwd: dir, encoding: "utf8", stdio: "pipe", env }) }; }
    catch (e) { return { code: e.status ?? 1, out: String(e.stdout || "") + String(e.stderr || "") }; }
  };
  try {
    mkdirSync(join(dir, ".planning"), { recursive: true });
    writeFileSync(join(dir, ".planning", "STATE.md"), "---\nstatus: discussing\nactive_phase: \"01\"\n---\n");
    writeFileSync(join(dir, "a.mjs"), "export const a = 1;\n");
    writeFileSync(join(dir, "test.js"), "console.log(\"ok\");\n");
    writeFileSync(join(dir, ".planning", "01-01-PLAN.md"), plan);
    // 体检模式不要求预审 —— 缺预审时它必须还是绿的(D-01:两个模式问的不是同一个问题)
    const p1 = run(["--plan", ".planning/01-01-PLAN.md"]);
    eqN(p1.code, 0, "缺预审时 --plan 仍是绿的(体检模式不绑架预审)");
    // 显式校验:缺预审 → 不能开工,并且把该派什么打印出来(D-03)
    const p2 = run(["--plan-check", ".planning/01-01-PLAN.md"]);
    eqN(p2.code, 1, "缺预审时 --plan-check 退出码 1(不能开工)");
    eqN(p2.out.includes("不能开工"), true, "缺预审时输出「不能开工」");
    eqN(p2.out.includes(REVIEW_PROMPT.split("\n")[0]), true, "缺预审时把该派的预审提示词打印出来(D-03)");
    // D-04:检查器只读不写 —— 跑完,预审工件仍然不存在
    eqN(existsSync(join(dir, ".planning", "01-01-PLAN-CHECK.md")), false, "--plan-check 自己不写预审工件(D-04)");
    // 预审工件在且 passed → 机器判据全过 → 可以开工
    writeFileSync(join(dir, ".planning", "01-01-PLAN-CHECK.md"), "---\nstatus: passed\nplan: \"01-01\"\nblockers: 0\nwarnings: 0\n---\n");
    const p3 = run(["--plan-check", ".planning/01-01-PLAN.md"]);
    eqN(p3.code, 0, "机器判据全过 + 预审 passed → 退出码 0");
    eqN(p3.out.includes("可以开工"), true, "机器判据全过 + 预审 passed → 输出「可以开工」");
    // D-06:用户真正敲的那条命令(mm-gsd check --plan-check)也要跑通 —— bin 那一跳同样会断
    // bin 路径走共用解析器(仓内开发形态与 npm 装回形态位置不同,硬编码相对路径会让装回形态全红)
    const bin = locateMmGsdBin(import.meta.url);
    let p4 = { code: 1, out: "" };
    if (!bin) { p4 = { code: 1, out: "找不到 mm-gsd bin(仓内相对路径与 npm 全局路径都没有)" }; }
    else {
      try { p4 = { code: 0, out: execFileSync(process.execPath, [bin, "check", "--plan-check", ".planning/01-01-PLAN.md"], { cwd: dir, encoding: "utf8", stdio: "pipe" }) }; }
      catch (e) { p4 = { code: e.status ?? 1, out: String(e.stdout || "") + String(e.stderr || "") }; }
    }
    eqN(p4.code, 0, "用户侧命令 mm-gsd check --plan-check 退出码 0(D-06)");
    eqN(p4.out.includes("可以开工"), true, "用户侧命令 mm-gsd check --plan-check 输出「可以开工」");
    // ---- phase 26 D-07 / REQ-36:verify 字段的缩进续行也要进零匹配门的视野 ----
    // 续行里藏一条 cargo test -- 过滤器:首行看着正常,门禁看不见 → 零匹配假绿(issue #22)。
    const planCont = "---\nphase: \"01\"\nplan: \"01\"\ngoal: 夹具计划:续行里的 cargo 命令也要被门禁看见\nrollback: 删掉夹具即可\nfiles_modified:\n  - a.mjs\n---\n\n# 01-01 PLAN\n\n### T1 改一个常量\n\n- **files**: a.mjs\n- **read_first**: a.mjs\n- **action**: 把常量改成 2,然后跑测试。\n- **verify**: npm run build\n  - cargo test -- my_case\n- **fails_when**: cargo 命令退出码非 0(输出里没有 passed 计数)\n- **done**: cargo 输出里出现实际计数\n";
    writeFileSync(join(dir, ".planning", "01-01-PLAN.md"), planCont);
    const p5 = run(["--plan", ".planning/01-01-PLAN.md"]);
    eqN(p5.code, 1, "verify 字段续行:续行里的 cargo 过滤器零匹配 → --plan 退出码非 0");
    eqN(p5.out.includes("票级 verify 存在假绿漏洞"), true, "verify 字段续行:续行里的 cargo 过滤器零匹配 → 输出零匹配报错");
    // ---- phase 26 D-10 / REQ-38:零缩进的懒续行也是 verify 的内容(G-26-7) ----
    // 用户渲染看到的「verify 里含那条命令」必须等于门禁看到的:懒续行(紧跟字段行、没隔空行)算 verify。
    const planLazy = "---\nphase: \"01\"\nplan: \"01\"\ngoal: 夹具计划:零缩进懒续行也要被门禁看见\nrollback: 删掉夹具即可\nfiles_modified:\n  - a.mjs\n---\n\n# 01-01 PLAN\n\n### T1 改一个常量\n\n- **files**: a.mjs\n- **read_first**: a.mjs\n- **action**: 把常量改成 2,然后跑测试。\n- **verify**: npm run build\ncargo test -- my_case\n- **fails_when**: cargo 命令退出码非 0(输出里没有 passed 计数)\n- **done**: cargo 输出里出现实际计数\n";
    writeFileSync(join(dir, ".planning", "01-01-PLAN.md"), planLazy);
    const p6 = run(["--plan", ".planning/01-01-PLAN.md"]);
    eqN(p6.code, 1, "verify 字段懒续行:零缩进懒续行里的 cargo 过滤器零匹配 → --plan 退出码非 0");
    eqN(p6.out.includes("票级 verify 存在假绿漏洞"), true, "verify 字段懒续行:零缩进懒续行里的 cargo 过滤器零匹配 → 输出零匹配报错");
    // 空行之后的缩进行仍是同一个列表项的续行 → 照旧进零匹配门
    const planBlankIndent = "---\nphase: \"01\"\nplan: \"01\"\ngoal: 夹具计划:空行后的缩进续行也要被门禁看见\nrollback: 删掉夹具即可\nfiles_modified:\n  - a.mjs\n---\n\n# 01-01 PLAN\n\n### T1 改一个常量\n\n- **files**: a.mjs\n- **read_first**: a.mjs\n- **action**: 把常量改成 2,然后跑测试。\n- **verify**: npm run build\n\n  - cargo test -- my_case\n- **fails_when**: cargo 命令退出码非 0(输出里没有 passed 计数)\n- **done**: cargo 输出里出现实际计数\n";
    writeFileSync(join(dir, ".planning", "01-01-PLAN.md"), planBlankIndent);
    const p7 = run(["--plan", ".planning/01-01-PLAN.md"]);
    eqN(p7.code, 1, "verify 字段懒续行:空行后的缩进续行里的 cargo 过滤器零匹配 → --plan 退出码非 0");
    // 空行之后的零缩进行属新块(段落已被空行终结)→ 不算 verify → 不得误伤
    const planBlankLazy = "---\nphase: \"01\"\nplan: \"01\"\ngoal: 夹具计划:空行后的零缩进属新块,不算 verify\nrollback: 删掉夹具即可\nfiles_modified:\n  - a.mjs\n---\n\n# 01-01 PLAN\n\n### T1 改一个常量\n\n- **files**: a.mjs\n- **read_first**: a.mjs\n- **action**: 把常量改成 2,然后跑测试。\n- **verify**: npm run build\n\ncargo test -- my_case\n- **fails_when**: cargo 命令退出码非 0(输出里没有 passed 计数)\n- **done**: cargo 输出里出现实际计数\n";
    writeFileSync(join(dir, ".planning", "01-01-PLAN.md"), planBlankLazy);
    const p8 = run(["--plan", ".planning/01-01-PLAN.md"]);
    eqN(p8.code, 0, "verify 字段懒续行:空行后的零缩进是新块 → 不算 verify,不得误伤");
    // ---- phase 26 D-12/D-14/REQ-40:已收口的票(status: complete)退出该票的全部门禁 ----
    // 收口票不参与门禁:那张票自己的检查跑在历史工件上,恒红 = 门禁报废,不是严
    // (ticket-alive.mjs 文件头的 T-13「恒红的门不是严,是废」)。
    // 夹具故意缺 goal:活票必红(缺 goal)+ 两张同 phase 同 files 必撞文件(批图门红)。
    const planDone = "---\nphase: \"01\"\nplan: \"01\"\nrollback: 删掉夹具即可\nfiles_modified:\n  - README.md\n---\n\n# 01-01 PLAN\n\n### T1 改一个常量\n\n- **files**: README.md\n- **read_first**: README.md\n- **action**: 改点东西。\n- **verify**: node test.js\n- **fails_when**: 测试退出码非 0(输出里没有 ok)\n- **done**: 测试输出 ok\n";
    const planDone2 = "---\nphase: \"01\"\nplan: \"02\"\nrollback: 删掉夹具即可\nfiles_modified:\n  - README.md\n---\n\n# 01-02 PLAN\n\n### T1 改一个常量\n\n- **files**: README.md\n- **read_first**: README.md\n- **action**: 改点东西。\n- **verify**: node test.js\n- **fails_when**: 测试退出码非 0(输出里没有 ok)\n- **done**: 测试输出 ok\n";
    writeFileSync(join(dir, ".planning", "01-01-PLAN.md"), planDone);
    writeFileSync(join(dir, ".planning", "01-02-PLAN.md"), planDone2);
    writeFileSync(join(dir, "README.md"), "x\n");
    // 老版本 exec 没写 plan 字段 → 走「文件名即票号」规则(D-14/D-15)
    writeFileSync(join(dir, ".planning", "01-01-SUMMARY.md"), "---\nphase: \"01\"\nstatus: complete\n---\n");
    writeFileSync(join(dir, ".planning", "01-02-SUMMARY.md"), "---\nphase: \"01\"\nstatus: complete\n---\n");
    const p9 = run(["--plan", ".planning/01-01-PLAN.md", ".planning/01-02-PLAN.md"]);
    eqN(p9.code, 0, "已收口票:两张都有 status=complete 的 SUMMARY → 退出码 0(退出该票的全部门禁)");
    eqN(p9.out.includes("skipped-done"), true, "已收口票:输出要交代跳过了几张(skipped-done)");
    // status=halted = 受阻,票还活着 → 照判(缺 goal 判红)
    writeFileSync(join(dir, ".planning", "01-02-SUMMARY.md"), "---\nphase: \"01\"\nstatus: halted\n---\n");
    const p10 = run(["--plan", ".planning/01-01-PLAN.md", ".planning/01-02-PLAN.md"]);
    eqN(p10.code, 1, "已收口票:status=halted 的票还活着 → 退出码非 0(照判)");
    // ---- phase 26 D-19/REQ-46:票面 verify 引用的自测用例名必须真实存在(G-26-10) ----
    // 名字写错 → 这张票的 verify 永远 exit 1,而本仓没有机器门执行票面 verify → 永远没人知道。
    // 这道门只对**已收口**的票判(施工中的票引用还没建的用例名是正常的,判它是假红)。
    const planGate = (nm) => "---\nphase: \"01\"\nplan: \"01\"\ngoal: 夹具计划:verify 引用的用例名必须真实存在\nrollback: 删掉夹具即可\nfiles_modified:\n  - a.mjs\n---\n\n# 01-01 PLAN\n\n### T1 改一个常量\n\n- **files**: a.mjs\n- **read_first**: a.mjs\n- **action**: 改点东西。\n- **verify**: node --selfcheck && node -e 'const need = [\"" + nm + "\"]; console.log(need)'\n- **fails_when**: --selfcheck 退出码非 0\n- **done**: --selfcheck 输出里有该用例名\n";
    writeFileSync(join(dir, ".planning", "01-01-PLAN.md"), planGate("no-such-selftest-case-" + "zzz"));
    const p11 = run(["--plan", ".planning/01-01-PLAN.md"]);
    eqN(p11.code, 1, "d19gate-1 已收口票的 verify 引用了不存在的用例名 → --plan 退出码非 0");
    eqN(p11.out.includes("verify 引用的自测用例名不存在"), true, "d19gate-1 输出要说清是哪个用例名不存在");
    writeFileSync(join(dir, ".planning", "01-01-PLAN.md"), planGate("triplane-1"));
    const p12 = run(["--plan", ".planning/01-01-PLAN.md"]);
    eqN(p12.code, 0, "d19gate-2 名字真实存在 → 不判红(守「不是见 need 就判红」)");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ---- 角色边界机器层(phase 11 D-01/D-04):卡面白名单、复核卡纯只读、守卫 fail-closed、派发指名 ----
export function runBoundaryCases(st) {
  const { eqN } = st;
  const dir = mkdtempSync(join(tmpdir(), "mm-gsd-bound-"));
  mkdirSync(join(dir, "mm-gsd-plan"), { recursive: true });
  writeFileSync(join(dir, "mm-gsd-plan", "SKILL.md"), '---\ndescription: "探针用规划技能的简介"\n---\n# plan\n');
  const card = pointerCard({ skill: "mm-gsd-plan", skillPath: join(dir, "mm-gsd-plan", "SKILL.md"), routeCmd: "node x" });
  eqN(card.includes("tools: Read, Grep, Glob, Write"), true, "plan 卡含 tools 行(白名单)");
  const loopCard = pointerCard({ skill: "mm-gsd-loop", skillPath: join(dir, "mm-gsd-plan", "SKILL.md"), routeCmd: "node x" });
  eqN(loopCard.includes("tools:"), false, "loop 卡不设白名单(编排要派子代理)");
  const rc = reviewerCard({ routeCmd: "node x" });
  eqN(rc.includes("tools: Read, Grep, Glob") && !rc.includes("Write") && !rc.includes("Bash"), true, "reviewer 卡纯只读(无 Write)");
  eqN(REVIEW_PROMPT.includes("物理只读") && REVIEW_PROMPT.includes("调用方落盘"), true, "REVIEW_PROMPT 含调用方落盘(复核只读)");
  const guard = fileURLToPath(new URL("../hooks/guard-dangerous-git.mjs", import.meta.url));
  let st2 = 0;
  try { execFileSync(process.execPath, [guard], { input: "not-json", stdio: "pipe" }); }
  catch (e) { st2 = e.status ?? 1; }
  eqN(st2, 2, "守卫对非法输入判 2(fail-closed)");
  // 守卫的拦截口径逐条钉住(2026-11-19 修过一条:强删 -D 拦,安全删 -d 不拦 —— git 自己会拒绝删未合并的分支)
  const D = "-";
  const guardRc = (cmd) => {
    try { execFileSync(process.execPath, [guard], { input: JSON.stringify({ tool_input: { command: cmd } }), stdio: "pipe" }); return 0; }
    catch (e) { return e.status ?? 1; }
  };
  eqN(guardRc(`git branch ${D}D old`), 2, "守卫拦强删分支(-D)");
  eqN(guardRc(`git branch ${D}d old`), 0, "守卫放行安全删分支(-d,已合并的旧分支能清)");
  eqN(guardRc(`git update-ref ${D}d refs/heads/x`), 2, "守卫拦删引用(update-ref -d)");
  eqN(guardRc("git reset --hard HEAD"), 2, "守卫拦 reset --hard");
  eqN(guardRc("git clean -fd"), 2, "守卫拦 clean -f");
  eqN(guardRc("git stash"), 2, "守卫拦 stash 全族");
  eqN(guardRc("git checkout ."), 2, "守卫拦 checkout .(全量重置工作区)");
  eqN(guardRc("git push origin main --force"), 2, "守卫拦强推保护分支");
    eqN(guardRc("git push origin main --force-with-lease"), 0, "守卫放行 lease 强推(留的出路)");
    eqN(guardRc("git status"), 0, "守卫放行普通命令");
  // 删除守卫孪生(37-01,REQ-79/D-01):白名单两支柱 —— cwd 内放行、系统 Temp 内放行;
  // 越两支柱的递归删除拦并 exit 2;判定面外(非删除命令)零触碰
  const rmGuard = fileURLToPath(new URL("../hooks/guard-dangerous-rm.mjs", import.meta.url));
  const rmGuardRc = (cmd, cwd) => {
    try { execFileSync(process.execPath, [rmGuard], { input: JSON.stringify({ cwd, tool_input: { command: cmd } }), stdio: "pipe" }); return 0; }
    catch (e) { return e.status ?? 1; }
  };
  eqN(rmGuardRc("rm -rf src", dir), 0, "rm 守卫放行 cwd 内递归删除(支柱一)");
  // 越树样本用 MSYS 形:win32 上归一成 D:\...,POSIX 上 /d/... 本就是根级绝对路径 —— 两平台都落两支柱之外
  eqN(rmGuardRc("rm -rf /d/mm-gsd-rm-probe/elsewhere", dir), 2, "rm 守卫拦越 cwd 且越 Temp 的递归删除(两支柱之外)");
  eqN(rmGuardRc(`rm -rf ${join(tmpdir(), "mm-gsd-rm-probe-temp")}`, dir), 0, "rm 守卫放行系统 Temp 内递归删除(支柱二,越 cwd 不误伤)");
  eqN(rmGuardRc("git status", dir), 0, "rm 守卫零触碰非删除命令(判定面不扩大)");
  rmSync(dir, { recursive: true, force: true });
}


// ---- 前提判红定位(#12):报错必须带来源/序号与上下文,人不用重写判据 ----
export function runPremiseLocateCases(st) {
  const { eqN } = st;
  const root = join(tmpdir(), "mm-gsd-premise-probe");
  const ts = [{ id: "07-01 T1", files: ["out.md"], readFirst: ["src/nope.mjs"], verify: "node out.md && cat src/nope2.mjs" }];
  const r = checkTicketPremises(ts, root);
  eqN(r.length, 2, "两个假前提各报一条");
  eqN(r[0].includes("read_first 第 1 条"), true, "判红带来源与序号(read_first)");
  eqN(r[1].includes("verify 第 2 条命令") && r[1].includes("cat src/nope2"), true, "判红带上下文(±20 字符)");
  eqN(r[0].includes("不在本票"), true, "豁免判定人话出现");
}

// ---- 状态机判定块的行为基线(phase 30 30-03):判定块已搬到 references/state-derive.mjs,
// 本组断言在夹具上真跑检查器,与基线逐字比对 —— 判据变了这里会红(D-02 的常驻证据)。
export function runStateDeriveCases({ eqN }) {
  // 夹具在运行时创建(.planning 不入库是本仓的 gitignore 规则)—— 照点修用例 mkShipped 的
  // 现写现跑现删先例;baseline.json 是期望输出,不是 .planning,随包走。
  const fx = mkdtempSync(join(tmpdir(), "mm-gsd-state-demo-"));
  const pl = join(fx, ".planning");
  mkdirSync(pl, { recursive: true });
  writeFileSync(join(pl, "STATE.md"), "---\nstatus: verifying\nactive_phase: \"99\"\n---\n");
  writeFileSync(join(pl, "99-CONTEXT.md"), "---\nphase: \"99\"\n---\n\n# 99 CONTEXT\n\n<domain>\n\u5939\u5177\n</domain>\n\n<decisions>\n- [D-01] reversible \u2014 \u5939\u5177\n</decisions>\n\n<specifics>\n- \u5939\u5177\n</specifics>\n\n<deferred>\n- \u65e0\n</deferred>\n");
  writeFileSync(join(pl, "99-01-PLAN.md"), "---\nphase: \"99\"\nplan: \"01\"\n---\n\n## T1\n");
  writeFileSync(join(pl, "99-01-SUMMARY.md"), "---\nphase: \"99\"\nstatus: complete\ncommits: 1\nduration: 35m\nduration: 35m\n---\n\n## One-liner\n\n\u5939\u5177\n");
  const baseline = JSON.parse(readFileSync(fileURLToPath(new URL("../selftests/fixtures/state-demo/baseline.json", import.meta.url)), "utf8"));
  const checker = fileURLToPath(new URL("../scripts/gsd-state-check.mjs", import.meta.url));
  let out = "";
  try {
    out = execFileSync(process.execPath, [checker, "--json"], {
      cwd: fx, encoding: "utf8", stdio: "pipe",
      // 确定性三件套:沙盒 + 临时遥测 + 清空 GSD_PROJECT_DIR;GIT_DIR 钉死 ——
      // 否则仓内跑与安装侧跑走不同 git 分支,基线逐字比对无意义(30-RESEARCH)
      env: { ...process.env, GSD_SANDBOX: "1", GSD_PROJECT_DIR: "", GIT_DIR: "no-such-git-dir", GSD_TELEMETRY_PATH: join(tmpdir(), "mm-gsd-state-baseline-telemetry.jsonl") },
    });
  } catch (e) { out = String(e.stdout || ""); }
  let json = null;
  try { json = JSON.parse(out); } catch { json = null; }
  eqN(!!json, true, "state-baseline-a 检查器在夹具上跑完并输出 JSON(崩了不算通过)");
  if (JSON.stringify(json) !== JSON.stringify(baseline)) {
    try {
      console.log(`  ! 夹具目录: ${readdirSync(pl).join(",")} | ${readdirSync(join(pl)).length} 项`);
      console.log(`  ! GSD_PROJECT_DIR=(${JSON.stringify(process.env.GSD_PROJECT_DIR)}) cwd 文件: ${readdirSync(fx).join(",")}`);
    } catch (e) { console.log("  ! 夹具读取失败:", e.message); }
    const a = JSON.stringify(json), b = JSON.stringify(baseline);
    let i = 0; while (i < Math.max(a.length, b.length) && a[i] === b[i]) i++;
    console.log(`  ! 差异@${i}: got=${a.slice(Math.max(0, i - 50), i + 70)} | want=${b.slice(Math.max(0, i - 50), i + 70)}`);
  }
  eqN(JSON.stringify(json) === JSON.stringify(baseline), true, "state-baseline-b 夹具输出与基线逐字一致 —— 判据变了这里会红");
  // ---- duration 契约(I-028):complete 的 SUMMARY 必须带实测时长;缺/非法判红,合法与 halted 豁免 ----
  const runDur = (fm) => {
    const d = mkdtempSync(join(tmpdir(), "mm-gsd-dur-"));
    const p = join(d, ".planning");
    mkdirSync(p, { recursive: true });
    writeFileSync(join(p, "STATE.md"), "---\nstatus: verifying\nactive_phase: \"99\"\n---\n");
    writeFileSync(join(p, "99-CONTEXT.md"), "---\nphase: \"99\"\n---\n\n# 99 CONTEXT\n\n<domain>\n夹具\n</domain>\n\n<decisions>\n- [D-01] reversible — 夹具\n</decisions>\n\n<specifics>\n- 夹具\n</specifics>\n\n<deferred>\n- 无\n</deferred>\n");
    writeFileSync(join(p, "99-01-PLAN.md"), "---\nphase: \"99\"\nplan: \"01\"\n---\n\n## T1\n");
    writeFileSync(join(p, "99-01-SUMMARY.md"), fm);
    let o = "";
    try { o = execFileSync(process.execPath, [checker, "--json"], { cwd: d, encoding: "utf8", stdio: "pipe", env: { ...process.env, GSD_SANDBOX: "1", GSD_PROJECT_DIR: "", GIT_DIR: "no-such-git-dir", GSD_TELEMETRY_PATH: join(tmpdir(), "mm-gsd-dur-telemetry.jsonl") } }); }
    catch (e) { o = String(e.stdout || ""); }
    let j = null;
    try { j = JSON.parse(o); } catch {}
    rmSync(d, { recursive: true, force: true });
    return j;
  };
  const durRed = runDur("---\nphase: \"99\"\nstatus: complete\ncommits: 1\n---\n\n## One-liner\n\n夹具\n");
  eqN((durRed?.errors ?? []).some((e) => e.message.includes("duration")), true, "dur-1 complete 缺 duration → 判红(时长遥测断流是错误不是警告)");
  const durBad = runDur("---\nphase: \"99\"\nstatus: complete\ncommits: 1\nduration: 大约半小时\n---\n\n## One-liner\n\n夹具\n");
  eqN((durBad?.errors ?? []).some((e) => e.message.includes("duration")), true, "dur-2 duration 非压缩格式(散文估时)→ 判红");
  const durOk = runDur("---\nphase: \"99\"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n\n## One-liner\n\n夹具\n");
  eqN((durOk?.errors ?? []).some((e) => e.message.includes("duration")), false, "dur-3 合法 duration(35m)不误伤(只剩既有预审红)");
  const durHalted = runDur("---\nphase: \"99\"\nstatus: halted\ncommits: 0\n---\n\n## One-liner\n\n夹具\n");
  eqN((durHalted?.errors ?? []).some((e) => e.message.includes("duration")), false, "dur-4 halted 豁免(没跑完的票没有时长可记)");
  rmSync(fx, { recursive: true, force: true });
  // ---- tier 升档制夹具(phase 38 REQ-80):同形工件只差 tier 声明,断言逐票升档放行;
  // 常规路径(无任何声明)与历史逐字一致 —— 六夹具各锚一条判据,反例证判别力不证放水。
  const runT = (files) => {
    const d = mkdtempSync(join(tmpdir(), "mm-gsd-tier-"));
    const p = join(d, ".planning");
    mkdirSync(p, { recursive: true });
    for (const [n, c] of Object.entries(files)) writeFileSync(join(p, n), c);
    let o = "";
    try {
      o = execFileSync(process.execPath, [checker, "--json"], {
        cwd: d, encoding: "utf8", stdio: "pipe",
        env: { ...process.env, GSD_SANDBOX: "1", GSD_PROJECT_DIR: "", GIT_DIR: "no-such-git-dir", GSD_TELEMETRY_PATH: join(tmpdir(), "mm-gsd-state-tier-telemetry.jsonl") },
      });
    } catch (e) { o = String(e.stdout || ""); }
    let j = null;
    try { j = JSON.parse(o); } catch { j = null; }
    rmSync(d, { recursive: true, force: true });
    return j;
  };
  const msgs = (j, k) => (j?.[k] ?? []).map((x) => String(x.message ?? ""));
  // 形状一:零工件 + 声明 shipped —— 只为观察 L1 错位豁免(项目级)
  const l1files = (st, pt) => ({
    "STATE.md": `---\nstatus: shipped\nactive_phase: "97"${st}\n---\n`,
    "97-01-PLAN.md": `---\nphase: "97"\nplan: "01"${pt}\n---\n\n## T1\n`,
  });
  // 形状二:全套轻量工件 + VERIFICATION passed,无 SHIP、无 PLAN-CHECK —— 观察逐票预审豁免与项目 SHIP 豁免
  const CTX96 = "---\nphase: \"96\"\n---\n\n# 96 CONTEXT\n\n<domain>\n\u5939\u5177\n</domain>\n\n<decisions>\n- [D-01] reversible \u2014 \u5939\u5177\n</decisions>\n\n<specifics>\n- \u5939\u5177\n</specifics>\n\n<deferred>\n- \u65e0\n</deferred>\n";
  const VER96 = "---\nstatus: passed\n---\n\n## Observable Truths\n\n| Truth | 判据 | 判定 |\n|---|---|---|\n| T1 夹具 | 夹具行为 | ✓ VERIFIED |\n";
  const l2files = (st, pt) => ({
    "STATE.md": `---\nstatus: completed\nactive_phase: "96"${st}\n---\n`,
    "96-CONTEXT.md": CTX96,
    "96-01-PLAN.md": `---\nphase: "96"\nplan: "01"${pt}\n---\n\n## T1\n`,
    "96-01-SUMMARY.md": "---\nphase: \"96\"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n\n## One-liner\n\n\u5939\u5177\n",
    "96-VERIFICATION.md": VER96,
  });
  // F1 升档:STATE L2 + PLAN L3 → 该票按 L3 走全环(预审门照跑),项目级不联动(SHIP 豁免照旧)
  const up = runT(l2files("\ntier: L2", "\ntier: L3"));
  eqN(!!up, true, "tier-up-a 检查器在升档夹具上跑完并输出 JSON(崩了不算通过)");
  eqN(msgs(up, "errors").some((m) => m.includes("预审结论")), true, "tier-up-b 升档生效:STATE L2 + PLAN L3 → 该票按 L3 走全环,预审门不豁免");
  eqN(msgs(up, "warnings").length, 0, "tier-up-c 项目级不联动:SHIP 免除仍按项目缺省 L2(升档只抬该票,零黄)");
  eqN(msgs(up, "errors").some((m) => m.includes("降档")), false, "tier-up-d 升档不判红(PLAN 可升)");
  // F2 降档:STATE L3 + PLAN L2 → 判红,唯一合法通道是改 STATE
  const down = runT(l2files("\ntier: L3", "\ntier: L2"));
  eqN(msgs(down, "errors").some((m) => m.includes("降档需改 STATE")), true, "tier-down-a 降档判红:STATE 已锁 L3,PLAN L2 不生效并指向改 STATE");
  // F3 项目缺省:STATE L2 + PLAN 无声明 → 该票按项目缺省 L2 免预审,零红零黄
  const stOnly = runT(l2files("\ntier: L2", ""));
  eqN(msgs(stOnly, "errors").length, 0, "tier-st-a 项目缺省生效:STATE L2 + PLAN 无声明 → 该票按 L2 免预审(零红)");
  eqN(msgs(stOnly, "warnings").length, 0, "tier-st-b SHIP 免除按项目缺省档照旧(零黄)");
  // F4 无锁放行:STATE 无 tier + PLAN L1 → PLAN 任意生效(无锁不存在降档)
  const p1 = runT(l1files("", "\ntier: L1"));
  eqN(msgs(p1, "errors").length, 0, "tier-p1-a STATE 无 tier → PLAN L1 任意生效:错位拦截豁免(零红)");
  // F5 非法值 fail-closed:STATE L2 + PLAN L9 → 按 L3 走全环,不静默落 L2、不判降档红
  const bad = runT(l2files("\ntier: L2", "\ntier: L9"));
  eqN(msgs(bad, "errors").some((m) => m.includes("预审结论")), true, "tier-bad-a 非法值 fail-closed:STATE L2 + PLAN L9 → 按 L3 走全环(不静默落 L2)");
  eqN(msgs(bad, "errors").some((m) => m.includes("降档")), false, "tier-bad-b 非法值不是降档:fail-closed 而非判红");
  // F6 无声明零漂移锚:任何 tier 都没有 → L3 全环,预审门与 SHIP 黄条与历史逐字一致
  const none = runT(l2files("", ""));
  eqN(msgs(none, "errors").some((m) => m.includes("预审结论")), true, "tier-none-a 无声明 → L3:预审门照跑(缺省路径零漂移)");
  eqN(msgs(none, "warnings").some((m) => m.includes("SHIP")), true, "tier-none-b 无声明 → L3:SHIP 缺席黄照报(缺省路径零漂移)");

  // ---- 38-R1 对抗审查孪生断言(I-024: B-01 / B-02 / B-06 / B-07 四 BLOCKER 攻击形状常驻自测) ----
  const runPlanCli = (files, args) => {
    const d = mkdtempSync(join(tmpdir(), "mm-gsd-38r1-"));
    const p = join(d, ".planning");
    mkdirSync(p, { recursive: true });
    writeFileSync(join(d, "a.mjs"), "export const a = 1;\n");
    writeFileSync(join(d, "b.mjs"), "export const b = 2;\n");
    writeFileSync(join(d, "test.js"), "console.log(\"ok\");\n");
    for (const [n, c] of Object.entries(files)) writeFileSync(join(p, n), c);
    const env = { ...process.env, GSD_TELEMETRY: "0", GSD_SANDBOX: "1", GSD_PROJECT_DIR: "", GIT_DIR: "no-such-git-dir" };
    let res;
    try { res = { code: 0, out: execFileSync(process.execPath, [checker, ...args], { cwd: d, encoding: "utf8", stdio: "pipe", env }) }; }
    catch (e) { res = { code: e.status ?? 1, out: String(e.stdout || "") + String(e.stderr || "") }; }
    rmSync(d, { recursive: true, force: true });
    return res;
  };
  const mkPlan95 = (num, file, tierLine = "") => `---\nphase: "95"\nplan: "${num}"\ngoal: 夹具计划:验证 38-R1 档位门禁\nrollback: 删掉夹具即可\nfiles_modified:\n  - ${file}\ndepends_on: []\nwave: 1${tierLine}\n---\n\n# 95-${num} PLAN\n\n### T1 改常量\n\n- **files**: ${file}\n- **read_first**: ${file}\n- **action**: 修改 ${file} 常量并跑测试。\n- **verify**: node test.js\n- **fails_when**: 测试退出码非 0(输出无 ok)\n- **done**: 测试输出 ok\n`;
  const PC95_01 = "---\nstatus: passed\nplan: \"95-01\"\nblockers: 0\nwarnings: 0\n---\n";
  // B-01 复现 1: --plan-check 下 STATE 锁 L3 + 两张未收口 PLAN 写 tier: L2(无收敛工件)→ 判降档红且收敛门照拦
  const b01a = runPlanCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"95\"\ntier: L3\n---\n",
    "95-01-PLAN.md": mkPlan95("01", "a.mjs", "\ntier: L2"),
    "95-02-PLAN.md": mkPlan95("02", "b.mjs", "\ntier: L2"),
    "95-01-PLAN-CHECK.md": PC95_01,
  }, ["--plan-check", ".planning/95-01-PLAN.md"]);
  eqN(b01a.code, 1, "38R1-b01-1a --plan-check STATE锁L3+PLAN L2: 退出码非0(锁不可绕)");
  eqN(b01a.out.includes("降档需改 STATE"), true, "38R1-b01-1b --plan-check STATE锁L3+PLAN L2: 报降档红");
  eqN(b01a.out.includes("[REVIEW-CONVERGENCE]"), true, "38R1-b01-1c --plan-check STATE锁L3+PLAN L2: 收敛门照拦(不被 PLAN L2 绕过)");
  // B-01 复现 2: --plan-check 下 STATE 声明 L2 + 两张缺省票(无 tier)→ 继承 L2 免收敛门,不误杀
  const b01b = runPlanCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"95\"\ntier: L2\n---\n",
    "95-01-PLAN.md": mkPlan95("01", "a.mjs", ""),
    "95-02-PLAN.md": mkPlan95("02", "b.mjs", ""),
    "95-01-PLAN-CHECK.md": PC95_01,
  }, ["--plan-check", ".planning/95-01-PLAN.md"]);
  eqN(b01b.code, 0, "38R1-b01-2a --plan-check STATE L2+缺省票: 不误杀,退出码0");
  eqN(b01b.out.includes("[REVIEW-CONVERGENCE]"), false, "38R1-b01-2b --plan-check STATE L2+缺省票: 继承L2豁免收敛门");
  // B-01 复现 3: --plan 体检模式下 STATE 锁 L3 + PLAN 写 tier: L2 → 全程检降档判红
  const b01c = runPlanCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"95\"\ntier: L3\n---\n",
    "95-01-PLAN.md": mkPlan95("01", "a.mjs", "\ntier: L2"),
  }, ["--plan", ".planning/95-01-PLAN.md"]);
  eqN(b01c.code, 1, "38R1-b01-3a --plan STATE锁L3+PLAN L2: 退出码非0(--plan全程检降档)");
  eqN(b01c.out.includes("降档需改 STATE"), true, "38R1-b01-3b --plan STATE锁L3+PLAN L2: 报降档红");

  // B-02 攻击形状 1: STATE 非法值 L9 ≠ 未声明 → fail-closed 锁 L3 + 黄条提示,拦 PLAN L2 降档且 SHIP 黄照报
  const b02Bad = runT(l2files("\ntier: L9", "\ntier: L2"));
  eqN(msgs(b02Bad, "errors").some((m) => m.includes("降档需改 STATE")), true, "38R1-b02-1a STATE非法值L9 ≠ 未声明: fail-closed锁L3并拦PLAN L2降档");
  eqN(msgs(b02Bad, "errors").some((m) => m.includes("预审结论")), true, "38R1-b02-1b STATE非法值L9: 走L3预审门不放水");
  eqN(msgs(b02Bad, "warnings").some((m) => m.includes("STATE.md") && m.includes("非法")), true, "38R1-b02-1c STATE非法值L9: 出黄条提示非法值");
  eqN(msgs(b02Bad, "warnings").some((m) => m.includes("SHIP")), true, "38R1-b02-1d STATE非法值L9: resolveTier亦fail-closed锁L3(SHIP黄照报)");
  // B-02 攻击形状 2: 引号值 + 行尾 # 注释(tier: "L3" # 锁全环)→ 正确剥注释认 L3,不 fail-open
  const b02Quote = runT(l2files('\ntier: "L3" # 锁全环', "\ntier: L2"));
  eqN(msgs(b02Quote, "errors").some((m) => m.includes("降档需改 STATE")), true, "38R1-b02-2a 引号+行尾注释 tier:\"L3\" # 锁全环 正确解析为L3并拦降档");
  eqN(msgs(b02Quote, "warnings").some((m) => m.includes("非法")), false, "38R1-b02-2b 引号+行尾注释 剥注释后为合法L3(不出非法黄条)");
  const b02Fm = parseFrontmatterRaw('---\nTier: \'L3\' # single\ngoal: "fix #24" # note\n---\n');
  eqN(`${b02Fm.tier}|${b02Fm.goal}`, "L3|fix #24", "38R1-b02-2c parseFrontmatterRaw 单引号剥注释+引号内#保留+大写键归一");
  // B-02 攻击形状 3: 大写键 Tier: L3 → 键名大小写不敏感,STATE 锁生效
  const b02Cap = runT(l2files("\nTier: L3", "\ntier: L2"));
  eqN(msgs(b02Cap, "errors").some((m) => m.includes("降档需改 STATE")), true, "38R1-b02-3a 大写键 Tier: L3 识别为STATE锁并拦PLAN L2降档");

  // B-06 攻击形状: L1 是最轻档必须比 L2 更宽(预审门 + SHIP 黄 + --plan-check 收敛门全部豁免)
  const b06L1 = runT(l2files("\ntier: L1", ""));
  eqN(msgs(b06L1, "errors").length, 0, "38R1-b06-1a L1比L2更宽: 预审门按严格度豁免(不再被 !==L2 误杀)");
  eqN(msgs(b06L1, "warnings").length, 0, "38R1-b06-1b L1比L2更宽: SHIP黄条按严格度豁免(不再被 !==L2 误杀)");
  const b06Pc = runPlanCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"95\"\ntier: L1\n---\n",
    "95-01-PLAN.md": mkPlan95("01", "a.mjs", ""),
    "95-02-PLAN.md": mkPlan95("02", "b.mjs", ""),
    "95-01-PLAN-CHECK.md": PC95_01,
  }, ["--plan-check", ".planning/95-01-PLAN.md"]);
  eqN(b06Pc.code === 0 && !b06Pc.out.includes("[REVIEW-CONVERGENCE]"), true, "38R1-b06-2 --plan-check STATE L1多票: 严格度豁免收敛门");

  // B-07 攻击形状: 多 PLAN 混合档取严格度最大值,消除文件名顺序依赖,非法值不放行降档
  eqN(`${resolveTier({}, [{ tier: "L1" }, { tier: "L3" }])}/${resolveTier({}, [{ tier: "L3" }, { tier: "L1" }])}`, "L3/L3", "38R1-b07-1a resolveTier 混合L1+L3两序皆取严格度最大L3");
  eqN(`${resolveTier({}, [{ tier: "L1" }, { tier: "L2" }])}/${resolveTier({}, [{ tier: "L2" }, { tier: "L1" }])}`, "L2/L2", "38R1-b07-1b resolveTier 混合L1+L2两序皆取严格度最大L2");
  eqN(`${resolveTier({}, [{ tier: "L9" }, { tier: "L1" }])}/${resolveTier({}, [{ tier: "L1" }, { tier: "L9" }])}`, "L3/L3", "38R1-b07-1c resolveTier 非法L9+合法L1两序皆fail-closed取L3(不放行降档)");
  const mixFiles = (t1, t2) => ({
    "STATE.md": "---\nstatus: completed\nactive_phase: \"96\"\n---\n",
    "96-CONTEXT.md": CTX96,
    "96-01-PLAN.md": `---\nphase: "96"\nplan: "01"\ntier: ${t1}\n---\n\n## T1\n`,
    "96-02-PLAN.md": `---\nphase: "96"\nplan: "02"\ntier: ${t2}\n---\n\n## T1\n`,
    "96-01-SUMMARY.md": "---\nphase: \"96\"\nplan: \"01\"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n\n## One-liner\n\n\u5939\u5177\n",
    "96-02-SUMMARY.md": "---\nphase: \"96\"\nplan: \"02\"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n\n## One-liner\n\n\u5939\u5177\n",
    "96-VERIFICATION.md": VER96,
  });
  const b07A = runT(mixFiles("L1", "L3"));
  const b07B = runT(mixFiles("L3", "L1"));
  eqN(msgs(b07A, "warnings").some((m) => m.includes("SHIP")) && msgs(b07B, "warnings").some((m) => m.includes("SHIP")), true, "38R1-b07-2 端到端多PLAN混合档两序一致: L1+L3与L3+L1皆按L3报SHIP黄(消除文件名顺序依赖)");

  // ---- 38-R2(I-024 B-03): phases/<dir>/ 双布局视野孪生(tier 升/降档、mining 缺来源判红、root 零漂移、双处并存判红) ----
  const runDualCli = (files, args) => {
    const d = mkdtempSync(join(tmpdir(), "mm-gsd-dual-"));
    const p = join(d, ".planning");
    mkdirSync(p, { recursive: true });
    writeFileSync(join(d, "a.mjs"), "export const a = 1;\n");
    writeFileSync(join(d, "b.mjs"), "export const b = 2;\n");
    writeFileSync(join(d, "test.js"), "console.log(\"ok\");\n");
    for (const [n, c] of Object.entries(files)) {
      const full = join(p, n);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, c);
    }
    const env = { ...process.env, GSD_TELEMETRY: "0", GSD_SANDBOX: "1", GSD_PROJECT_DIR: "", GIT_DIR: "no-such-git-dir" };
    let res;
    try { res = { code: 0, out: execFileSync(process.execPath, [checker, ...args], { cwd: d, encoding: "utf8", stdio: "pipe", env }) }; }
    catch (e) { res = { code: e.status ?? 1, out: String(e.stdout || "") + String(e.stderr || "") }; }
    rmSync(d, { recursive: true, force: true });
    return res;
  };
  // 方向一: phases/<dir>/ 下 tier 升档与降档全链生效(不再因 readPlanContract 只查 root 而返回 null)
  const dualUp = runDualCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"95\"\ntier: L2\n---\n",
    "phases/95-demo/95-01-PLAN.md": mkPlan95("01", "a.mjs", "\ntier: L3"),
    "phases/95-demo/95-02-PLAN.md": mkPlan95("02", "b.mjs", ""),
    "phases/95-demo/95-01-PLAN-CHECK.md": PC95_01,
  }, ["--plan-check", ".planning/phases/95-demo/95-01-PLAN.md"]);
  eqN(dualUp.code, 1, "38R2-dual-1a phases/ 布局 tier 升档 L2→L3: --plan-check 退出码非 0");
  eqN(dualUp.out.includes("[REVIEW-CONVERGENCE]"), true, "38R2-dual-1b phases/ 布局 tier 升档 L2→L3: 触发收敛门(frontmatter 不再失明)");
  const dualDown = runDualCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"95\"\ntier: L3\n---\n",
    "phases/95-demo/95-01-PLAN.md": mkPlan95("01", "a.mjs", "\ntier: L2"),
  }, ["--plan", ".planning/phases/95-demo/95-01-PLAN.md"]);
  eqN(dualDown.code, 1, "38R2-dual-2a phases/ 布局 tier 降档 L3→L2: --plan 退出码非 0");
  eqN(dualDown.out.includes("降档需改 STATE"), true, "38R2-dual-2b phases/ 布局 tier 降档 L3→L2: 报降档红");

  // 方向二: phases/<dir>/ 下 mining 缺来源判红(--plan 与 checkRequirementMiningAll 双入口)
  const plan94 = "---\nphase: \"94\"\nplan: \"01\"\ngoal: 夹具计划:验证 phases/ 下 mining 门\nrollback: 删掉夹具即可\nfiles_modified:\n  - a.mjs\ndepends_on: []\nwave: 1\n---\n\n# 94-01 PLAN\n\n### T1 改常量\n\n- **files**: a.mjs\n- **read_first**: a.mjs\n- **action**: 修改 a.mjs 常量并跑测试。\n- **verify**: node test.js\n- **fails_when**: 测试退出码非 0(输出无 ok)\n- **done**: 测试输出 ok\n- **covers**: REQ-9401\n";
  const ctx94NoSrc = "---\nphase: \"94\"\n---\n\n<mining>\n### REQ-9401 夹具需求\n- **真实需求**: 验证双布局\n- **谁消费**: 门禁脚本\n- **什么时候会废**: 布局合并后\n- **做完长什么样**: phases/ 下也能判红\n</mining>\n";
  const ctx94Ok = ctx94NoSrc.replace("</mining>", "- **来源**: 用户原话\n</mining>");
  const dualMining = runDualCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"94\"\n---\n",
    "phases/94-demo/94-CONTEXT.md": ctx94NoSrc,
    "phases/94-demo/94-01-PLAN.md": plan94,
  }, ["--plan", ".planning/phases/94-demo/94-01-PLAN.md"]);
  eqN(dualMining.code, 1, "38R2-dual-3a phases/ 布局 mining 缺来源: --plan 退出码非 0");
  eqN(dualMining.out.includes("缺 来源"), true, "38R2-dual-3b phases/ 布局 mining 缺来源: --plan 报缺来源");
  const mDir = mkdtempSync(join(tmpdir(), "mm-gsd-dual-mining-"));
  mkdirSync(join(mDir, ".planning", "phases", "94-demo"), { recursive: true });
  writeFileSync(join(mDir, ".planning", "phases", "94-demo", "94-CONTEXT.md"), ctx94NoSrc);
  writeFileSync(join(mDir, ".planning", "phases", "94-demo", "94-01-PLAN.md"), plan94);
  const mFails = [];
  const mPass = checkRequirementMiningAll({ root: mDir, report: { fail: (m) => mFails.push(m), pass: () => {} } });
  eqN(mPass, false, "38R2-dual-4a phases/ 布局 checkRequirementMiningAll 缺来源返回 false");
  eqN(mFails.some((m) => m.includes("缺 来源")), true, "38R2-dual-4b phases/ 布局 checkRequirementMiningAll 报缺来源");
  rmSync(mDir, { recursive: true, force: true });

  // 方向三: root 布局行为零漂移 + 双布局同票并存判红(Auto Decision)
  const rootOk = runDualCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"94\"\n---\n",
    "94-CONTEXT.md": ctx94Ok,
    "94-01-PLAN.md": plan94,
  }, ["--plan", ".planning/94-01-PLAN.md"]);
  eqN(rootOk.code, 0, "38R2-dual-5a root 布局完整 mining: --plan 退出码 0(零漂移)");
  const rDir = mkdtempSync(join(tmpdir(), "mm-gsd-root-mining-"));
  mkdirSync(join(rDir, ".planning"), { recursive: true });
  writeFileSync(join(rDir, ".planning", "94-CONTEXT.md"), ctx94Ok);
  writeFileSync(join(rDir, ".planning", "94-01-PLAN.md"), plan94);
  eqN(checkRequirementMiningAll({ root: rDir, report: { fail: () => {}, pass: () => {} } }), true, "38R2-dual-5b root 布局完整 mining: checkRequirementMiningAll 通过(零漂移)");
  rmSync(rDir, { recursive: true, force: true });

  const dualConflict = runDualCli({
    "STATE.md": "---\nstatus: planning\nactive_phase: \"95\"\n---\n",
    "95-01-PLAN.md": mkPlan95("01", "a.mjs", ""),
    "phases/95-demo/95-01-PLAN.md": mkPlan95("01", "a.mjs", ""),
  }, ["--plan", ".planning/95-01-PLAN.md"]);
  eqN(dualConflict.code, 1, "38R2-dual-6a 同票在 root 与 phases/ 并存: --plan 退出码非 0");
  eqN(dualConflict.out.includes("双布局并存"), true, "38R2-dual-6b 同票在 root 与 phases/ 并存: 报结构冲突(不做静默合并)");
}

/**
 * 人读 SPEC/TICKETS 三态引擎用例组(phase 40,REQ-83/84/85,D-09/D-11/D-12)。
 * 十一条孪生与 40-02 票面验收一一对应;夹具在 Temp 现写现跑现删。
 */
export function runSpecSyncCases({ eqN }) {
  const root = mkdtempSync(join(tmpdir(), "mm-gsd-spec-sync-"));
  const pl = join(root, ".planning");
  mkdirSync(pl, { recursive: true });
  const ctxPath = join(pl, "97-CONTEXT.md");
  const CTX97 = [
    "---", 'phase: "97"', "---", "",
    "<domain>", "夹具领域:给人读的 SPEC 应为七节。", "</domain>", "",
    "<decisions>", "### [D-01] reversible — 甲决策", "### [D-02] costly — 乙决策", "</decisions>", "",
    "<specifics>", "- 夹具", "</specifics>", "",
    "<deferred>", "- 不做外部同步", "- 不做每票一文件", "</deferred>", "",
    "<mining>", "### REQ-51 人读 SPEC",
    "- **真实需求**: 人读需求", "- **谁消费**: 团队", "- **什么时候会废**: 无人读时", "- **做完长什么样**: 七节齐全",
    "- **来源**: 用户原话「夹具」", "</mining>", "",
  ].join("\n");
  writeFileSync(ctxPath, CTX97, "utf8");
  writeFileSync(join(pl, "REQUIREMENTS.md"), "- REQ-51: 人读需求\n", "utf8");
  const mkPlan = (num, title, file, wave) => [
    "---", 'phase: "97"', `plan: "${num}"`, "goal: 夹具", "rollback: 删夹具即可",
    "files_modified:", `  - ${file}`, "depends_on: []", "cwd: .", `wave: ${wave}`, "---", "",
    `## T1 ${title}`, "",
    `- **files**: ${file}`, `- **action**: 改 ${file} 的运行`, "- **verify**: node test.js", "- **done**: 输出 ok",
  ].join("\n");
  writeFileSync(join(pl, "97-01-PLAN.md"), mkPlan("01", "第一张票", "a.mjs", 7), "utf8");
  writeFileSync(join(pl, "97-02-PLAN.md"), mkPlan("02", "第二张票", "b.mjs", 7), "utf8");
  const specPath = join(root, "docs", "specs", "97-fixture.md");
  const ticketsPath = join(pl, "97-TICKETS.md");
  const waveOf = (s) => Number((String(s).match(/^wave:\s*(\d+)$/m) ?? [])[1]);

  renderSpec({ root, phase: "97", slug: "fixture" });
  const c1 = checkSpec({ root, phase: "97" });
  eqN(c1.sections.ok && c1.sections.present.length === 7, true, "spec-1 render 后七节齐全(只读正文非空)");

  const edited = readFileSync(specPath, "utf8").replace("夹具领域:给人读的 SPEC 应为七节。", "被人改过的只读正文。");
  writeFileSync(specPath, edited, "utf8");
  eqN(checkSpec({ root, phase: "97" }).selfOk, false, "spec-2 只读区被改 → check selfOk=false(红)");

  eqN(renderSpec({ root, phase: "97", slug: "fixture" }).code, 2, "spec-3 self 不符时 render 拒写(exit 2)");

  const forced = renderSpec({ root, phase: "97", slug: "fixture", force: true });
  eqN(forced.code === 0 && forced.warnings.some((w) => w.includes("--force")), true, "spec-4 --force 覆盖成功且留 warn");

  writeFileSync(ctxPath, readFileSync(ctxPath, "utf8") + "\n<!-- 夹具追加 -->\n", "utf8");
  const stale = checkSpec({ root, phase: "97" });
  eqN(stale.srcOk === false && stale.notes.some((n) => n.includes("源已变")), true, "spec-5 源已变 → srcOk=false 且报黄(源已变)");
  renderSpec({ root, phase: "97", slug: "fixture" });   // 源变但 self 未变 → 允许重渲染

  writeFileSync(specPath, readFileSync(specPath, "utf8").replace(" [REQ-51]", ""), "utf8");
  const usBad = checkSpec({ root, phase: "97" });
  eqN(usBad.us.ok === false && usBad.us.missingReq.length > 0, true, "spec-6 US 缺 [REQ-N] → us 判红");
  renderSpec({ root, phase: "97", slug: "fixture", force: true });

  writeFileSync(specPath, readFileSync(specPath, "utf8").replace("[REQ-51]", "[REQ-999999]"), "utf8");
  const reqBad = checkSpec({ root, phase: "97" });
  eqN(reqBad.reqs.ok === false && reqBad.reqs.unknown.includes("REQ-999999"), true, "spec-7 US 引用未知 REQ → reqs 判红");
  renderSpec({ root, phase: "97", slug: "fixture", force: true });

  // ---- 阻塞边回写 + 全 phase wave 重推(单票重推不够:97-01 的错 wave 也必须被改回) ----
  renderTickets({ root, phase: "97" });
  const lines = readFileSync(ticketsPath, "utf8").split(/\r?\n/);
  const withHuman = [];
  let inT1 = false;
  for (const line of lines) {
    withHuman.push(line);
    if (line.startsWith("## 97-01 ")) inT1 = true;
    else if (line.startsWith("## 97-02 ")) inT1 = false;
    if (inT1 && /^- \*\*阻塞边\*\*: 无$/.test(line)) withHuman.push("", "- 人注:保留我", "- [x] 已确认");
  }
  let inT2 = false;
  const withEdge = [];
  for (const line of withHuman) {
    if (line.startsWith("## 97-02 ")) inT2 = true;
    if (inT2 && /^- \*\*阻塞边\*\*: 无$/.test(line)) { withEdge.push("- **阻塞边**: 97-01"); continue; }
    withEdge.push(line);
  }
  writeFileSync(ticketsPath, withEdge.join("\n"), "utf8");
  const imp = importTickets({ root, phase: "97" });
  const plan1 = readFileSync(join(pl, "97-01-PLAN.md"), "utf8");
  const plan2 = readFileSync(join(pl, "97-02-PLAN.md"), "utf8");
  eqN(imp.code === 0 && /depends_on: \[97-01\]/.test(plan2) && waveOf(plan1) === 1 && waveOf(plan2) === 2, true, "spec-8 阻塞边回写 PLAN depends_on 且全 phase 重推 wave(97-01 的错 wave 被改回)");

  const t9 = readFileSync(ticketsPath, "utf8");
  eqN(t9.includes("人注:保留我") && t9.includes("- [x] 已确认"), true, "spec-9 import 后 TICKETS 人注/勾选保留");

  rmSync(join(pl, "97-01-PLAN.md.bak-mmgsd"), { force: true });
  rmSync(join(pl, "97-02-PLAN.md.bak-mmgsd"), { force: true });
  writeFileSync(ticketsPath, readFileSync(ticketsPath, "utf8").replace("- **阻塞边**: 97-01", "- **阻塞边**: 无"), "utf8");
  const dry = importTickets({ root, phase: "97", dryRun: true });
  const dryListed = dry.notes.join(" ").includes("将回写");
  const noBakYet = !existsSync(join(pl, "97-02-PLAN.md.bak-mmgsd"));
  const real = importTickets({ root, phase: "97" });
  const realBak = existsSync(join(pl, "97-02-PLAN.md.bak-mmgsd"));
  eqN(dryListed && noBakYet && real.code === 0 && realBak, true, "spec-10 dry-run 列影响面且零写盘;真 import 落 .bak-mmgsd 备份");

  // import 无副作用探针(R-16 先例):空目录 import 后不产文件、不执行 main
  const MODULE_PATH = fileURLToPath(new URL("./spec-sync.mjs", import.meta.url));
  const marker = "SPEC_SYNC_IMPORT_OK";
  const emptyDir = mkdtempSync(join(tmpdir(), "mm-gsd-spec-sync-empty-"));
  const code = `await import(${JSON.stringify(pathToFileURL(MODULE_PATH).href)});\nprocess.stdout.write(${JSON.stringify(marker)});`;
  const probe = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: emptyDir, encoding: "utf8" });
  const left = readdirSync(emptyDir);
  rmSync(emptyDir, { recursive: true, force: true });
  eqN(probe.status === 0 && probe.stdout === marker && probe.stderr === "" && left.length === 0, true, "spec-11 import 无副作用(不执行 main、不产文件)");

  // ---- G-40-3:import 写盘前必须有 render 同款 self 守卫 ----
  // 以前 import 没有这道守卫:人改 TICKETS 只读区 → dry-run 不报 → import 静默覆盖 →
  // 改动消失、无 warn → 此后 check 与 plan-check 全绿(人以为自己改的还在)。
  rmSync(join(pl, "97-01-PLAN.md.bak-mmgsd"), { force: true });   // 清掉上一步留下的备份:
  rmSync(join(pl, "97-02-PLAN.md.bak-mmgsd"), { force: true });   // 「零写盘」要看的是本次有没有新写
  const editTicket = (text, id, fn) => {
    let cur = null;
    return text.split(/\r?\n/).map((l) => {
      const h = l.match(/^##\s+(\S+)/);
      if (h) cur = h[1];
      return cur === id ? fn(l) : l;
    }).join("\n");
  };
  const tBefore = readFileSync(ticketsPath, "utf8");
  const p1Before = readFileSync(join(pl, "97-01-PLAN.md"), "utf8");
  const p2Before = readFileSync(join(pl, "97-02-PLAN.md"), "utf8");
  // 只动 97-02 那一票:只读区(完成判据)改一字 + 阻塞边改成真依赖(造出真有影响面的输入,
  // 否则「无变化」分支会提前返回,测不到守卫)。
  const tampered = editTicket(
    editTicket(tBefore, "97-02", (l) => l.replace(/^- \*\*完成\*\*:.*$/, "- **完成**: 被人改过的完成判据")),
    "97-02", (l) => l.replace(/^- \*\*阻塞边\*\*:.*$/, "- **阻塞边**: 97-01"));
  writeFileSync(ticketsPath, tampered, "utf8");
  const guard = importTickets({ root, phase: "97" });
  const guardDry = importTickets({ root, phase: "97", dryRun: true });
  const tAfter = readFileSync(ticketsPath, "utf8");
  const plansSame = readFileSync(join(pl, "97-01-PLAN.md"), "utf8") === p1Before
    && readFileSync(join(pl, "97-02-PLAN.md"), "utf8") === p2Before;
  const noBak = !existsSync(join(pl, "97-01-PLAN.md.bak-mmgsd")) && !existsSync(join(pl, "97-02-PLAN.md.bak-mmgsd"));
  const guardMsg = (guard.notes ?? []).join(" ");
  const forcedImp = importTickets({ root, phase: "97", force: true });
  const forcedWarn = (forcedImp.warnings ?? []).some((w) => w.includes("--force"));
  eqN([guard.code, guardDry.code, tAfter === tampered, plansSame, noBak, guardMsg.includes("拒绝"), forcedImp.code === 0, forcedWarn].join(","),
    "2,2,true,true,true,true,true,true",
    "spec-12 import 遇 TICKETS 只读区被人改 → 拒写(dry-run 与真 import 都拒)、零写盘零丢失;--force 才覆盖并 warn");

  // ---- US 文案精度:字段自带句号不连写成「。,」;「以便」后接「以便看到<做完长什么样>」 ----
  // 单独造 phase 96 夹具:mining 字段一律以「。」结尾(真实仓的字段就是这样)——
  // 用 phase 97 的夹具测不出毛病(它的字段没有句号),断言会没有鉴别力。
  const CTX96 = [
    "---", 'phase: "96"', "---", "",
    "<domain>", "夹具领域:人读 US 的措辞。", "</domain>", "",
    "<decisions>", "### [D-01] reversible — 甲决策", "</decisions>", "",
    "<specifics>", "- 夹具", "</specifics>", "",
    "<deferred>", "- 不做外部同步", "</deferred>", "",
    "<mining>", "### REQ-61 人读 US 措辞",
    "- **真实需求**: 人读需求。", "- **谁消费**: 团队。", "- **什么时候会废**: 无人读时。", "- **做完长什么样**: 七节齐全。",
    "- **来源**: 用户原话「夹具」", "</mining>", "",
  ].join("\n");
  writeFileSync(join(pl, "96-CONTEXT.md"), CTX96, "utf8");
  renderSpec({ root, phase: "96", slug: "us-fixture" });
  const us96 = readFileSync(join(root, "docs", "specs", "96-us-fixture.md"), "utf8");
  const usBody96 = us96.split("## User Stories")[1]?.split("\n## ")[0] ?? "";
  eqN([/。，|。,/.test(usBody96), usBody96.includes("以便看到"), /以便(?!看到)/.test(usBody96)].join(","), "false,true,false",
    "spec-13 US 行:字段尾部句号不连写成「。,」,且「以便」子句是「以便看到<做完长什么样>」");

  rmSync(root, { recursive: true, force: true });
}

/**
 * spec 契约门用例组(phase 40,40-05):六门判据 + 声明式生效边界 + 挂载点 + 进程级 E2E。
 * 十五条断言与票面验收一一对应(九条门 + 四条 E2E + --json 可解析 + 保留区空绿);
 * 夹具在 Temp 现写现跑现删。
 */
export function runSpecGateCases(st) {
  const { eqN } = st;
  const checker = fileURLToPath(new URL("../scripts/gsd-state-check.mjs", import.meta.url));
  const has = (arr, s) => (arr ?? []).some((m) => String(m).includes(s));
  const CTX93 = [
    "---", 'phase: "93"', "---", "",
    "<domain>", "夹具领域:人读 SPEC 与 TICKETS 的门。", "</domain>", "",
    "<decisions>", "### [D-01] reversible — 甲决策", "</decisions>", "",
    "<specifics>", "- 夹具", "</specifics>", "",
    "<deferred>", "- 不做外部同步", "</deferred>", "",
    "<mining>", "### REQ-51 人读 SPEC",
    "- **真实需求**: 人读需求", "- **谁消费**: 团队", "- **什么时候会废**: 无人读时", "- **做完长什么样**: 七节齐全",
    "- **来源**: 用户原话「夹具」", "</mining>", "",
  ].join("\n");
  const mkPlan93 = (num, title, file, wave) => [
    "---", 'phase: "93"', `plan: "${num}"`, "goal: 夹具", "rollback: 删夹具即可",
    "files_modified:", `  - ${file}`, "depends_on: []", "cwd: .", `wave: ${wave}`, "---", "",
    `## T1 ${title}`, "",
    `- **files**: ${file}`, `- **action**: 改 ${file} 的运行`, "- **verify**: node test.js", "- **done**: 输出 ok",
  ].join("\n");

  // 两个夹具根:bare 只有源工件(无 SPEC/TICKETS),full 多渲染出来的两份人读件。
  const bare = mkdtempSync(join(tmpdir(), "mm-gsd-spec-gates-bare-"));
  const full = mkdtempSync(join(tmpdir(), "mm-gsd-spec-gates-full-"));
  for (const root of [bare, full]) {
    const pl = join(root, ".planning");
    mkdirSync(pl, { recursive: true });
    writeFileSync(join(pl, "93-CONTEXT.md"), CTX93, "utf8");
    writeFileSync(join(pl, "REQUIREMENTS.md"), "- REQ-51: 人读需求\n", "utf8");
    writeFileSync(join(pl, "93-01-PLAN.md"), mkPlan93("01", "第一张票", "a.mjs", 1), "utf8");
    writeFileSync(join(pl, "93-02-PLAN.md"), mkPlan93("02", "第二张票", "b.mjs", 2), "utf8");
  }
  renderSpec({ root: full, phase: "93", slug: "fixture" });
  renderTickets({ root: full, phase: "93" });
  const gates = (root, tier) => checkSpecGates({ root, phase: "93", tier, declared: true });
  const specPath = join(full, "docs", "specs", "93-fixture.md");
  const specOrig = readFileSync(specPath, "utf8");
  const ctxPath = join(full, ".planning", "93-CONTEXT.md");
  const ctxOrig = readFileSync(ctxPath, "utf8");
  const plan2Path = join(full, ".planning", "93-02-PLAN.md");
  const plan2Orig = readFileSync(plan2Path, "utf8");

  // 门①:L3 必须产 SPEC;门②:L2/L3 必须产 TICKETS,L1 两者都不要求。
  const gL3 = gates(bare, "L3");
  eqN(has(gL3.problems, "缺 SPEC"), true, "spg-1 门①:L3 缺 SPEC → 判红");
  const gL2 = gates(bare, "L2");
  eqN([has(gL2.problems, "缺 TICKETS"), has(gL2.problems, "缺 SPEC")].join(","), "true,false", "spg-2 门②:L2 缺 TICKETS → 判红,且 L2 不要求 SPEC");
  const gL1 = gates(bare, "L1");
  eqN([gL1.problems.length, gL1.warnings.length, gL1.infos.length].join(","), "0,0,0", "spg-3 档位矩阵:L1 零工件 → 零判定零输出");

  // 门③:只读正文为空 → 判红(保留区另算,见 spg-15)。
  writeFileSync(specPath, specOrig.replace("夹具领域:人读 SPEC 与 TICKETS 的门。", ""), "utf8");
  eqN(has(gates(full, "L3").problems, "只读正文为空"), true, "spg-4 门③:只读正文为空 → 判红");
  writeFileSync(specPath, specOrig, "utf8");

  // 门③的另一分支:**删掉一节标题**(不是清空正文)→ 也要判红。
  // 这条分支此前零覆盖(spg-4 只测「正文为空」)—— 判据里 missing 那一支没被走过,
  // 正是「缺节」这条路径可能悄悄坏掉而没人发现的形状(与 issue #6/#7/#8 同型:门看起来在跑)。
  writeFileSync(specPath, specOrig.replace(/## Out of Scope\n[\s\S]*?(?=\n## )/, ""), "utf8");
  const missGate = gates(full, "L3");
  eqN(has(missGate.problems, "缺节"), true, "spg-18 门③:删掉一节标题 → 判红(缺节分支专属红样例)");
  eqN(has(missGate.problems, "Out of Scope"), true, "spg-18b 缺节提示指名是哪一节(让人能直接定位,不必自己数节)");
  writeFileSync(specPath, specOrig, "utf8");
  eqN(gates(full, "L3").problems.length, 0, "spg-18c 还原后零问题(红样例不残留状态)");

  // 门④:US 缺 [REQ-N] / 引用不存在的 REQ → 判红。
  writeFileSync(specPath, specOrig.replace(" [REQ-51]", ""), "utf8");
  eqN(has(gates(full, "L3").problems, "缺 [REQ-N]"), true, "spg-5 门④:US 行缺 [REQ-N] → 判红");
  writeFileSync(specPath, specOrig, "utf8");
  writeFileSync(specPath, specOrig.replace("[REQ-51]", "[REQ-999]"), "utf8");
  eqN(has(gates(full, "L3").problems, "REQ-999"), true, "spg-6 门④:引用不存在的 REQ → 判红");
  writeFileSync(specPath, specOrig, "utf8");

  // 门⑤:渲染区被人改 = 红;源已变 = 黄(不是红)。
  writeFileSync(specPath, specOrig.replace("夹具领域:人读 SPEC 与 TICKETS 的门。", "被人改过的只读正文。"), "utf8");
  eqN(has(gates(full, "L3").problems, "被人改"), true, "spg-7 门⑤:只读渲染区被人改 → 判红");
  writeFileSync(specPath, specOrig, "utf8");
  writeFileSync(ctxPath, ctxOrig + "\n<!-- 夹具追加 -->\n", "utf8");
  const gStale = gates(full, "L3");
  eqN([gStale.problems.length, has(gStale.warnings, "源工件已变")].join(","), "0,true", "spg-8 门⑤:源已变 → 黄(警告)不判红");
  writeFileSync(ctxPath, ctxOrig, "utf8");

  // 门⑤ 精度:逐节比对要指名被改的是哪一节(只说「被人改」= 让人自己翻源码找)。
  writeFileSync(specPath, specOrig.replace("夹具领域:人读 SPEC 与 TICKETS 的门。", "被人改过的只读正文。"), "utf8");
  const namedGates = gates(full, "L3");
  const namedRes = checkSpec({ root: full, phase: "93" });
  eqN([has(namedGates.problems, "Problem"), (namedRes.sections.changed ?? []).join(",")].join(","), "true,Problem",
    "spg-17 门⑤:提示指名被改的只读节(Problem),不只说「被人改」");
  writeFileSync(specPath, specOrig, "utf8");

  // 门⑥:TICKETS 票集合与 PLAN 票集合按集合比(不硬编码数量)。
  rmSync(plan2Path);
  eqN(has(gates(full, "L3").problems, "票集合"), true, "spg-9 门⑥:TICKETS 票集合与 PLAN 不对应 → 判红");
  writeFileSync(plan2Path, plan2Orig, "utf8");

  // 保留区(Testing Decisions/Further Notes)允许为空 → 零问题。
  const sectionBody = (text, heading) => {
    const i = text.indexOf("## " + heading);
    if (i < 0) return null;
    const rest = text.slice(i + 3 + heading.length);
    const next = rest.indexOf("\n## ");
    return (next < 0 ? rest : rest.slice(0, next)).trim();
  };
  const reserveEmpty = sectionBody(specOrig, "Testing Decisions（接缝）") === "" && sectionBody(specOrig, "Further Notes") === "";
  eqN([reserveEmpty, gates(full, "L3").problems.length].join(","), "true,0", "spg-15 保留区为空 → 零问题(只读区空才红)");

  // G-40-2:REQ 落 baseline 行后,`spec check` 与机器门必须同口径。
  // 存在性 = 该 REQ 在 REQUIREMENTS.md 里出现过;baseline 是**核销口径**(已交付),不是「不存在」。
  // 以前 checkSpec 用 reqIdsFromText(baseline 过滤)判存在 → REQ-83/84/85 一落 baseline 就假红「未知 REQ」。
  const reqFile93 = join(full, ".planning", "REQUIREMENTS.md");
  const reqOrig93 = readFileSync(reqFile93, "utf8");
  writeFileSync(reqFile93, "- REQ-51(baseline,1.0): 人读需求\n", "utf8");
  const baseChk = checkSpec({ root: full, phase: "93" });
  const baseGates = gates(full, "L3");
  eqN([baseChk.reqs.ok, baseChk.reqs.unknown.length, has(baseGates.problems, "REQ-51")].join(","), "true,0,false",
    "spg-16 REQ 落 baseline 行 → spec check 与机器门同口径(不假红「未知 REQ」)");
  writeFileSync(reqFile93, reqOrig93, "utf8");

  // ---- 进程级 E2E:真跑检查器,断接线错误(单元全绿但线没接上也看不见) ----
  const mkProj = (files) => {
    const d = mkdtempSync(join(tmpdir(), "mm-gsd-spec-e2e-"));
    const p = join(d, ".planning");
    mkdirSync(p, { recursive: true });
    for (const [n, c] of Object.entries(files)) writeFileSync(join(p, n), c, "utf8");
    writeFileSync(join(d, "a.mjs"), "export const a = 1;\n", "utf8");
    writeFileSync(join(d, "b.mjs"), "export const b = 2;\n", "utf8");
    writeFileSync(join(d, "test.js"), "console.log(\"ok\");\n", "utf8");
    return d;
  };
  const runChecker = (dir, args) => {
    const env = { ...process.env, GSD_TELEMETRY: "0", GSD_SANDBOX: "1", GSD_PROJECT_DIR: "", GIT_DIR: "no-such-git-dir" };
    try { return { code: 0, out: execFileSync(process.execPath, [checker, ...args], { cwd: dir, encoding: "utf8", stdio: "pipe", env }) }; }
    catch (e) { return { code: e.status ?? 1, out: String(e.stdout || ""), err: String(e.stderr || "") }; }
  };
  const plan40 = (num, file, tierLine = "") => `---\nphase: "40"\nplan: "${num}"\ngoal: 夹具计划:验证 spec 契约门\nrollback: 删掉夹具即可\nfiles_modified:\n  - ${file}\ndepends_on: []\ncwd: .\nwave: 1${tierLine}\n---\n\n# 40-${num} PLAN\n\n### T1 改常量\n\n- **files**: ${file}\n- **read_first**: ${file}\n- **action**: 修改 ${file} 常量并跑测试。\n- **verify**: node test.js\n- **fails_when**: 测试退出码非 0(输出无 ok)\n- **done**: 测试输出 ok\n`;
  const PC40 = "---\nstatus: passed\nplan: \"40-01\"\nblockers: 0\nwarnings: 0\n---\n";
  const CONV40 = "---\nphase: \"40\"\nround: 1\nnew_judgment: 0\nopen_judgment: 0\nstatus: passed\n---\n\n# 40 收敛\n";
  const dirs = [];
  try {
    // E2E-A:声明采用 + L3 缺 SPEC → --plan-check exit 1 且含 spec 门消息;同 phase 两票只报一次(phase 级去重)。
    const a = mkProj({
      "STATE.md": "---\nstatus: planning\nactive_phase: \"40\"\nspec_contract: \"40\"\n---\n",
      "40-01-PLAN.md": plan40("01", "a.mjs", "\ntier: L1"),
      "40-02-PLAN.md": plan40("02", "b.mjs", "\ntier: L3"),
      "40-REVIEW-CONVERGENCE.md": CONV40,
    });
    dirs.push(a);
    const ra = runChecker(a, ["--plan-check", ".planning/40-01-PLAN.md", ".planning/40-02-PLAN.md"]);
    eqN([ra.code, ra.out.includes("[spec]"), (ra.out.match(/缺 SPEC/g) || []).length].join(","), "1,true,1", "spg-e2e-a --plan-check:L3 缺 SPEC → exit 1 且含 spec 门消息(混合档取 L3,phase 级只报一次)");

    // E2E-B:L1 零工件 → exit 0(门①② 只在 L2/L3 生效)。
    const b = mkProj({
      "STATE.md": "---\nstatus: planning\nactive_phase: \"40\"\ntier: L1\nspec_contract: \"40\"\n---\n",
      "40-01-PLAN.md": plan40("01", "a.mjs"),
      "40-01-PLAN-CHECK.md": PC40,
    });
    dirs.push(b);
    const rb = runChecker(b, ["--plan-check", ".planning/40-01-PLAN.md"]);
    eqN([rb.code, rb.out.includes("[spec]")].join(","), "0,false", "spg-e2e-b --plan-check:L1 零工件 → exit 0 且不产 spec 门消息");

    // E2E-C:未声明 spec_contract → 零判定零输出(不按 phase 号触发)。
    const c = mkProj({
      "STATE.md": "---\nstatus: planning\nactive_phase: \"40\"\n---\n",
      "40-01-PLAN.md": plan40("01", "a.mjs"),
      "40-01-PLAN-CHECK.md": PC40,
    });
    dirs.push(c);
    const rc = runChecker(c, ["--plan-check", ".planning/40-01-PLAN.md"]);
    eqN([rc.code, rc.out.includes("[spec]")].join(","), "0,false", "spg-e2e-c 未声明 spec_contract → 零判定零输出");

    // E2E-D:--plan 不触发 spec 门(首张 PLAN 落盘时 TICKETS 还没渲染,挂上去会恒红)。
    const d = mkProj({
      "STATE.md": "---\nstatus: planning\nactive_phase: \"40\"\nspec_contract: \"40\"\n---\n",
      "40-01-PLAN.md": plan40("01", "a.mjs"),
    });
    dirs.push(d);
    const rd = runChecker(d, ["--plan", ".planning/40-01-PLAN.md"]);
    eqN([rd.code, rd.out.includes("[spec]")].join(","), "0,false", "spg-e2e-d --plan 不触发 spec 门(不因缺 SPEC 判红)");

    // E2E-E(G-40-1):「源已变 = 黄」在 --plan-check 挂载点上崩过(TypeError:w is not a function),
    // 且崩在汇总输出之前 → 整份报告只剩 stack trace。断言:不崩、exit 0、报告完整(含黄条与 plan-ready 结论)。
    const CTX40 = [
      "---", 'phase: "40"', "---", "",
      "<domain>", "夹具领域:人读 SPEC 与 TICKETS 的门。", "</domain>", "",
      "<decisions>", "### [D-01] reversible — 甲决策", "</decisions>", "",
      "<specifics>", "- 夹具", "</specifics>", "",
      "<deferred>", "- 不做外部同步", "</deferred>", "",
      "<mining>", "### REQ-51 人读 SPEC",
      "- **真实需求**: 人读需求", "- **谁消费**: 团队", "- **什么时候会废**: 无人读时", "- **做完长什么样**: 七节齐全",
      "- **来源**: 用户原话「夹具」", "</mining>", "",
    ].join("\n");
    const plan40cover = `---\nphase: "40"\nplan: "01"\ngoal: 夹具计划:验证 spec 契约门\nrollback: 删掉夹具即可\nfiles_modified:\n  - a.mjs\ndepends_on: []\ncwd: .\nwave: 1\n---\n\n# 40-01 PLAN\n\n### T1 改常量\n\n- **files**: a.mjs\n- **read_first**: a.mjs\n- **covers**: D-01, REQ-51\n- **action**: 修改 a.mjs 常量并跑测试(D-01 夹具决策)。\n- **verify**: node a.mjs\n- **fails_when**: 测试退出码非 0\n- **done**: 测试输出 ok\n`;
    const ee = mkProj({
      "STATE.md": "---\nstatus: planning\nactive_phase: \"40\"\ntier: L3\nspec_contract: \"40\"\n---\n",
      "40-CONTEXT.md": CTX40,
      "REQUIREMENTS.md": "- REQ-51: 人读需求\n",
      "40-01-PLAN.md": plan40cover,
      "40-01-PLAN-CHECK.md": PC40,
    });
    dirs.push(ee);
    renderSpec({ root: ee, phase: "40", slug: "fixture" });
    renderTickets({ root: ee, phase: "40" });
    // 改 CONTEXT 一处 = 源工件变了(SRC 指纹 stale → 门⑤ 黄)。mtime 压回 PLAN 之前:
    // 本用例只测「黄路径」,不让漂移门(工件早于 CONTEXT)这条无关红线把它盖住。
    const ctxE = join(ee, ".planning", "40-CONTEXT.md");
    appendFileSync(ctxE, "\n<!-- 夹具追加:源工件改了 -->\n");
    const oldE = new Date(Date.now() - 200000);
    utimesSync(ctxE, oldE, oldE);
    const re = runChecker(ee, ["--plan-check", ".planning/40-01-PLAN.md"]);
    eqN([re.code, re.out.includes("源工件改了"), re.out.includes("=== mm-gsd 计划门禁"), re.out.includes("可以开工"), !(re.err ?? "").includes("TypeError")].join(","),
      "0,true,true,true,true",
      "spg-e2e-e --plan-check 走「源已变(黄)」路径:不崩、exit 0、报告完整(含「源工件改了」与 plan-ready 结论)");

    // --json:机读输出保持可解析,spec 结果并入 errors 数组(infos 不进 --json)。
    const j = mkProj({
      "STATE.md": "---\nstatus: executing\nactive_phase: \"40\"\nspec_contract: \"40\"\n---\n",
      "40-01-PLAN.md": plan40("01", "a.mjs"),
      "40-02-PLAN.md": plan40("02", "b.mjs"),
      "40-01-SUMMARY.md": "---\nphase: \"40\"\nstatus: complete\ncommits: 1\nduration: 35m\n---\n\n## One-liner\n\n夹具\n",
    });
    dirs.push(j);
    const rj = runChecker(j, ["--json"]);
    let parsed = null;
    try { parsed = JSON.parse(rj.out); } catch { parsed = null; }
    eqN([!!parsed, (parsed?.errors ?? []).some((e) => String(e.message ?? "").includes("[spec]"))].join(","), "true,true", "spg-json --json 输出可解析且 spec 结果并入 errors 数组");
  } finally {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
    rmSync(bare, { recursive: true, force: true });
    rmSync(full, { recursive: true, force: true });
  }
}
