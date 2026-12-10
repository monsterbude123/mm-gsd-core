// hook 覆盖单源的自测(I-031/#43、I-032/#42、I-033/#41、I-034/#40)。
//
// 这四条是同源病:工具名清单三处各写一份已经漂移、部署副本不刷新、守卫头部教错安装法、
// MiniMax 没进宿主矩阵。本模块把「单源真的被消费、覆盖真的全、副本真的刷新」钉成断言。
//
// 红样例纪律(AGENTS.md「造门禁的判据」):manifest 缺失时相关断言记红而不是抛崩 ——
// 自测要的是红,不是栈;先在未修复代码上跑出红,修完转绿,才许 bump 基线。

import { readdirSync, readFileSync, existsSync, copyFileSync, mkdirSync, lstatSync, appendFileSync } from "node:fs";
import { locateMmGsdBin } from "./bin-locator.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { computeToolFriction } from "./telemetry-aggregate.mjs";
import { HOSTS } from "./agent-routing.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HOOKS_DIR = join(HERE, "..", "hooks");
const INSTALL = join(HERE, "..", "scripts", "mm-gsd-install.mjs");
const read = (p) => readFileSync(p, "utf8");

// manifest 动态 import:文件缺失 → M = null → 断言记红,不崩整场自测。
let M = null;
try { M = await import("../hooks/hook-coverage.mjs"); } catch { M = null; }

