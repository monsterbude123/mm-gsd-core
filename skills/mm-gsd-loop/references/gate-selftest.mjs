// 门禁自测 —— 独立成文件,不塞进 gsd-state-check.mjs(自测是"门禁对自己的检查",不是"对项目的检查";混在一起行数很快顶破 700 上限)。跟 template-gates.mjs 一个套路:按需 import,主文件不胖。
// 为什么必须有:GitHub #6/#7/#8 三条都是"门禁看起来在跑、实际判错"(VAGUE_FILE 的 N\/A 无左右断言 /
// depends_on 只认半角括号 / derived 只判 SHIP 文件存在不读 status)—— 不是崩溃,是安静地给错答案。

import { validateVerification, validateCriteriaWiring } from "./verification-gates.mjs";
import { VAGUE_FILE, DEP_RE } from "./state-derive.mjs";   // REQ-69:被测正则 import 唯一定义,不再吃主脚本注入
import { mmGsdVersion, splitByVersion } from "./version.mjs";
import { runContractCases } from "./selftest-contracts.mjs";
import { runPlanGateCases } from "./selftest-plan-gates.mjs";
import { runAntiFalseGreenCases } from "./selftest-antifalsegreen.mjs";
import { runToolchainCases } from "./selftest-toolchain.mjs";
import { runIntegrationCases } from "./selftest-integrations.mjs";
import { runHookCoverageCases } from "./selftest-hook-coverage.mjs";
import { mkAssert, runSpecSyncCases, runSpecGateCases } from "./selftest-suite.mjs";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CHECKER = fileURLToPath(new URL("../scripts/gsd-state-check.mjs", import.meta.url));

/** 跑一遍自测,返回失败条数 */
// 断言总数基线(phase 30 T3;38-R1 +22;39-R1 +27;38-R2 +12 双布局孪生断言;40-02 +11 SPEC/TICKETS 三态孪生;40-05 +15 spec 契约门孪生;40-R1 +3 三条缺口回归断言;40-R2 +2 US 文案与门⑤ 指名断言;41-01 +2 stage/commit 对 gitignore 路径跳过断言;41-02 +7 sequencing 阶段序门断言;ISSUE-009 +5 人工项中文标题孪生;I-031/032/033/034 +19 hook 覆盖单源断言;I-029 +7(I-029① 缺节红样例 3 条 + I-029② stage/commit 假成功 4 条);I-035 +8 deferred 认领未摘除 F17 断言;I-038/040/041 +10 阶段判据连线门孪生;I-039 +3 缺 frontmatter 端到端;42-02 +36 遥测实例身份与三个数(派生函数 13 + hook 五个新键 7 + 实例归并/三个数 16);42-03 +26 复用纪律判红(观测档违规 4 + 白名单① 3 + 白名单② 3 + 白名单③ 3 + 推断档 3 + 不可得 2 + 团队形状 2 + cwd 分组 1 + 端到端退出码 4 + 红项文本指名 1))):与 --selfcheck 的总断言数一致;有意增删断言时人工 bump。
const SELFTEST_CASES_TOTAL = 734;  // 42-06 再补 2 条(刷新源=已安装技能 / install+update 三处都刷)  // 42-06 补 2 条(入口的公共区 hook 刷新按 manifest 走)

