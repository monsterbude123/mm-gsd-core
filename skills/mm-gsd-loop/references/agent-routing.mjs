// 路由 —— 技能之间怎么走(门禁),以及宿主 agent 该读什么(提示)。
//
// 一个文件放两件事(都是「下一步该干什么」的判定,拆开会变成两份会分叉的真相);原名 skill-routing-gates.mjs —— phase 04 加进宿主路由提示后「gates」不再准确。
// 两条纪律贯穿本文件:**不手写技能清单**(技能从 skills/ 目录派生,写死必漏)、
// **不手写门禁速查**(速查从当前项目的 ledger.json 与 budget.json 读出,手写必与台账分叉 —— D-03;读不到就说读不到)。
// 这里只出**数据**(该读什么、速查是什么、卡里写什么);排版在检查器那一侧。

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { discoverPacks } from "./packs.mjs";

/* ================= 一、技能路由门禁(每个技能要说清自己的下一步) ================= */

/**
 * 取 SKILL.md 里的「完成后」小节正文;没有这一节返回 null。
 * 按行切(而不是一个大正则)—— 与 verification-gates.mjs 的 humanItems 同一套路。
 */
export function routeSection(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const i = lines.findIndex((l) => /^##\s*完成后\s*$/.test(l));
  if (i < 0) return null;
  const rest = [];
  for (let j = i + 1; j < lines.length; j++) {
    if (/^#{1,3}\s/.test(lines[j])) break;
    rest.push(lines[j]);
  }
  return rest.join("\n");
}

/** 小节点名的技能名(去重) */
export function namedSkills(section) {
  return [...new Set([...String(section ?? "").matchAll(/mm-gsd-[a-z][a-z-]*/g)].map((m) => m[0]))];
}

/**
 * 路由门禁本体:每个 mm-gsd-* 技能查两件事,每条问题自带改法(fix)。
 * @returns [{skill, problem, fix}] —— 空数组 = 全绿
 */
export function checkRoutes(skillsRoot) {
  const problems = [];
  let entries = [];
  try { entries = readdirSync(skillsRoot, { withFileTypes: true }); } catch {
    return [{ skill: "(skills 目录)", problem: "读不到 skills 目录 —— 这等于没检查", fix: "确认 skills/ 目录在包里(打包清单漏了它)" }];
  }
  const dirs = entries.filter((d) => d.isDirectory() && d.name.startsWith("mm-gsd-") && !d.name.endsWith(".bak-mmgsd")).map((d) => d.name);
  for (const skill of dirs) {
    const f = join(skillsRoot, skill, "SKILL.md");
    if (!existsSync(f)) { problems.push({ skill, problem: "没有 SKILL.md", fix: "补一份 SKILL.md" }); continue; }
    const section = routeSection(readFileSync(f, "utf8"));
    if (section === null) {
      problems.push({ skill, problem: "没有「完成后」小节 —— 跑完这个技能,人不知道下一步该敲什么",
        fix: "补一段「## 完成后」,写明做完这一步调哪个 mm-gsd 技能" });
      continue;
    }
    const named = namedSkills(section);
    if (!named.length) {
      problems.push({ skill, problem: "「完成后」小节没点名任何 mm-gsd 技能 —— 只写「继续」等于没写",
        fix: "在小节里点名下一个 mm-gsd 技能(如「下一步:调用 `mm-gsd-exec`」)" });
      continue;
    }
    for (const n of named) if (!dirs.includes(n))
      problems.push({ skill, problem: `「完成后」点名了不存在的技能 ${n}`,
        fix: `把 ${n} 改成真实存在的 mm-gsd 技能;或把那个技能补上` });
  }
  return problems;
}

/* ================= 二、宿主表与能力探测(D-04) ================= */

// 宿主适配表。agents 字段 = 该宿主的 agent 卡目录;没有约定就是 null ——
// 不硬造一个目录结构出来(D-04:探不到就不假装支持)。
// 这张表原来住在 mm-gsd-install.mjs:安装与路由提示都要它,搬到这里是为了「一个 owner」。
export const HOSTS = {
  zcode:  { dir: ".zcode",    skills: ".agents/skills", hook: "zcode",  config: ".zcode/cli/config.json",  hookDir: ".zcode/hooks",  agents: ".zcode/agents",  dist: "技能主仓(native),无需链接" },
  claude: { dir: ".claude",   skills: ".claude/skills",  hook: "claude", config: ".claude/settings.json", hookDir: ".claude/hooks", agents: ".claude/agents", dist: "标准 Claude Code 格式" },
  codex:  { dir: ".codex",    skills: ".codex/skills",   hook: null,     config: ".codex/config.toml",    hookDir: null,         agents: null,           dist: "hooks 由插件(claude-codex-hooks.json)托管,直装会与插件冲突 → 跳过" },
  trae:   { dir: ".trae",     skills: ".trae/skills",    hook: null,     config: null,                   hookDir: null,         agents: null,           dist: "未验证 hooks 机制 → 只装技能" },
  cursor: { dir: ".cursor",   skills: ".cursor/skills",  hook: null,     config: null,                   hookDir: null,         agents: null,           dist: "未验证 hooks 机制 → 只装技能" },
  minimax:{ dir: ".minimax",  skills: null,              hook: "minimax", config: ".minimax/hooks.json", hookDir: null,         agents: null,           dist: "无 skills 目录约定 → 只装 hooks(用户级 %USERPROFILE%\\.minimax\\hooks.json 实测接线;matcher 用原生小写名)" },
};

/**
 * 宿主能力探测:探得到 agent 卡目录 → 可以开子代理;探不到 → 只说「建议开新上下文」。
 * 不派发、不假装(D-04:不允许降级成看起来在工作的空壳)。
 */
export function detectHost(home) {
  const found = Object.entries(HOSTS).filter(([, v]) => existsSync(join(home, v.dir)));
  const withAgents = found.find(([, v]) => v.agents && existsSync(join(home, v.agents)));
  if (withAgents) {
    const [name, v] = withAgents;
    return { host: name, agentsDir: join(home, v.agents), canSpawn: true, note: "" };
  }
  const seen = found.map(([k]) => k).join(",");
  return { host: seen || null, agentsDir: null, canSpawn: false,
    note: seen ? `探到的宿主(${seen})没有 agent 卡目录 —— 它的子代理机制没验证过。本阶段建议开新上下文`
               : "没探到已知宿主 —— 本阶段建议开新上下文" };
}

/* ================= 三、本项目门禁速查(D-03:机器读出,不许手写) ================= */

const readJSON = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const cut = (s, n) => { const t = String(s ?? "").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };

/**
 * 从当前项目读出「本项目门禁速查」:ledger 的 active 规则 + budget 的单文件上限(若该项目还设了)。
 * 读不到就记一条说明,**一个字都不许自己补**(D-03)。2026-10-26 起 mm-gsd 自己的仓不再设上限,
 * 所以本仓的速查里没有「单文件上限」这一条 —— 那不是缺数据,是事实。
 */
export function gateQuickRef(projectRoot) {
  const rules = [], caps = [], notes = [];
  const led = readJSON(join(projectRoot, ".agents", "rules", "ledger.json"));
  if (led) for (const r of (led.rules ?? []).filter((x) => x.status === "active"))
    rules.push({ id: r.id, text: cut(r.statement, 70), check: r.check ?? "" });
  else notes.push("本项目没有 .agents/rules/ledger.json —— 规则速查为空(不补写)");
  const bud = readJSON(join(projectRoot, "budget.json"));
  if (bud) {
    for (const c of bud.fileCaps ?? []) caps.push({ pattern: c.pattern ?? "", max: c.max ?? "?" });
    if (!(bud.fileCaps ?? []).length) notes.push("本项目没有体积上限 —— 体积只报不拦(不是缺数据,是事实)");
  } else notes.push("本项目没有 budget.json —— 单文件上限速查为空(不补写)");
  return { rules, caps, notes };
}

/* ================= 四、路由提示 ================= */

/** 技能清单:从目录派生,不写死 */
export function listSkills(skillsRoot) {
  let dirs = [];
  try { dirs = readdirSync(skillsRoot, { withFileTypes: true }); } catch { return []; }
  return dirs.filter((d) => d.isDirectory() && d.name.startsWith("mm-gsd-") && !d.name.endsWith(".bak-mmgsd")).map((d) => d.name).sort();
}

export const ROUTE_TIERS = [
  {
    id: "L1",
    name: "Direct",
    label: "L1 Direct",
    scope: "单域明确微调（≤5 文件、无新依赖、无架构变更）",
    artifacts: "零 .planning/ 工件；直接实施 + verify 转绿 + 原子提交 + STATE 记一行",
    agents: "无需冷启新代理，优先复用当前或热上下文 Worker",
    when: { filesMax: 5, risk: "low" },   // 结构化建议字段(35-02):suggestTier 按它判,别在别处抄第二份阈值
  },
  {
    id: "L2",
    name: "Lite",
    label: "L2 Lite",
    scope: "常规功能迭代或局部重构",
    artifacts: "保留轻量 CONTEXT 与 PLAN（四件套 + --plan），免独立 Judge 预审与 SHIP",
    agents: "同模块修改、文档纠偏与修复优先 resume 原 Worker 代理",
    when: { filesMax: 5, risk: "medium" },
  },
  {
    id: "L3",
    name: "Full",
    label: "L3 Full",
    scope: "跨多域、不可逆变更、高风险或并行 worktree 开发",
    artifacts: "完整五步环（CONTEXT / PLAN / PLAN-CHECK / SUMMARY / VERIFICATION / SHIP）",
    agents: "Worker 热复用 + Judge（独立 verify / 高风险预审）冷隔离只读上下文",
    when: { filesMax: Infinity, risk: "high" },
  },
];

/**
 * 结构化 tier 默认建议(REQ-73/74,35-02):按文件跨度与风险给档位,供主会话/状态机编程消费
 * —— 此前 --route 只有人读展示文本,无可消费字段(票面点名的真实增量)。
 * 阈值唯一住 ROUTE_TIERS 的 when 字段(单真相源);规模未知/超预算/高风险一律 L3(fail-closed,
 * 与 [AUTO] 35-02「缺省按 L3 严格模式」同向)。它是建议不是开关:放行判据在 state-derive.mjs。
 */
export function suggestTier({ files, risk = "low" } = {}) {
  const f = Number(files);
  for (const t of ROUTE_TIERS) {
    const w = t.when ?? {};
    if ((Number.isFinite(f) ? f : Infinity) <= (w.filesMax ?? Infinity) && (w.risk ?? "low") === risk) return t.id;
  }
  return ROUTE_TIERS[ROUTE_TIERS.length - 1].id;   // 无匹配(如文件超预算)→ 最严档
}

/**
 * 造一份路由提示:该读哪些路径、本项目门禁速查、宿主能不能开子代理。
 * 只给路径,不给内容(SKILL.md:主会话上下文 ≤15%,只传路径不传内容)。
 * @param stage 阶段名(= 技能名去掉 mm-gsd- 前缀);null = 不知道要哪一步,返回环
 */
export function buildRouteBrief({ stage, skillsRoot, projectRoot, home, activePhase }) {
  const skills = listSkills(skillsRoot);
  const host = detectHost(home);
  const quick = gateQuickRef(projectRoot);
  const tiers = ROUTE_TIERS;
  if (!stage) {
    // 不知道要哪一步 → 把环摆出来让人挑。环的顺序由各技能的「完成后」小节持有,
    // 这里只转述,不另造一张表(第二真相源必然分叉)。
    // 可选包分栏:声明 entry 且 optional 的不进 ring,进 packs 栏(点缀,不参与环)。
    const allPacks = discoverPacks(skillsRoot);
    const ring = [];
    const packs = [];
    for (const s of skills) {
      const f = join(skillsRoot, s, "SKILL.md");
      const exits = existsSync(f) ? namedSkills(routeSection(readFileSync(f, "utf8")) ?? "") : [];
      const pk = allPacks.find((p) => p.name === s);
      if (pk && pk.optional) packs.push({ name: pk.name, display: pk.display, path: pk.dir, entry: pk.entry });
      else ring.push({ skill: s, path: f, exits });
    }
    return { kind: "ring", stage: null, tiers, skills: ring, packs, host, quick, readPaths: [], projectPaths: [] };
  }
  const skill = "mm-gsd-" + stage;
  if (!skills.includes(skill))
    return { kind: "unknown", stage, tiers, skills, host, quick, readPaths: [], projectPaths: [],
      message: `没有 ${skill} 这个技能。可用:${skills.map((s) => s.replace("mm-gsd-", "")).join(", ")}` };
  const skillDir = join(skillsRoot, skill);
  const readPaths = [join(skillDir, "SKILL.md")];
  // 模板是「照抄的骨架」,一并给路径;references 不给 —— SKILL.md 自己写了该读什么
  let tpl = [];
  try { tpl = readdirSync(join(skillDir, "templates")).filter((f) => f.endsWith(".md")); } catch {}
  for (const t of tpl) readPaths.push(join(skillDir, "templates", t));
  const projectPaths = [];   // 项目上下文:只给存在的路径
  const st = join(projectRoot, ".planning", "STATE.md");
  if (existsSync(st)) projectPaths.push(st);
  if (activePhase) for (const p of ["CONTEXT", "PLAN"]) {
    const f = join(projectRoot, ".planning", `${activePhase}-${p}.md`);
    if (existsSync(f)) projectPaths.push(f);
  }
  return { kind: "stage", stage, tiers, skill, skillPath: join(skillDir, "SKILL.md"),
    readPaths, projectPaths, host, quick, message: "" };
}

/* ================= 五、宿主卡(D-01/D-02 起步;phase 38 REQ-81/D-04 升级为身份自包含) ================= */

/**
 * 造一张宿主卡:身份内联(REQ-81,D-04:角色一句话 + 核心纪律三段,醒来即身份,不靠自探索)
 * —— 但规则正文仍只在 SKILL.md:卡里写规则原文 = 第二真相源(必然分叉),ROLE_LINES 只给
 * 「知道自己是谁」的锚,不给判据。frontmatter(name/tools/description)语义不变;
 * 「不接管用户已有卡」的合并语义在安装器(mm-gsd-install)侧,这里只管生成。
 * description 从该技能 SKILL.md 现读 —— 派发器挑卡看的就是这一行,
 * 写成「这是张指针卡」的自指描述,主会话不知道什么时候该派它(2026-10-23 实测教训)。
 */
// 角色一句话(每张卡一段):不是规则正文 —— 判据唯一住各 SKILL.md,这里只给身份锚。
const ROLE_LINES = {
  "mm-gsd-discuss": "讨论方:把隐含期望问清楚,落盘 CONTEXT;不设计实现、不写代码。",
  "mm-gsd-plan": "计划方:把已拍板的需求拆成可施工的票(四件套);不做超出讨论结论的设计。",
  "mm-gsd-plan-check": "预审方:独立判断这份计划现在能不能开工,只对给定的 PLAN 出结论。",
  "mm-gsd-exec": "施工方:照票面图纸施工;只核对自己落的与图纸对不对得上,不审批图纸。",
  "mm-gsd-verify": "验证方:独立读证据判目标达成,不信任何人的自述,逐票对 verdict。",
  "mm-gsd-loop": "编排方:主会话只做编排与验收,重活开子代理,只传路径不传内容。",
  "mm-gsd-diagnose": "诊断方:先定位根因再谈修;诊断期间不改代码(改代码污染现象)。",
  // 可选包(看板)不进这张表:核心文件不许出现可选包的目录名(R-27)——
  // 它的卡落 ROLE_LINES 兜底行,角色定义照旧只住它自己的 SKILL.md。
  "mm-gsd-plan-reviewer": "计划复核方:纯只读预审,发现以文本返回,不落任何盘。",
};
// 核心纪律三段(所有 mm-gsd 自家卡共用):物理边界 / 只审点名面 / 预算锚。
const CORE_DISCIPLINE = [
  "- **物理边界**:卡面 tools 裁掉的能力不做,不找替代路径绕过",
  "- **只审点名面**:只读/只审调用方点名与票面 read_first 点名的文件,不扩大审查面",
  "- **预算锚**:先读 read_first 点名文件再动手,禁开放式全仓调查",
].join("\n");
// 按角色裁剪的工具白名单(phase 11 D-01):构造期工具 schema 分发是业界唯一被验证的机制层
// (11-RESEARCH §1)。讨论/规划**去 Bash 与 Edit** —— 物理上不能跑 git、跑构建、装依赖,
// 审计口子(规划期 git add -f / 跑构建实测)就在这层收掉;它们都要写 .planning/ 工件,Write 保留,
// 写源码的屏障由「无 Bash 无 Edit」承担。verify/plan-check 要跑机器门与验收命令,Bash 保留但去 Edit。
// exec 全量(危险 git 由守卫拦);loop 要派子代理,不设白名单。
const CARD_TOOLS = {
  "mm-gsd-discuss": "Read, Grep, Glob, Write",
  "mm-gsd-plan": "Read, Grep, Glob, Write",
  "mm-gsd-plan-check": "Bash, Read, Grep, Glob, Write",
  "mm-gsd-verify": "Bash, Read, Grep, Glob, Write",
  "mm-gsd-exec": "Bash, Read, Grep, Glob, Write, Edit",
};

export function pointerCard({ skill, skillPath, routeCmd }) {
  const stage = skill.replace("mm-gsd-", "");
  const desc = readFileSync(skillPath, "utf8").match(/^description:\s*"([^"]*)"/m)?.[1] ?? `mm-gsd 的 ${stage} 阶段`;
  const tools = CARD_TOOLS[skill] ? `tools: ${CARD_TOOLS[skill]}
` : "";
  const worker = CARD_TOOLS[skill]?.includes("Edit")
    ? `- **一票一代理**:别把多张票塞给你 —— 你只接这一张(一张票 = 20 分钟能做完的量)
- **批量收尾**:一批做完再统一检查,不要改一次跑一次(贵的门禁不在票里跑)
`
    : `- 你产出/审的是 .planning/ 工件;不碰项目源码(卡面 tools 已物理裁掉 Bash/Edit)
`;
  return `---
name: "${skill}"
${tools}description: "mm-gsd 的 ${stage} 子代理:${desc}"
---

## 你的任务

读 \`${skillPath}\` 并照它做。

**别在本卡里找规则**:角色定义只有一份,就在那个文件里。改它,所有卡自动跟着变。

## 身份(醒来即知,不靠自探索)

- 角色一句话:${ROLE_LINES[skill] ?? `mm-gsd 的 ${stage} 子代理`}
- 核心纪律:
${CORE_DISCIPLINE}

## 边界

- 只传路径,不传内容:要什么文件,让主会话给路径;别把文件内容抄进上下文
- 主会话只做编排与验收(上下文 ≤15%),重活开子代理 —— 你就是那个子代理
- 摸清现状/调研/搜代码也派子代理:主上下文只拿**摘要 + 落盘路径**,别把探查结果灌进主上下文
- 检索优先级(对所有角色生效):可用的代码索引类工具(如 codegraph_explore)> 定向读文件 > ripgrep 定向 glob(排除 .worktrees/node_modules/dist/vendor)> 全目录 grep 禁
${worker.trimEnd()}
- 本项目的门禁速查(该跑哪些门禁、有没有单文件行数上限)由主会话在项目根跑:
  \`${routeCmd} --route ${stage}\` —— 那是机器从 ledger/budget 读出来的,不是手写的
`;
}

/** 计划复核的专用卡(phase 11 D-01 附带设计):纯只读,无 Write 无 Bash ——
 *  复核发现以文本返回,PLAN-CHECK 工件由调用方落盘。「物理只读」的宿主级载体:
 *  卡存在 + 自测 + 派发指令指名(三者缺一,N5)。 */
export function reviewerCard({ routeCmd }) {
  return `---
name: "mm-gsd-plan-reviewer"
tools: Read, Grep, Glob
description: "mm-gsd 的计划复核子代理(物理只读):按调用方给的 PLAN 路径做执行前预审,发现以文本返回,不写任何文件 —— PLAN-CHECK 工件由调用方落盘。"
---

## 你的任务

按调用方 prompt 里给的 PLAN 路径,照 mm-gsd-verify 的「执行前预审」节复核(只读 CONTEXT / PLAN / REQ),
发现清单以**文本**返回。**不写任何文件** —— 本卡 tools 已物理裁掉写能力。

## 身份(醒来即知,不靠自探索)

- 角色一句话:${ROLE_LINES["mm-gsd-plan-reviewer"]}
- 核心纪律:
${CORE_DISCIPLINE}

门禁速查:\`${routeCmd} --route plan-check\`(调用方负责)。别在本卡里找规则。
`;
}