export function runHookCoverageCases(t) {
  const { eq, eqN } = t;

  // ---- A. manifest 本身(纯数据、可 import) ----
  eqN(M !== null, true, "manifest:hooks/hook-coverage.mjs 可 import(缺失记红不崩)");
  eqN(!!M && M.SUBAGENT_TOOLS.includes("Task") && M.SUBAGENT_TOOLS.includes("Agent"), true,
    "manifest:SUBAGENT_TOOLS 含 Task 与 Agent(单源,消费侧不再各写一份)");
  eqN(!!M && M.HOOK_FILES.length >= 4 && M.HOOK_FILES.every((e) => e.file && ["host-hook", "lib", "project"].includes(e.role)),
    true, "manifest:HOOK_FILES 每条带合法角色(host-hook/lib/project)");

  // ---- B. hooks/ 目录 ↔ manifest 双向覆盖(目录里多一个没人管的脚本 = 盖不全的根) ----
  const dirFiles = readdirSync(HOOKS_DIR)
    .filter((f) => { try { return lstatSync(join(HOOKS_DIR, f)).isFile(); } catch { return false; } })
    .sort();
  const manFiles = M ? M.HOOK_FILES.map((e) => e.file).sort() : [];
  eqN(JSON.stringify(dirFiles), JSON.stringify(M ? manFiles : dirFiles.concat("__manifest_missing__")),
    "manifest 与 hooks/ 目录逐文件一致(双向覆盖:孤儿脚本与死条目都判红)");

  // ---- C. 聚合层认全单源 + 大小写不敏感(I-031 证据 2 的复现:Agent 行统计恒 0) ----
  const rows = [
    { tool: "Agent", cwd: "/p", subagent_type: "gsd-planner" },
    { tool: "task", cwd: "/p" },
    { tool: "Task", cwd: "/p" },
    { tool: "read", cwd: "/p", brief: ".planning/STATE.md" },
    { tool: "grep", cwd: "/p", brief: "pattern" },
    { tool: "bash", cwd: "/p", brief: "rg TODO src/" },
  ];
  const cf = computeToolFriction(rows);
  eqN(cf.taskCalls, 3, "聚合层:Agent/task/Task 三种写法都计入派发(单源 + 大小写不敏感)");
  eqN(cf.maxConsecutiveTasks, 3, "聚合层:连续派发窗口认 Agent 行(否则窗口永不闭合)");
  eqN(cf.planningOps, 1, "聚合层:小写 read + .planning 目标计入过程工件操作");
  eqN(cf.grepCalls, 2, "聚合层:小写 grep 工具行与小写 bash+rg 都计入 grep");

  // ---- D. install 宿主矩阵 ↔ manifest(TOOLS 不许再手写一份) ----
  const installSrc = read(INSTALL);
  eqN(/const\s+TOOLS\s*=\s*\[/.test(installSrc), false,
    "install:不再硬编码 TOOLS 字面量(必须由 manifest 的 HOST_MATCHERS 生成)");
  eqN(/hook-coverage\.mjs/.test(installSrc), true,
    "install:从 hooks/hook-coverage.mjs 导入清单(单源)");

  // ---- D2. 入口的公共区 hook 刷新按 manifest 走(含 role=lib)----
  // G-42-8:入口只拷两个硬编码文件 → 遥测 hook import 的 hook-coverage.mjs(role=lib)停在旧版
  // → 派生字段一个都不写、按设计静默降级(异常 exit 0)→ 用户机器上判红不可达且不报错。
  // bin 路径必须形态感知(R-36/R-37):仓内与装回形态的层级不同 → 走共用解析器。
  const entrySrc = read(locateMmGsdBin(import.meta.url));
  eqN(/for \(const f of \["guard-dangerous-git\.mjs", "mm-gsd-tool-telemetry\.mjs"\]\)/.test(entrySrc), false,
    "入口:公共区 hook 刷新不再硬编码文件列表(必须按 manifest 的 HOOK_FILES 走,含 role=lib 那一份)");
  eqN(/HOOK_FILES/.test(entrySrc) && /refreshPublicHooks/.test(entrySrc), true,
    "入口:公共区 hook 刷新走 manifest 的 HOOK_FILES,install 与 update 两条路共用同一处");
  // 刷新的源必须是**已安装的技能**(target),不是正在跑的包:跳过更新的那条路上没有拷贝,
  // 刷正在跑的包等于把旧版 lib 又刷回去。而跳过分支也必须刷(那正是「技能最新、lib 旧」的状态)。
  eqN(/refreshPublicHooks\(target\)/.test(entrySrc), true,
    "入口:刷新的源是已安装技能(target)而不是正在跑的包(跳过更新的那条路上没有拷贝)");
  eqN((entrySrc.match(/refreshPublicHooks\(/g) || []).length >= 3,
    true,
    "入口:install 与 update(早刷 + 拷贝后刷)都调公共区刷新,跳过更新的那条路也刷得到");
  eqN(HOSTS.minimax?.hook, "minimax", "HOSTS:minimax 有 hook 形态(不再 hook:null 跳过)");
  eqN(HOSTS.minimax?.config, ".minimax/hooks.json", "HOSTS:minimax 的 hooks 配置指向 .minimax/hooks.json");

  // ---- E. 守卫头部安装说明(I-032:教用户手工拷 ~/.zcode/hooks/ 是过期口径) ----
  const guardSrc = read(join(HOOKS_DIR, "guard-dangerous-git.mjs"));
  eqN(/mm-gsd-install\.mjs/.test(guardSrc), true, "git 守卫头部:指向 mm-gsd-install.mjs 分发(实际安装路径)");
  eqN(/~\/\.zcode\/hooks\//.test(guardSrc), false, "git 守卫头部:不再教手工拷 ~/.zcode/hooks/(过期口径)");

  // ---- F. 遥测宿主中立(I-034:按 Claude 大写名写死 ⇒ MiniMax 上统计恒 0) ----
  const teleSrc = read(join(HOOKS_DIR, "mm-gsd-tool-telemetry.mjs"));
  eqN(/tool\s*===\s*"Task"|tool_name\s*===\s*"Task"/.test(teleSrc), false,
    "遥测:子代理判断不硬编码 === \"Task\"(走单源 + 小写归一)");
  eqN(/===\s*"Bash"/.test(teleSrc), false,
    "遥测:brief 判断不硬编码 === \"Bash\"(小写归一后判 bash)");

  // ---- G. E2E:部署副本必须被刷新(I-033:existsSync 即跳过 ⇒ 上游修复到不了使用方) ----
  const tmpHome = mkdtempSync(join(tmpdir(), "mm-gsd-install-e2e-"));
  try {
    // 安装器从 <home>/.agents/skills/mm-gsd-loop/hooks/ 取源 —— 把仓库 hooks 铺进临时 home。
    const srcDir = join(tmpHome, ".agents", "skills", "mm-gsd-loop", "hooks");
    mkdirSync(srcDir, { recursive: true });
    for (const f of readdirSync(HOOKS_DIR)) copyFileSync(join(HOOKS_DIR, f), join(srcDir, f));
    const run = () => execFileSync(process.execPath, [INSTALL, "--home", tmpHome, "--hooks-only", "--yes"],
      { encoding: "utf8", stdio: "pipe" });
    run();
    const dst = join(tmpHome, ".agents", "hooks", "guard-dangerous-git.mjs");
    eqN(existsSync(dst), true, "E2E:首跑把守卫副本放到 <home>/.agents/hooks/");
    // 篡改副本(模拟「上游已修、本机还是旧版」) → 再跑必须刷新回源内容
    appendFileSync(dst, "\n// tampered-by-selftest\n");
    run();
    eqN(read(dst) === read(join(srcDir, "guard-dangerous-git.mjs")), true,
      "E2E:副本与源不一致时再跑安装器会刷新副本(不是「已就位」跳过)");
    eqN(existsSync(dst + ".bak-mmgsd"), true, "E2E:刷新前留 .bak-mmgsd 备份(只备份最初原件)");
  } catch (e) {
    eqN("E2E 抛错:" + (e && e.message), "永不相等", "E2E:安装器刷新链路必须真跑通(抛错记红)");
  } finally {
    rmSync(tmpHome, { recursive: true, force: true });
  }
}