export function runSelfTest(splitDeps) {
  const { eq, eqN, eqArr, st } = mkAssert();
  // 自测必须声明自己的沙箱身份(26-06 / D-11 / REQ-39):自测故意造的失败写进共享遥测文件,
  // 会让 observe 的诊断排行被自己的噪声淹没 —— 实测 1488 条门禁失败里 1303 条(87.6%)来自这里。
  // 声明式标记:由跑沙箱的一方声明,不猜路径(gsd-state-check.mjs:44-48 的既定语义)。
  const SELFTEST_TMP = mkdtempSync(join(tmpdir(), "mm-gsd-selftest-"));
  const SELFTEST_TELEMETRY = join(SELFTEST_TMP, "telemetry.jsonl");
  const ENV_BACKUP = { GSD_SANDBOX: process.env.GSD_SANDBOX, GSD_TELEMETRY: process.env.GSD_TELEMETRY, GSD_TELEMETRY_PATH: process.env.GSD_TELEMETRY_PATH };
  process.env.GSD_SANDBOX = "1";
  process.env.GSD_TELEMETRY_PATH = SELFTEST_TELEMETRY;
  // 第三个不可省:用户环境里若已 export GSD_TELEMETRY=0(本仓教用户这么设),
  // 子进程的 TELEMETRY 会是 false → 压根不写文件 → 下面「临时文件非空」恒红。
  process.env.GSD_TELEMETRY = "1";
  console.log("\n=== mm-gsd 门禁自测 ===");
  // N\/A 要左右断言:\b 挡不住 admin/auth —— n 是词字符、/ 不是,边界本就存在
  eq(VAGUE_FILE, "src/app/[locale]/admin/admin.css", false, "admin 路径不该被判模糊");
  eq(VAGUE_FILE, "messages/en/adminConsole.json", false, "adminConsole 不该被判模糊");
  eq(VAGUE_FILE, "config/N/A", true, "N/A 本身是模糊写法");
  eq(VAGUE_FILE, "docs/等等.md", true, "等等是模糊写法");
  eq(VAGUE_FILE, "src/app/相关.tsx", true, "相关是模糊写法");
  eq(VAGUE_FILE, "src/a/b/N/Ax.ts", false, "N/Ax 不是 N/A");
  // depends_on 的括号必须认全角:U+FF08/FF09 是中文 STATE.md 的实际写法
  eq(DEP_RE, "02 — 面板 (depends_on: 01)", true, "半角括号依赖");
  eq(DEP_RE, "02 — 面板 （depends_on: 01）", true, "全角括号依赖");
  eq(DEP_RE, "02 — 面板（depends_on：01, 03）", true, "全角括号 + 全角冒号 + 多依赖");
  eq(DEP_RE, "02 — 面板", false, "无依赖不该误匹配");
  // 「无」是"没有依赖",不是依赖了一个叫"无"的 phase —— #7 修完后连带暴露的
  eqArr(splitDeps("无"), [], "depends_on: 无 应解析为空依赖");
  eqArr(splitDeps("无依赖"), [], "depends_on: 无依赖 应解析为空依赖");
  eqArr(splitDeps("none"), [], "depends_on: none 应解析为空依赖");
  eqArr(splitDeps("01, 03"), ["01", "03"], "多依赖应拆分");
  // 验收结论一致性闸:一条证明会红,一条证明不误伤。小节标题逐字抄自 templates/verification.md(含括号后缀):第一版写的是裸标题,自测永远绿而真实报告永远不触发。
  const HUMAN_H = "## Human Verification Required(机器验不了,恒发不省略)";
  const vt = (status, rows, human, extra = "", heading = HUMAN_H) => {
    const v = rows.filter((r) => r.startsWith("✓")).length;
    const doc = `---\nstatus: ${status}\nscore: ${v}/${rows.length}\n---\n\n## Observable Truths\n\n| # | Truth | 状态 | 证据 |\n|---|---|---|---|\n`
      + rows.map((r, i) => `| T${i + 1} | 导出 CSV | ${r} | 证据 ${i + 1} |`).join("\n")
      + `\n${extra}\n${heading}\n\n${human}\n`;
    return validateVerification(doc, status).filter((i) => i.level !== "warn").length;
  };
  eqN(vt("passed", ["✓ VERIFIED", "✗ FAILED"], "None"), 1, "正文有 FAILED 却写 passed 应判红");
  eqN(vt("passed", ["✓ VERIFIED", "✓ VERIFIED"], "None"), 0, "全 VERIFIED + 无人工项不应误伤");
  // 下面四条用「闸作者模板之外」的输入(2026-10-20 教训):第一版 fixture 照模板写,模板与闸互不兼容永远暴露不出来。
  // 共享输入显式传递(断言工具与被测解析器/正则/夹具 —— 拆出模块不自建、不重读)
  const t = { eq, eqN, eqArr };
  const x = { CHECKER, vt };
  { // phase 30 T2:本段搬入 runContractCases(见 runContractCases 所在模块);顺序保持,总数不变
    runContractCases(t, x);
  }
  { // I-038/I-040/I-041(#46/#47/#49,2026-12-05):阶段判据连线门 validateCriteriaWiring 的
    // 红绿孪生 —— 同一事故(open-ai-canvas phase 01 判据逃逸)三个侧面的最小复现。
    // 与 vt 同法:文档形状逐字贴近模板;REQ 红线无 criteria 声明也判(接线端无条件跑)。
    const vw = (text, status, opts) => validateCriteriaWiring(text, status, opts).filter((i) => i.level !== "warn").length;
    const SEQ = "<sequencing>\n| 阶段 | 内容 | 票 | 顺序依据 | 完成判据 | 可并行 |\n|---|---|---|---|---|---|\n| S13 | 协作 | 01-01 | 依赖 | 两 Agent 协作完成任务 | 否 |\n</sequencing>";
    const REQ_OK = "## REQ 覆盖\n\n| REQ | Verdict | 证据 |\n|---|---|---|\n| REQ-7 | VERIFIED | T1 |\n";
    // ① REQ 红线(#47):REQ 表 FAILED + passed = 假绿(无 criteria 声明的 phase 也判)
    eqN(vw("## REQ 覆盖\n\n| REQ | Verdict | 证据 |\n|---|---|---|\n| REQ-7 | ✗ FAILED | 未做 |\n", "passed", {}), 1, "REQ 表 ✗ FAILED 却写 passed 应判红(I-040 红样例)");
    eqN(vw(REQ_OK, "passed", {}), 0, "REQ 表全 VERIFIED 不误伤");
    eqN(vw("## REQ 覆盖\n\n| REQ | Verdict | 证据 |\n|---|---|---|\n| REQ-7 | ✗ FAILED | 未做 |\n", "gaps_found", {}), 0, "status=gaps_found 时 REQ FAILED 不拦(本就承认有缺口)");
    // ② 票面 criteria ↔ VERIFICATION 引用(#46)
    eqN(vw(REQ_OK, "passed", { planCriteria: [{ plan: "01-01", stages: [13] }], sequencingText: SEQ }), 1, "criteria 声明 S13 但 VERIFICATION 无引用应判红(I-041 红样例)");
    eqN(vw("T1 证明 S13 判据达成\n\n" + REQ_OK, "passed", { planCriteria: [{ plan: "01-01", stages: [13] }], sequencingText: SEQ }), 0, "正文引用 S13 且 REQ 全绿不误伤");
    eqN(vw(REQ_OK, "passed", { planCriteria: [{ plan: "01-01", stages: [13] }], sequencingText: null }), 1, "criteria 声明但 CONTEXT 无 <sequencing>:报「引用不存在的阶段序」一条(引用判定无从谈起,不再叠加)");
    eqN(vw(REQ_OK, "passed", { planCriteria: [{ plan: "01-01", stages: [99] }], sequencingText: SEQ }), 1, "criteria 引用阶段表没有的 S99 应判红(阶段号写错)");
    // ③ 人工项逃逸口(#49):人工项 criteria 无票认领 = 未完成的工作挂账
    const HUMAN_LINE = "## Human Verification Required(机器验不了,恒发不省略)\n\n- [ ] 端到端走查 criteria: S8\n";
    eqN(vw(HUMAN_LINE, "human_needed", { planCriteria: [], sequencingText: SEQ }), 1, "人工项引用 S8 无票认领应判红(I-038 红样例)");
    eqN(vw("## Human Verification Required(机器验不了,恒发不省略)\n\n- [ ] 端到端走查 criteria: S13\n", "human_needed", { planCriteria: [{ plan: "01-01", stages: [13] }], sequencingText: SEQ }), 0, "人工项引用的 S13 已有票认领不误伤(人工确认仍可兜尾)");
    eqN(vw(HUMAN_LINE.replace("criteria: S8", "纯视觉走查"), "human_needed", { planCriteria: [], sequencingText: SEQ }), 0, "普通人工项(无 criteria)不误伤 —— human_needed 本职不变");
  }
  { // phase 30 T2:本段搬入 runPlanGateCases(见 runPlanGateCases 所在模块);顺序保持,总数不变
    runPlanGateCases(t, x);
  }
  { // phase 30 T2:本段搬入 runAntiFalseGreenCases(见 runAntiFalseGreenCases 所在模块);顺序保持,总数不变
    runAntiFalseGreenCases(t, x);
  }
  { // phase 30 D-OV-2:本段搬入 runToolchainCases(见 selftest-toolchain.mjs);顺序保持,总数不变
    runToolchainCases(t);
  }
  { // phase 30 D-OV-2:本段搬入 runIntegrationCases(见 selftest-integrations.mjs);顺序保持,总数不变
    runIntegrationCases(t);
  }
  { // I-031/#43 + I-032/#42 + I-033/#41 + I-034/#40:hook 覆盖单源 + 部署刷新 E2E
    runHookCoverageCases(t);
  }
  { // phase 40 40-02:人读 SPEC/TICKETS 三态孪生(+11)
    runSpecSyncCases({ eqN });
  }
  { // phase 40 40-05:spec 契约门六门 + 进程级 E2E(+15)
    runSpecGateCases({ eqN });
  }
  // ---- 自测遥测隔离(26-06 T1 / D-11 / REQ-39):自测产生的门禁失败必须带 sandbox 标记 ----
  // 顺序写死:先跑完全部断言 → 再还原 env → 再删临时目录(断言要读这个文件,先删会 ENOENT 崩栈而不是判红)。
  {
    const rows = existsSync(SELFTEST_TELEMETRY)
      ? readFileSync(SELFTEST_TELEMETRY, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {}; } })
      : [];
    eqN(rows.length > 0 && rows.every((r) => r.sandbox === true), true, "自测遥测:telemetry-sandbox 临时文件非空且每条记录都带 sandbox 标记");
    eqN(rows.filter((r) => r.exit === 1 && r.sandbox !== true).length, 0, "自测遥测:telemetry-sandbox 没有未标 sandbox 的失败记录");
  }
  // ---- 版本自报(phase 27 T1 / D-04 / REQ-50):遥测行带 ver,版本解析与分桶可判 ----
  {
    const hereDir = dirname(fileURLToPath(import.meta.url));
    const skillDir = dirname(dirname(CHECKER));   // = skills/mm-gsd-loop(仓库与安装布局同形)
    const expectVer = mmGsdVersion(skillDir);
    eqN(expectVer !== "unknown", true, "ver-1 版本可解析(仓库 package.json 或安装清单),不落 unknown");
    eqN(mmGsdVersion(hereDir), expectVer, "ver-1 版本解析:references 目录往上找 = 检查器视角的版本");
    const vTmp = mkdtempSync(join(tmpdir(), "mm-gsd-ver-"));
    const noFile = join(vTmp, "no-such.json");
    eqN(mmGsdVersion(vTmp, { manifestPath: noFile, installManifestPath: noFile }), "unknown", "ver-2 两个口子都读不到 → unknown(不许崩、不许瞎猜)");
    writeFileSync(join(vTmp, "fake.json"), JSON.stringify({ version: "9.9.9" }), "utf8");
    eqN(mmGsdVersion(join(vTmp, "no-such-dir"), { installManifestPath: join(vTmp, "fake.json") }), "9.9.9", "ver-2 起点目录不存在 → 不往上找,读安装清单的 9.9.9");
    const b3 = splitByVersion([{ ver: expectVer }, { ver: "0.0.1" }, {}, { ver: "unknown" }], expectVer);
    eqN(b3.cur.length, 1, "ver-3 分桶:当前版本的行进 cur");
    eqN(b3.old.length, 3, "ver-3 分桶:旧版本行 / 无 ver 老行 / unknown 行都进 old(不许丢)");
    const u3 = splitByVersion([{ ver: "unknown" }, {}, { ver: expectVer }], "unknown");
    eqN(u3.cur.length, 0, "ver-3 观察方版本未知 → 全部归 old(没有已知版本就没有「当前版本」)");
    const tel4 = join(vTmp, "run.jsonl");
    execFileSync(process.execPath, [CHECKER, "--stats"], { cwd: tmpdir(), encoding: "utf8", stdio: "pipe", env: { ...process.env, GSD_TELEMETRY: "1", GSD_TELEMETRY_PATH: tel4, GSD_SANDBOX: "1" } });
    const rec4 = JSON.parse(readFileSync(tel4, "utf8").split("\n").filter(Boolean).pop());
    eqN(rec4.ver, expectVer, "ver-4 遥测行带 ver 且等于写记录方自报的版本");
    rmSync(vTmp, { recursive: true, force: true });
  }
  // 还原环境变量:原值不存在就用 delete —— 写 = undefined 会被 Node 变成字符串 "undefined"(truthy),
  // 之后任何 spawn 检查器都会往一个叫 undefined 的文件写遥测。
  for (const [k, v] of Object.entries(ENV_BACKUP)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  // 断言总数基线门(phase 30 T3,REQ-66):纯搬移不该改变总数;总数变了而 N 没改 = 覆盖被拆丢或重复跑。
  // N 是本文件顶部的冻结常量,只在有意增删断言时人工 bump(30-02 拆族/30-03 加夹具断言时各 bump 一次)。
  if (st.total !== SELFTEST_CASES_TOTAL) {
    st.bad++;
    console.log(`
✗ 断言总数 ${st.total} ≠ 基线 ${SELFTEST_CASES_TOTAL} —— 覆盖被拆丢或重复跑;有意增删断言时人工 bump SELFTEST_CASES_TOTAL`);
  } else {
    console.log(`
✓ 断言总数 ${st.total} == 基线 ${SELFTEST_CASES_TOTAL}(覆盖完整)`);
  }
  rmSync(SELFTEST_TMP, { recursive: true, force: true });
  console.log(st.bad ? `\n${st.bad} 项自测不过 —— 门禁本身是坏的,先修门禁` : "\n✓ 门禁自测全过");
  return st.bad;
}
