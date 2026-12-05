// 状态机工件契约判定(phase 30 30-03 从 gsd-state-check.mjs 拆出):
// SUMMARY 字段契约 / 提交 scope 警告 / 记账门与预审工件门接线 / 交付契约 /
// 声明 vs 推导 / 占位文本。判据逐字保留 —— 报错文案是使用方在看的契约。
// 形态:带 root/base 与注入 err/warn 的判定模块(与既有 26 个模块同形;
// 块里的 err/warn 调用点原样保留,主文件把闭包显式传入)。
// 行为证明:夹具 selftests/fixtures/state-demo/ + baseline.json 逐字断言(见 selftest-suite.mjs)。
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { normalizeTier } from "./ssot.mjs";

// ---- 共享正则常量(phase 34 REQ-69 收拢):此前 gsd-state-check.mjs 的本地字面量与
// gate-selftest.mjs 的注入正则各持一份 —— 两份字面量必然走偏,phase 32 的同一课。
// 单一定义点住这里,主脚本与自测都 import 同一份。
// VAGUE_FILE 的 N\/A 需左右断言(\b 挡不住 admin/auth,GitHub #6)
export const VAGUE_FILE = /相关|若干|全部|所有|等等|若干文件|…|\.\.\.|etc\b|TBD|待定|(?<![A-Za-z0-9])N\/A(?![A-Za-z0-9])/i;
// DEP_RE 的括号要认全角 U+FF08/FF09,否则中文 STATE.md 依赖链解析为空(GitHub #7)
export const DEP_RE = /[（(]\s*depends_on\s*[:：]\s*([^）)]*)[）)]/i;

// ---- 三级路由档位推导(REQ-73,phase 35;38-R1 加固 B-02/B-06/B-07):
// 声明通道 = STATE.md / PLAN frontmatter 的 tier 字段。
// 不新增状态枚举 —— 档位只改「工件缺席要不要拦」,终态词表照旧;缺省/非法 → L3 全环(历史零回归)。
// 值的解析住 ssot.mjs(normalizeTier),档位推导住这里(R-32),主脚本只导入传参。
// 严格度序 L1<L2<L3(ROUTE_TIERS),所有豁免按严格度比较,不再写死 !== "L2"(B-06)。
export const ROUTE_TIERS = { L1: 1, L2: 2, L3: 3 };

// phase 38(REQ-80)起 resolveTier 只喂项目级语义(SHIP 免除/L1 零工件);
// B-02: STATE 声明了非法值 ≠ 未声明 → fail-closed 锁 L3(绝不回落 planFms);
// B-07: 多 PLAN 混合 tier 取严格度最大值(未声明/非法值按 L3,不放行降档),消除文件名顺序依赖。
export function resolveTier(stateFm, planFms = []) {
  const rawState = stateFm?.tier;
  const stateDeclared = rawState != null && String(rawState).trim() !== "";
  if (stateDeclared) return normalizeTier(rawState) ?? "L3";
  if (!planFms.length) return "L3";
  let best = "L1";
  for (const fm of planFms) {
    const t = normalizeTier(fm?.tier) ?? "L3";
    if (ROUTE_TIERS[t] > ROUTE_TIERS[best]) best = t;
  }
  return best;
}

// ---- 逐票 effectiveTier(REQ-80,phase 38;38-R1 B-02):PLAN 可升不可降,STATE 是项目缺省。
// 项目缺省 = STATE tier ?? L3 —— STATE 是用户对项目节奏的拍板,agent 逐票自行降档等于自我豁免。
// B-02: STATE tier 声明了非法值 ≠ 未声明 —— normalizeTier 得 null 且原始值非空时,按 fail-closed 锁 L3
// (stateTier="L3", stateInvalid=true,由调用方出黄条提示非法值,不回落无锁);
// PLAN tier 合法且不轻于项目缺省 → 用 PLAN tier(升档);合法但更轻 → downgrade=true
// (档位回落项目缺省,判红与话术交给调用方 —— 唯一合法通道是改 STATE,见 D-01);
// STATE 无 tier(无锁)→ PLAN 任意合法值生效,不存在降档;PLAN 无声明 → 项目缺省;
// PLAN 非法值 fail-closed 按 L3(planInvalid=true,不出降档红)。
export function effectiveTier(planFm, stateFm = {}) {
  const rawState = stateFm?.tier;
  const stateDeclared = rawState != null && String(rawState).trim() !== "";
  const parsedState = normalizeTier(rawState);
  const stateInvalid = stateDeclared && !parsedState;
  const stateRaw = stateDeclared ? String(rawState).trim() : null;
  const stateTier = stateInvalid ? "L3" : parsedState;
  const projectDefault = stateTier ?? "L3";
  const raw = planFm?.tier;
  const declared = raw != null && String(raw).trim() !== "";
  const pt = normalizeTier(raw);
  const planInvalid = declared && !pt;
  const base = { stateTier, stateInvalid, stateRaw, planInvalid };
  if (!declared) return { ...base, tier: projectDefault, downgrade: false, planTier: null };
  if (!pt) return { ...base, tier: "L3", downgrade: false, planTier: String(raw).trim() }; // 非法值 fail-closed
  if (stateTier && ROUTE_TIERS[pt] < ROUTE_TIERS[stateTier])
    return { ...base, tier: projectDefault, downgrade: true, planTier: pt }; // 降档不许
  return { ...base, tier: pt, downgrade: false, planTier: pt };
}

