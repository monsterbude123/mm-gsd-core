// hook 覆盖单源清单（I-031 / GitHub #43）—— 工具名与 hook 文件清单只此一份。
//
// 为什么住 hooks/ 而不是 references/:遥测 hook 由安装器分发到 ~/.agents/hooks/ 后,
// 要用同一条相对路径 ./hook-coverage.mjs import 本文件;放 references/ 会在
// 仓库布局与安装布局下分叉成两条路径,分叉即漂移(这正是 I-031 的病灶)。
//
// 本文件被三方消费,谁都不许再各写一份:
//   1. scripts/mm-gsd-install.mjs —— 分发清单(HOOK_FILES)与接线 matcher(HOST_MATCHERS)
//   2. hooks/mm-gsd-tool-telemetry.mjs —— 子代理工具名(SUBAGENT_TOOLS)
//   3. references/telemetry-aggregate.mjs 与 telemetry-view.mjs —— 统计口径(SUBAGENT_TOOLS)
// 纯数据、零 I/O、顶层零副作用 —— 安装器与遥测 hook 都会在顶层 import 它。
//
// 覆盖完整性由 references/selftest-hook-coverage.mjs 钉住:hooks/ 目录 ↔ 本清单
// 双向覆盖、install 宿主矩阵一致、守卫头部口径一致、副本刷新 E2E。

/**
 * hooks/ 目录全量清单 + 角色。
 *
 * 角色三档(缺一档就有一族文件没人管):
 *   host-hook —— 分发到 ~/.agents/hooks/ 并接线进宿主 PreToolUse
 *   lib       —— 仅分发(被别的 hook import),不接线
 *   project   —— 走安装器动作 3(仅「项目没有既有 hooks 体系」时装),不进宿主接线
 *
 * @type {ReadonlyArray<{file: string, role: "host-hook"|"lib"|"project", why: string}>}
 */
export const HOOK_FILES = Object.freeze([
  { file: "guard-dangerous-git.mjs", role: "host-hook", why: "破坏性 git 拦截(强删分支/--force push 等)" },
  { file: "guard-dangerous-rm.mjs", role: "host-hook", why: "越树递归删除拦截(fail-closed)" },
  { file: "mm-gsd-tool-telemetry.mjs", role: "host-hook", why: "工具遥测(观察面,R-04)" },
  { file: "hook-coverage.mjs", role: "lib", why: "本清单:被遥测与安装器 import,仅分发不接线" },
  { file: "pre-commit", role: "project", why: "项目级提交前检查,走动作 3 不走宿主接线" },
]);

/**
 * 各宿主 PreToolUse 的 matcher 契约(= 安装器实写清单)。
 *
 * claude/zcode 是大写 Claude 形态;minimax 是它自己的原生小写名
 * (MiniMax Code matcher 按 | 与 , 切分后做**大小写敏感**的精确串比较,
 * 写 "Bash" 匹配不到 "bash",且被过滤时不报错 —— I-034 实测)。
 *
 * 未解注记:zcode 实配无 Agent matcher,但本机遥测有 570 条 tool:"Agent" 行
 * (疑宿主把 Task 别名到 Agent,未证实)。清单按安装器实写口径列,不加 Agent;
 * Agent 行的识别靠 SUBAGENT_TOOLS(记录侧与统计侧都认)。
 *
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const HOST_MATCHERS = Object.freeze({
  claude: Object.freeze(["Bash", "Grep", "Glob", "Read", "Task", "Write", "Edit", "Skill"]),
  zcode: Object.freeze(["Bash", "Grep", "Glob", "Read", "Task", "Write", "Edit", "Skill"]),
  minimax: Object.freeze(["bash", "grep", "glob", "read", "write", "edit", "task", "skill"]),
});

/**
 * 子代理工具名(规范形)。记录侧写规范形,统计侧一律 toLowerCase 后比 ——
 * 换宿主只换大小写,不改统计口径(I-031/I-034)。
 *
 * @type {readonly string[]}
 */
export const SUBAGENT_TOOLS = Object.freeze(["Task", "Agent"]);

// ---- 42-02(REQ-87):派发提示词的派生字段 —— 纯函数,记录侧与统计侧共用一份口径 ----
//
// 为什么住本文件而不是 references/:记录侧(遥测 hook)与统计侧(聚合层)必须用**同一份**
// 归一化口径 —— 分两处写必然漂移,而方向指纹漂移是最难查的那种(数字看着有,分组全错)。
//
// 输入边界 = **完整提示词**(ti.prompt 全文),不是落库时截断的 80 字窗口:
// 80 字窗口常被「角色首段」吃空 → 去掉角色后余下正文为空 → 指纹退化成常量 →
// 方向分组随之塌成一片。所以派生在截断**之前**做完,80 字只影响落库的可读字段。
//
// 方向指纹**不含角色**:方向 = 评审对象 + 打分口径;角色单独成字段,
// 白名单①(角色不同)才判得出 —— 折进指纹就把两件事混成一件了。
//
// 边界不变:纯数据、零 I/O、顶层零副作用(安装器与遥测 hook 都会在顶层 import 它)。

