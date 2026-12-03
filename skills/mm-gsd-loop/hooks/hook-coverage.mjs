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