/** B-02: STATE 非法 tier 黄条(单次调用,避免多 PLAN 循环重复报);锁 L3 是硬的,提示是软的 */
export function warnInvalidStateTier(stateFm, warn) {
  const probe = effectiveTier({}, stateFm ?? {});
  if (probe.stateInvalid)
    warn(`STATE.md: tier "${probe.stateRaw}" 非法(须为 L1|L2|L3)—— 已按 fail-closed 锁 L3`, "把 .planning/STATE.md 的 tier 改为 L1 / L2 / L3 或删掉该字段");
}

/** B-01/B-02: 逐票 tier 诊断转发(默认检查 / --plan / --plan-check 三通道共用单一话术) */
export function reportPlanTierIssues({ name, et, err, warn }) {
  if (et.planInvalid)
    warn(`${name}: PLAN tier "${et.planTier}" 非法(须为 L1|L2|L3)—— 已按 fail-closed 走 L3`, "把该 PLAN frontmatter 的 tier 改为 L1 / L2 / L3 或删掉该字段");
  if (et.downgrade)
    err(`${name}: PLAN tier ${et.planTier} 轻于 STATE 已锁的 ${et.stateTier} —— 降档需改 STATE(PLAN 只可升不可降;项目节奏的拍板在 STATE,不在逐票 PLAN)`, `把 .planning/STATE.md 的 tier 改到 ${et.planTier} 或更低;或删掉这张 PLAN 的 tier 声明按项目缺省走`);
}