const ROLE_SEG_MAX = 160;   // 角色段落库上限
const SCAN_MAX = 300;       // 白名单声明窗口(prompt_scan):白名单理由必须写在这段窗口内

/**
 * 提示词第一行(机械截取:第一个非空行)。
 *
 * 为什么取「行」不取「段」:派发提示词的角色声明写在首行/首段,但**首行之后未必有空行**
 * —— 按段切会把整篇当成角色段,去掉角色后正文为空,指纹随之退化成常量(42-02 预审 B1)。
 *
 * @param {unknown} prompt 完整派发提示词
 * @returns {string} 第一个非空行(去首尾空白);没有则空串
 */
export function derivePromptLine1(prompt) {
  const t = String(prompt ?? "");
  for (const line of t.split(/\r?\n/)) {
    const s = line.trim();
    if (s) return s;
  }
  return "";
}

/**
 * 角色声明段 = 提示词首行(仓库纪律:角色写在首段)。
 *
 * @param {unknown} prompt 完整派发提示词
 * @returns {string} 角色声明(空白折叠、截到 ROLE_SEG_MAX);推不出则空串
 */
export function deriveRole(prompt) {
  const line = derivePromptLine1(prompt);
  if (!line) return "";
  return line.replace(/\s+/g, " ").slice(0, ROLE_SEG_MAX);
}

/**
 * 白名单声明窗口 = 提示词前 300 字(prompt_scan)。
 *
 * 落点意义:「白名单外新开 = 浪费」的三条合法理由必须写在这段窗口内,写得靠后就认不出。
 * 这是**机械窗口**,不做任何语义判断。
 *
 * @param {unknown} prompt 完整派发提示词
 * @returns {string} 前 300 字(去首尾空白);没有则空串
 */
export function derivePromptScan(prompt) {
  return String(prompt ?? "").trim().slice(0, SCAN_MAX);
}

/**
 * 票号键:从派发文本里抽 `NN-NN`。
 *
 * 抽不到返回空串(「不可得」),**不许拿项目根冒充 phase**(Auto Decision)。
 * ISO 日期先剔掉:否则 "2026-12-10" 会被抽成票号 "12-10",phase 键跟着串到别的 phase。
 *
 * @param {unknown} prompt 完整派发提示词
 * @param {unknown} brief 工具主参数(派发描述文本)—— 提示词里没有时的第二来源
 * @returns {string} 票号(如 "42-02");抽不到则空串
 */
export function deriveTicketKey(prompt, brief) {
  const grab = (s) => {
    const t = String(s ?? "").replace(/\d{4}-\d{2}-\d{2}/g, " ");
    const m = t.match(/\b(\d{2}-\d{2})\b/);
    return m ? m[1] : "";
  };
  return grab(prompt) || grab(brief);
}

/** 方向指纹的归一化:去票号 → 去轮次标记 → 去空白与强调标记(纯文本处理,无 I/O) */
function normalizeDirection(s) {
  return String(s ?? "")
    .replace(/\b\d{2}-\d{2}\b/g, " ")                                                   // 票号
    .replace(/(?:第\s*)?[0-9一二三四五六七八九十]+\s*轮|round\s*[0-9]+/gi, " ")            // 轮次标记
    .replace(/[*_`#>~|-]+/g, " ")                                                       // 强调与标记符
    .replace(/\s+/g, "")                                                                // 空白
    .toLowerCase();
}

/** FNV-1a 32 位(纯函数、跨进程稳定;不引 crypto,免得 hook 多一个依赖面) */
function fnv1a(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * 方向指纹:评审对象 + 打分口径的稳定键(**不含角色**)。
 *
 * 口径(PLAN 42-02 T1 ①):去掉角色首段 → 去票号 → 去轮次标记 → 去空白与强调标记 →
 * 取余下正文 + subagent_type 做哈希。
 *
 * 正文为空时返回**空串**而不是哈希:空正文的哈希是个常量,方向分组会塌成一片
 * (「指纹退化成常量」那个坑的防线 —— 自测里「去掉角色首段后余下正文非空」这条断言钉住它)。
 *
 * @param {unknown} prompt 完整派发提示词
 * @param {unknown} brief 工具主参数(派发描述文本)—— 提示词没有正文时的第二来源
 * @param {unknown} subagentType 子代理类型(方向的一部分)
 * @returns {string} 8 位十六进制指纹;推不出则空串(不可得)
 */
export function deriveDirectionFingerprint(prompt, brief, subagentType) {
  const t = String(prompt ?? "");
  const nl = t.search(/\S/);
  const body = nl < 0 ? "" : (t.indexOf("\n", nl) < 0 ? "" : t.slice(t.indexOf("\n", nl) + 1).trim());
  const core = normalizeDirection(body) || normalizeDirection(String(brief ?? ""));
  if (!core) return "";
  return fnv1a(core + "\n" + String(subagentType ?? "").trim().toLowerCase());
}
