#!/usr/bin/env node
// mm-gsd 工具遥测 —— PreToolUse 纯观测器(REQ-18:子代理跑多久 / grep 了多少次 / 角色用了没)
//
// 与守卫(guard-dangerous-git,fail-closed exit 2 阻断)相反:本脚本只机械记录,
// **任何输入形状、任何异常都 exit 0**,stdout/stderr 永不出声 —— 记录器绝不影响
// 主代理与子代理的上下文(REQ-18 零污染;与守卫 fail-closed 方向相反,20-CONTEXT D-01)。
//
// 行 = {ts, cwd, tool, brief},brief 截 140;子代理行**另加独立字段** subagent_type 与
// prompt_head(截 80)—— 组装顺序唯一(20-预审 F10):先组 brief,子代理行再加独立键,
// 不折进 brief,否则角色与 prompt 头会丢。bash 时 brief 取命令头(grep/rg 计数落点)。
// 42-02(REQ-87)起子代理行再加五个独立键:role / fp / tk / prompt_scan / instance_id ——
// 派生口径单源住 hooks/hook-coverage.mjs(记录侧与统计侧共用一份归一化);派生输入是
// **完整提示词**,截断只影响落库的可读字段,派生在截断之前做完。
//
// 宿主中立(I-034/#40):工具名比较一律小写归一(原生名各家不同 —— Claude/ZCode 是
// Bash/Task,MiniMax Code 是 bash/task,matcher 又大小写敏感),参数键带宿主回退
// (subagent_type ?? agent_name、skill ?? name);tool 字段写**规范形**(Bash/Task/…,
// 由清单 claude 形态反查),聚合层与历史行口径一行不用改。
//
// 34-02(REQ-70)起另记:bg(run_in_background 布尔)、target_path(归一化小写正斜杠路径,
// context-thrash 分组落点);子代理行(Task **或** Agent —— ZCode 的子代理工具叫 Agent,
// 385 行实测 / Task 0 行,只认 Task 会让本机子代理字段全盲)另记 is_resume 与 resume_src:
// 续跑来源键(resume/continued/renewed)宿主是否传无仓内证据(预审 34-F5),未观测到时
// is_resume 恒 false,resume_src 记空串 —— 聚合层据它把复用率标「不可得」,不造假 0%。
//
// 日志:GSD_TOOL_TELEMETRY_PATH 可注入(测试钩子,先例 GSD_TELEMETRY_PATH,预审 F3),
// 缺省 ~/.agents/mm-gsd-tools.jsonl(与 checker 的 runs.jsonl 分文件,量级差一个数量级);
// 超 8MB 轮转 .old(只留一代),rename 失败(Windows 句柄/竞态)→ 放弃本次轮转照常追加
// (预审 F9,不阻断不截断);GSD_TOOL_TELEMETRY=0 全停。

import { appendFileSync, statSync, renameSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

// 清单单源(I-031/#43):子代理工具名住 hooks/hook-coverage.mjs,部署副本与本脚本同目录
// (安装器分发 lib 角色),仓库/安装两种布局同形。清单缺失 → 降级内置小写判据 ——
// 观测者宁可判据粗一点也绝不崩(与本脚本「任何异常 exit 0」同向)。
let COV = null;
try { COV = await import("./hook-coverage.mjs"); } catch {}
const SUBAGENT_TOOLS = COV?.SUBAGENT_TOOLS ?? ["Task", "Agent"];

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  try {
    if (process.env.GSD_TOOL_TELEMETRY === "0") process.exit(0);   // 全停:零写入
    const ev = JSON.parse(raw);
    const rawTool = String(ev?.tool_name ?? "");
    const tool = rawTool.toLowerCase();
    if (!tool) process.exit(0);            // 认不出工具就不记,别往日志里写垃圾行
    const ti = ev?.tool_input ?? {};
    const s = (v) => String(v ?? "");
    // 规范形:小写原生名反查清单 claude 形态(记行口径与历史行一致);查不到(宿主私有工具名)原样记
    const canon = COV?.HOST_MATCHERS?.claude?.find((x) => x.toLowerCase() === tool) ?? rawTool;
    // 字段组装顺序唯一(预审 F10):先组 brief(截 140),子代理行再另加独立键
    const brief = (tool === "bash"
      ? s(ti.command)                                                                            // 命令头(grep/rg 计数落点)
      : s(ti.file_path ?? ti.pattern ?? ti.description ?? ti.skill ?? ti.name)                   // 其余工具取主要参数(宿主回退键)
    ).trim().slice(0, 140);
    const row = { ts: new Date().toISOString(), cwd: s(ev.cwd), tool: canon, brief };
    row.bg = ti.run_in_background === true;   // 后台并发标记(34-02)
    const tp = s(ti.file_path ?? ti.path ?? ti.notebook_path).replace(/\\/g, "/").trim().toLowerCase();
    if (tp) row.target_path = tp;             // 归一化目标路径,只在有路径键时写(context-thrash 分组)
    if (SUBAGENT_TOOLS.some((x) => x.toLowerCase() === tool)) {
      row.subagent_type = s(ti.subagent_type ?? ti.agent_name);   // MiniMax task 用 agent_name(I-034)
      row.prompt_head = s(ti.prompt).trim().slice(0, 80);   // 独立键,不折进 brief
      const src = ["resume", "continued", "renewed"].find((k) => ti[k] != null && ti[k] !== "");
      row.is_resume = Boolean(src);   // 来源键未观测到 → 恒 false,复用率由聚合层标不可得(34-F5)
      row.resume_src = src ?? "";     // 真出现了哪个键;空串 = 未观测到来源键
      // 42-02(REQ-87):派生字段 —— 输入是**完整提示词**,不是上面那个 80 字窗口。
      // 派生在截断之前做完:80 字窗口常被角色首段吃空,拿去算指纹会退化成常量(42-02 预审 B1)。
      // 口径单源住 hooks/hook-coverage.mjs(记录侧与统计侧共用一份归一化,分两处写必然漂移)。
      // 派生不出来(模块缺失/输入为空)就不写这个键 —— 不许写半截值(观测者不许有假数据)。
      const prompt = s(ti.prompt);
      const role = COV?.deriveRole?.(prompt) ?? "";
      if (role) row.role = role;                                   // 角色声明段
      const fp = COV?.deriveDirectionFingerprint?.(prompt, brief, row.subagent_type) ?? "";
      if (fp) row.fp = fp;                                          // 方向指纹(不含角色)
      const tk = COV?.deriveTicketKey?.(prompt, brief) ?? "";
      if (tk) row.tk = tk;                                          // 票号键
      const scan = COV?.derivePromptScan?.(prompt) ?? "";
      if (scan) row.prompt_scan = scan;                             // 白名单声明窗口(前 300 字)
      // 实例标识:只认宿主给的稳定键(agent_id/subagent_id),取不到就空。
      // **不许拿 task_id 冒充**:复用走 task_append 会换 task_id,拿它当标识会把一次复用算成两个实例(I-036)。
      const instId = s(ti.agent_id ?? ti.subagent_id);
      if (instId) row.instance_id = instId;
    }
    const path = process.env.GSD_TOOL_TELEMETRY_PATH || join(homedir(), ".agents", "mm-gsd-tools.jsonl");
    try { if (statSync(path).size > 8 * 1024 * 1024) renameSync(path, path + ".old"); }
    catch {}   // 文件不存在(size 探不了)或 rename 被占用 → 放弃本次轮转,照常追加
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, JSON.stringify(row) + "\n");
  } catch {}   // 任何异常都吞掉:观测者没有资格让宿主的工具调用失败
  process.exit(0);
});