// ---- git log 有界查询 + 进程内缓存(phase 34 REQ-69):无界全史扫描是大仓下
// gsd-state-check 的耗时大户(34-RESEARCH 第 2 条)。上限 -n 500:scope 对账只关心近期提交;
// key = cwd+HEAD+参数(HEAD 变了历史就变了)。取数失败 → null 且不缓存(git 缺席不能判红的
// 先例),下次仍会重试。
const GIT_LOG_LIMIT = 500;
const gitLogCache = new Map();
function boundedGitLog(cwd, args) {
  let head;
  try {
    const h = spawnSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    if (h.status !== 0) return null;
    head = String(h.stdout || "").trim();
  } catch { return null; }
  const key = `${cwd}\u0000${head}\u0000${args.join(" ")}`;
  if (gitLogCache.has(key)) return gitLogCache.get(key);
  let out = null;
  try {
    const r = spawnSync("git", ["log", "-n", String(GIT_LOG_LIMIT), ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    out = r.status === 0 ? String(r.stdout || "") : null;
  } catch { out = null; }
  if (out !== null) gitLogCache.set(key, out);
  return out;
}

export async function stateContracts(x) {
  // validateVerification 在主文件 import 于搬移段之外 —— 模块内自行按同路径取
  const { validateVerification } = await import("../references/template-gates.mjs");
  const {
    root, base, artifactInfo, frontmatter, unquote, parsePlanFile,
    derived, declared, err, warn, argvJson, tier,
    SUMMARY_STATUSES, VERIF_STATUSES, SHIP_STATUSES, STATUSES, PLACEHOLDER, NO_DIRECTION,
  } = x;
  const P = (...s) => join(root, ".planning", ...s);
  const J = (f) => join(base, f);

  for (const s of artifactInfo.summaries) {
    const sfm = frontmatter(J(s));
    if (!sfm?.status) err(`${s}: 缺 status(须为 ${SUMMARY_STATUSES.join("|")})`, "补 frontmatter;受阻就如实写 halted,别不写");
    else if (!SUMMARY_STATUSES.includes(sfm.status)) err(`${s}: status 非法值 "${sfm.status}"`, `改为 ${SUMMARY_STATUSES.join(" 或 ")}`);
    else if (sfm.status === "halted") warn(`${s}: status=halted —— 有未解决的阻碍目标,不算完成`, "补修复计划或如实留待下个 phase;别拿它当完成");
    if (sfm && !/^\d+$/.test(sfm.commits ?? "")) err(`${s}: commits 非纯数字 "${sfm.commits ?? "(缺)"}" —— 必须 git rev-list 实测`, "git rev-list --count <base>..HEAD");
    // duration 契约(I-028,2026-12-03):票级实测耗时是切分标准的校准数据 ——
    // 缺失 = 时长遥测断流,observe 侧与切分校准都失去输入。complete 才要求:halted 的票本来就没跑完,没有时长可记。
    // 格式严格压缩式 <数字><单位>(35m / 2h / 35min):不收空格变体 —— 遥测字段宽严不一会让统计侧再养一套解析。
    if (sfm?.status === "complete" && !/^\d+(min|m|h)$/.test(String(sfm.duration ?? "").trim()))
      err(`${s}: duration 缺失或格式非法 "${sfm.duration ?? "(缺)"}" —— 须为实测耗时,压缩格式 <数字><单位>(35m / 35min / 2h),不带空格`, "主上下文派发时记起点、收口时记终点,写实测值不估");
  }
  // ---- 提交 scope 警告(phase 15 D-02):commits 数字实测的另一半 —— 主题里没有 (<票号>): scope 就是人工回填(issue #19 实测 2 票)----
  // 黄不拦红:commits 数字本身已由上面契约实测过,scope 是质量提示;与 commits(全批数)同口径比较。
  // git 缺席/非仓库/取数失败 → 静默跳过(外部依赖不在不能判红的先例)。部分混提是 info,只走文本通道,不给 --json 加新形状。
  {
    let subs = null;
    const gitSubjects = () => {
      if (subs !== null) return subs;
      const raw = boundedGitLog(root, ["--format=%s"]);
      subs = raw === null ? null : raw.split(/\r?\n/).filter((x) => x.trim());
      return subs;
    };
    for (const s of artifactInfo.summaries) {
      const sfm = frontmatter(J(s));
      if (sfm?.status !== "complete" || !/^\d+$/.test(sfm?.commits ?? "") || Number(sfm.commits) <= 0) continue;
      const subjects = gitSubjects();
      if (!subjects) continue;
      const phase = unquote(String(sfm.phase ?? "")).trim() || s.slice(0, 2);
      // 票号集合:frontmatter plan 字段,逗号/顿号多值(跨票 SUMMARY 先例,ticket-alive 同口径);无 plan 字段退回文件名单值
      const ids = (sfm.plan ? unquote(sfm.plan).split(/[,,、\s]+/) : [s.replace(/-SUMMARY\.md$/, "")])
        .filter(Boolean).map((p) => (p.includes("-") ? p : `${phase}-${p}`));
      if (!ids.length) continue;
      const scoped = subjects.filter((sub) => ids.some((id) => sub.includes(`(${id}):`))).length;
      const commits = Number(sfm.commits);
      if (scoped === 0)
        warn(`${s}: commits=${commits} 但提交主题无 (${ids.join("|")}): scope —— commits 是人工回填或 scope 缺失(exec SKILL);补 scope 或改用 mm-gsd summary 重新生成`);
      else if (scoped < commits && !process.argv.includes("--json"))
        console.log(`  · ${s}: 部分提交混提(scope 精确命中 ${scoped}/${commits})`);
      // ---- SUMMARY↔git 对账(phase 16 D-02):票外实碰文件未在 SUMMARY 声明 → 黄 ----
      // 差集基准 = ids 展开后全部对应 PLAN 的 files_modified 并集;提交归属按主题 scope。
      // 提及检测先归一化(两侧斜杠统一,全路径子串,不中再「末两段路径」兜底)。
      {
        const planNames = ids.map((id) => id + "-PLAN.md").filter((n) => artifactInfo.plans.includes(n));
        if (planNames.length) {
          const planFiles = new Set();
          for (const pn of planNames) {
            for (const f of parsePlanFile(readFileSync(J(pn), "utf8")).files) planFiles.add(f.replace(/\\/g, "/"));
          }
          if (planFiles.size) {
            // 提交块用 %x1e(记录分隔符)切,不要靠行首 "(" 切 —— 主题开头有没有 "(" 取决于作者怎么写,
            // 靠它切块会把后面每一笔提交的文件全算到最新那笔头上(实测:别的批次的文件被报成"票外实碰")。
            const r2 = boundedGitLog(root, ["--name-only", "--format=%x1e%s"]);
            if (r2 !== null) {
              const touched = new Set();
              // git log --format=%x1e%s --name-only 输出形状(实测):\x1e主题 \n 空行 \n 文件行 \n\x1e主题 …
              for (const block of r2.split("\x1e")) {
                const bl = block.split(/\r?\n/).map((x) => x.trim()).filter((x) => x);
                if (!bl.length) continue;
                if (!ids.some((id) => bl[0].includes(`(${id}):`))) continue;
                for (const f of bl.slice(1)) touched.add(f.replace(/\\/g, "/"));
              }
              const sumText = readFileSync(J(s), "utf8").replace(/\\/g, "/");
              const undeclared = [...touched].filter((f) => {
                if (planFiles.has(f)) return false;
                if (sumText.includes(f)) return false;
                const seg2 = f.split("/").slice(-2).join("/");
                return !sumText.includes(seg2);
              });
              for (const f of undeclared)
                warn(`${s}: 票外实碰文件未在 SUMMARY 声明:${f} —— 偏差区纪律的机器化(16-CONTEXT D-02);在 SUMMARY 偏差区补记,或回退该改动`);
            }
          }
        }
      }
    }
  }
  // ---- 记账纪律随包分发(D-02):「声称完成却零 commit」当场判红 ----
  // 记账门只判这一条 —— 「这张票认领了哪条决策」由 phase 级 union 门判(D-03),
  // 一个判定只能有一个 owner;两处各判一半,判据还各说各话。
  // 存量项目的老工件会立刻变红,豁免台账(.planning/artifact-ledger.md)是随包件:
  // 记一行指向一个真实存在的 commit,原件不动。
  {
    const { checkArtifactLedger } = await import("../references/artifact-ledger.mjs");
    checkArtifactLedger({ root, report: { pass: () => {}, fail: (m) => err(m), info: (m) => warn(m) } });
    // 本地账三选一门(phase 19 D-11,RC2 解药):诊断过的坑不许裸放 —— e 通道,记账门旁
    for (const m of (await import("../references/verification-gates.mjs")).checkIssueLedger({ root }))
      err(m, "三选一:status 改 closed/fixed 销账;或全文挂 REQ-NN;或挂机器门名(check-…);或在 .planning/issues/LEDGER.md 登记一行");
    const { checkPlanCheckArtifacts } = await import("../references/ticket-alive.mjs");
    // 预审工件契约(phase 09 D-08):形状要对;已经开工却没有预审结论 → 不许静默跳过。
    // phase 级收敛工件在场 ⇒ 票级预审被取代(R-26)—— 与 checkPlanReady 同一口径。
    // 两处口径不一致会让「29 起按 phase 一次预审」的新流程每张票都恒红(有收敛工件仍报缺票级工件)。
    // 取代按**票自己的 phase 号**算(票文件名前缀),不用 STATE 的 active_phase ——
    // active_phase 为空或跨 phase 时,两条路会得出相反结论。
    const { readPhaseConvergence } = await import("../references/plan-ready.mjs");
    const supersededPhases = new Set();
    for (const pf of artifactInfo.plans) {
      const ph = (pf.match(/^(\d+)/) || [])[1] ?? "";
      if (!ph || supersededPhases.has(ph)) continue;
      if (readPhaseConvergence(base, ph).present) supersededPhases.add(ph);
    }
    // tier: L2 免票级预审收敛门(REQ-73,phase 35;REQ-80,phase 38 改逐票升档):
    // 逐票 effectiveTier = PLAN tier 若合法且不轻于项目缺省(STATE tier ?? L3),PLAN 更轻判红
    // 「STATE 已锁 Lx,降档需改 STATE」(档位回落项目缺省),STATE 无 tier → PLAN 任意生效,
    // 非法值 fail-closed 按 L3。STATE fm 在这里自读(主脚本传入的 tier 是项目级,不喂票级门)。
    // 无任何 tier 声明 → 全部 L3、门照跑 —— 与历史行为逐字一致(零漂移锚:selftest 升档制六夹具)。
    // 项目级语义(SHIP 免除 :189 / L1 零工件 :199)不随票级联动 —— 照旧吃传入的 resolveTier 档。
    const stateFmForTier = existsSync(P("STATE.md")) ? (frontmatter(P("STATE.md")) ?? {}) : {};
    warnInvalidStateTier(stateFmForTier, warn);
    const planTiers = artifactInfo.plans.map((pf) => ({ pf, ...effectiveTier(frontmatter(J(pf)), stateFmForTier) }));
    for (const pt of planTiers) reportPlanTierIssues({ name: pt.pf, et: pt, err, warn });
    // B-06: 按严格度序比较(L1<L2<L3),仅 L3 要求票级预审;L1 最轻档必须比 L2 更宽,不再写死 !== "L2"
    const needPlanCheck = planTiers.filter((x) => ROUTE_TIERS[x.tier] >= ROUTE_TIERS.L3).map((x) => x.pf);
    if (needPlanCheck.length)
      for (const m of checkPlanCheckArtifacts({ dir: base, plans: needPlanCheck, summaries: artifactInfo.summaries, frontmatter, supersededPhases }))
        err(m, "先派一个全新上下文的只读子代理做预审(见 mm-gsd-verify「执行前预审」),产出 .planning/<NN-MM>-PLAN-CHECK.md");
  }
  if (artifactInfo.verification) {
    const vfm = frontmatter(J(artifactInfo.verification));
    // frontmatter 解析失败(parseFrontmatterRaw 无 ---...--- 块 → null)≠「缺 status 字段」:
    // null 解引用会崩成 TypeError(I-039,#48 实测),崩了编排层还当通过。缺块给 err 级可读诊断。
    if (vfm === null) err(`${artifactInfo.verification}: 缺 frontmatter 块(文件开头须有 --- ... --- 包住的 status 等字段)`, `在文件最顶上补:\n---\nstatus: passed(或 gaps_found / human_needed)\n---`);
    else if (!vfm?.status) err(`${artifactInfo.verification}: 缺 status(须为 ${VERIF_STATUSES.join("|")})`, "补 frontmatter");
    else if (!VERIF_STATUSES.includes(vfm.status)) err(`${artifactInfo.verification}: status 非法值 "${vfm.status}"`, `改为 ${VERIF_STATUSES.join(" 或 ")}`);
    else {
      const vText = readFileSync(J(artifactInfo.verification), "utf8");
      // status 合法 ≠ 报告诚实。这条闸拦的是「正文 4 条 FAILED、frontmatter 却写 passed」
      for (const i of validateVerification(vText, vfm.status)) i.level === "warn" ? warn(`${artifactInfo.verification}: ${i.message}`, i.fix) : err(`${artifactInfo.verification}: ${i.message}`, i.fix);
      // 阶段判据连线(I-038/I-040/I-041,#46/#47/#49):票面 criteria 声明 ↔ VERIFICATION 判定行、
      // 人工项 criteria 不得逃逸、REQ verdict FAILED 红线。
      // REQ 红线无条件判(passed 报告的 REQ 表有 FAILED 就是假绿,与有没有阶段表无关);
      // criteria 连线只在有 criteria 声明的 phase 判(无声明零输出,历史豁免)。
      const { validateCriteriaWiring } = await import("../references/verification-gates.mjs");
      const planCriteria = artifactInfo.plans
        .map((pf) => ({ pf, fm: frontmatter(J(pf)) }))
        .filter(({ fm }) => String(fm?.criteria ?? "").trim() !== "")
        .map(({ pf, fm }) => ({ plan: pf.replace(/-PLAN\.md$/, ""), stages: String(fm.criteria).split(/[,\s]+/).map((s) => Number(String(s).replace(/^S/i, ""))).filter(Number.isFinite) }))
        .filter((x) => x.stages.length);
      if (planCriteria.length) {
        const seqM = artifactInfo.context ? (() => { try { return readFileSync(J(artifactInfo.context), "utf8").match(/<sequencing>([\s\S]*?)<\/sequencing>/i); } catch { return null; } })() : null;
        var wiring = validateCriteriaWiring(vText, vfm.status, { planCriteria, sequencingText: seqM ? seqM[1] : null });
      } else {
        var wiring = validateCriteriaWiring(vText, vfm.status, {}); // 只跑 REQ 红线
      }
      for (const i of wiring) i.level === "warn" ? warn(`${artifactInfo.verification}: ${i.message}`, i.fix) : err(`${artifactInfo.verification}: ${i.message}`, i.fix);
    }
  }
  // D-04 要求漂移门管四类工件,--plan 那条只管 PLAN;验收/交付两份在这里补上
  if (artifactInfo.context) {
    const { checkConclusionDrift } = await import("../references/decision-gates.mjs");
    const concl = [[artifactInfo.verification, "验收"], [artifactInfo.shipment, "交付"]].filter(([f]) => f);
    for (const i of checkConclusionDrift({ ctxPath: J(artifactInfo.context), items: concl.map(([file, kind]) => ({ kind, file, path: J(file) })) }))
      i.level === "warn" ? warn(i.message, i.fix) : err(i.message, i.fix);
  }
  // ---- 交付契约:交付物"被消费",不是"被做完" ----
  if (artifactInfo.shipment) {
    const shm = frontmatter(J(artifactInfo.shipment));
    if (!shm?.status) err(`${artifactInfo.shipment}: 缺 status(须为 ${SHIP_STATUSES.join("|")})`, "补 frontmatter;受阻就如实写 held");
    else if (!SHIP_STATUSES.includes(shm.status)) err(`${artifactInfo.shipment}: status 非法值 "${shm.status}"`, `改为 ${SHIP_STATUSES.join(" 或 ")}`);
    if (shm?.status === "shipped") {
      const ev = unquote(shm.delivered ?? "");
      if (!ev || NO_DIRECTION.test(ev)) err(`${artifactInfo.shipment}: delivered 缺交付证据`, "填 PR 链接 / 合并 commit / 发布单号 —— 交付是被消费的,不是被完成的");
      else if (/[<>]/.test(ev)) err(`${artifactInfo.shipment}: delivered 还是模板占位符`, "替换成真实位置(PR 链接 / 合并 commit / 发布单号);尖括号包着的是说明,不是证据");
      if (shm.docs_synced !== "yes") warn(`${artifactInfo.shipment}: docs_synced != yes —— 用户可见变更没同步文档`, "改了用法/接口/配置就更新文档;没改写 no 并说明");
    }
  } else if (derived === "completed" && ROUTE_TIERS[tier] >= ROUTE_TIERS.L3) {
    // tier: L1/L2 轻档免独立 SHIP 工件阻塞(REQ-73;38-R1 B-06 按严格度序比较):仅 L3 报缺席黄条
    warn("验证已通过但没有 SHIP 工件 —— 本 phase 停在验证,没走到交付", "写 <NN>-MM-SHIP.md(status/delivered/docs_synced);交付物被消费才算完成");
  }
  // ---- STATE 声明 vs 推导 ----
  if (declared && !STATUSES.includes(declared)) {
    err(`STATE status "${declared}" 非法`, `改为 ${STATUSES.join("|")}`);
  }
  // tier: L1 免全套工件缺席阻塞(REQ-73):零工件直做时推导只能停在 discussing/planning,
  // 声明的缺席错位不拦;状态词表照旧校验(不新增枚举),缺省(L3)与历史行为逐字一致。
  if (declared && derived && declared !== derived && declared !== "paused" && tier !== "L1") {
    err(`STATE 声明 "${declared}" 但工件推导是 "${derived}" —— 请将 .planning/STATE.md 的 status: 改为 "${derived}" 后重跑`, `把 STATE status 改为 ${derived}(或补齐缺失工件)`);
  }
  if (declared === "paused") {
    const hasHandoff = existsSync(P("HANDOFF.md")) || existsSync(P("HANDOFF.json"));
    if (!hasHandoff) warn("paused 但无 HANDOFF.md —— 中断后无法快速恢复", "写 HANDOFF(位置/已完成/未提交文件实测)");
  }

  // ---- 占位文本(假完成信号)----
  for (const f of [...artifactInfo.summaries, ...(artifactInfo.verification ? [artifactInfo.verification] : []), ...(artifactInfo.shipment ? [artifactInfo.shipment] : [])]) {
    const text = readFileSync(J(f), "utf8");
    if (PLACEHOLDER.test(text)) warn(`${f}: 含占位文本 —— 判假完成风险(Known Stubs 节里的合法描述可忽略)`, "填真实内容或移到 Known Stubs 并说明原因");
  }
}
