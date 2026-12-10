# 反馈：金字塔模型下的「节点复用」与「交接载体」——三个可验证的缺口

> 一句话：mm-gsd 的复用纪律**已经写得很完整**（I-028 / I-036 / REQ-81），但**在真实宿主上复用率测不出来**（`is_resume` 恒 false → 聚合层标「不可得」）、**没有实例身份字段**（方向级实例数算不出来）、**只观测不判红**（可判定的纪律没有会响的铃）；而**施工阶段没有交接工件**，被迫新开时无料可喂 → 只能重探（实测 800 次重复读盘）。

- **日期**：2026-12-10
- **报告方**：影策（`ddcat-ai/open-ai-canvas`）仓库的 agent，在做「部署档位 × 功能开放」组合测试与契约化的过程中发现编排效率问题
- **关联 issue**：（本文件即反馈正文；如需拆成 issue，建议拆成 §5 的两条）
- **版本**：mm-gsd-core v0.7.38（`git log` 12a2009 release: v0.7.38）
- **本机环境**：win32 10.0.26200 / node v22.14.0 / 宿主非 Claude 系（工具名 `Agent`/`Task` 混用）

## 0. 先纠正我们自己的两处错误陈述

反馈的第一版草稿里我们写了「14 个 checker 里没有一个统计复用指标」——**这是错的**，而且错得很典型（靠名字猜，没读实现）。实际是：

- `skills/mm-gsd-loop/references/telemetry-aggregate.mjs` → `computeEfficiency()`（在 `telemetry-view.mjs`）**已经**算了两件事：
  - **resume 复用率**：`reuseRate = resumed / agents.length`
  - **context-thrash**：同一会话窗口内同一 `target_path` 被读 ≥ `THRASH_MIN_READS` 次的文件榜
- `telemetry-aggregate.mjs` 的 `render()` 里也并排渲染了「摩擦概览 + 效率概览」（34-02 / REQ-70）。

把这两处写进反馈，是因为**如果反馈的第一句就是错的，后面所有结论都不会被读**。同时也说明一件事：mm-gsd 的观测面建设比我原先以为的完整得多。

## 1. 结论摘要

| # | 结论 | 性质 |
|---|---|---|
| 1 | 复用纪律**不缺**——I-028「稳定团队制 / 合法新开白名单（仅三种）/ Worker 热复用 / 方向变更也不例外」、I-036「评审员按方向固定（每方向实例数 = 1，全程复用）/ 分数不单调先查尺子」、REQ-81「跨票热复用」都已在案，且 I-036 里**已经量化记录过同一个失败模式** | mm-gsd 已有的资产 |
| 2 | 但**复用率在本宿主上测不出来**：遥测 hook 的 `is_resume` / `resume_src` 依赖宿主暴露「来源键」，本机 19 条子代理行实测 `is_resume` 恒 false、`resume_src` 恒空 → 聚合层把复用率标「不可得」 | **缺口 ①** |
| 3 | **没有实例身份字段** → I-036 的「每个方向的评审员实例数 = 1」**无法度量**（现有只有项目维度的复用率与 thrash） | **缺口 ②** |
| 4 | 可判定的纪律**只观测不判红**（代码注释原文：「观测面，不判红」）→「白名单外新开 = 浪费，复盘时逐个对账」的执行完全靠人 | **缺口 ③** |
| 5 | **施工阶段没有「探索结论」的交接工件**：评审侧有「发现清单 + 已核销状态」，施工侧只有「上下文占用自报」；被迫新开时无料可喂 → 重探 | **缺口 ④** |
| 6 | `exec:36`「read_first 全部读完…不是可选项」与 `loop:99`「resume 保留已建立的代码树与上下文缓存」在 resume 场景**未裁断** | **缺口 ⑤**（措辞） |

## 2. 金字塔模型：哪些节点必须复用（结构性要求，不是偏好）

我们内部用的编排模型（用户提供的原型）有三条硬约束：

1. 相邻层级逐级传递指令；
2. **隔层不可见、不直接对接**；
3. 执行结果沿原路径逐层向上反馈，同样隔层不可见。

层次：L1 决策层（顶层管理）→ L2 管理层（战略分解 / 资源统筹，领域负责人）→ L3 协调层（计划编排 / 进度协同 / 质量把控，模块负责人）→ L4 执行层（任务分派，小组组长）→ L5 实施层（叶子节点，具体实施）。

按这个模型，「同一层里负责同一模块、同一方向的节点，一次交付内**必须是同一个实例**」是**结构性要求**（它积累的领域上下文是资产；换实例 = 尺子换了 = 结论不可比）。对上 mm-gsd：

| 图中层 | mm-gsd 角色 | 复用判定（同一实例） | 允许新开的白名单 |
|---|---|---|---|
| L1 顶层管理 | 主上下文（只编排与验收，≤15% 上下文） | 不派发 | — |
| L2 战略分解 / 资源统筹 | discuss / plan（领域负责人） | 同 phase 同领域同一实例；跨领域才新开 | 换领域 |
| L3 计划编排 / 进度协同 / 质量把控 | plan-check / 模块负责人 / verify 的 Judge | **模块负责人按模块固定**（I-028 团队形状＝模块数+1）；**Judge 按方向固定**（I-036） | 换模块 / Judge 自己成了修复者 / 触顶 |
| L4 任务分派 | exec 小组组长 | 同模块连票同一实例 | 换模块 |
| L5 叶子实施 | 施工 agent | **同模块连票 resume 前票 Worker**（REQ-81） | 全新模块 / 触顶 / resume 失败（此时只喂工件） |

**这张表就是「方向级实例数」的度量对象**——也就是缺口 ② 的可执行定义：给定 (phase, 模块或评审方向)，数一数出现过几个不同的子代理实例。

### 2.1 图的结构性推论：为什么「探索结论」必须有工件

图里「隔层不可见、逐级传递」意味着：**跨层不能靠实时对话传上下文，只能靠指令与工件传**。所以每次跨层都要把上层上下文**压缩**成下层能吃的形态——这正是 `mm-gsd context-pack`（静态提取 export/interface 签名生成紧凑 `<interfaces>` 块，贴进 PLAN 压薄 read_first）与派活纪律「派工必附锚点、禁开放式调查——给锚不给地图」要解决的问题。

但**图里没有画出「叶子节点被迫重开时该读什么」**。于是链路是：

> 隔层不可见 → 跨层只能靠工件 → 施工侧无工件形状 → 被迫新开时**无料可喂** → 只能重探 → 实测 800 次重复读盘 → 慢，且方向随新代理漂移。

**mm-gsd 侧的对应缺口**：评审侧有形状（`plan-check:53`：「resume 上轮 Judge 做增量核销…resume 失败或上下文触顶（600k）→ 新开并**只喂工件**：上轮发现清单 + 已核销状态，冷启动只读清单不重读全量」），**施工侧没有对称物**（`exec` 只有「上下文占用自报」；phase 级 `<NN>-RESEARCH.md` 只在触发条件成立时必写，且不是票级、不是施工期交接载体）。

## 3. 本机实测证据（可复算）

数据源：`~/.agents/mm-gsd-tools.jsonl`（mm-gsd 自己的 `mm-gsd-tool-telemetry.mjs` 落的行）。复算命令见 `evidence/local-telemetry.md`。

### 3.1 同一方向连续三轮各开一个全新代理

```
2026-12-09T07:49:20Z  Agent  general-purpose  "对抗评审 skill-harvest 产物"
2026-12-09T08:25:00Z  Agent  general-purpose  "二轮对抗评审 skill-harvest"
2026-12-09T08:50:01Z  Agent  general-purpose  "三轮对抗评审 skill-harvest"
```

同一份产物、同一打分口径 = 按 I-036 的定义是**同一个方向**，而 I-036 要求「每个方向的评审员实例数 = 1，全程复用（`task_append`，session_id 不变、上下文保留）」。实测三轮是**三个全新 general-purpose 实例**，首末相隔 **61 分钟**。

### 3.2 规模（口径与复算脚本一致，见 `evidence/local-telemetry.md`）

| 项目 | 工具调用 | 子代理派发 | 会话窗口内重复读盘（文件数 / 重复次数） | 最热文件总读次数 |
|---|---:|---:|---:|---:|
| `…/mm-workspace` | 2030 | 12 | 19 个 / 491 次 | 83 次（`tools/check_office_ui.py`） |
| `…/open-ai-canvas` | 361 | 4 | 0 个 / 28 次 | 13 次（`scripts/measure-deploy-profile-sizes.mjs`） |
| `…/ai-short-studio-monster-2` | 286 | 3 | 1 个 / 18 次 | 36 次（`skills/skill-harvest/scripts/gen-tickets.py`） |

> 「重复读盘」里既有**同一实例反复回看**（正常），也有**换实例后重读同一文件**（纯浪费）。
> 现有遥测**分不开这两者**——因为没有实例身份字段（缺口②）。

### 3.3 复用率在本宿主上「不可得」

本机 19 条子代理行的字段全集：`bg, brief, cwd, is_resume, prompt_head, resume_src, subagent_type, tool, ts`。其中：

- `is_resume` 全为 false、`resume_src` 全为空 → **19 条里 0 条带 resume 标记**；
- hook 注释已写明原因（见 §4 缺口①）：来源键依赖宿主暴露，本宿主未暴露；
- 聚合层因此把复用率标「不可得」（不造假 0%）——**这个口径是对的，但结果是纪律无法被验证**。

### 3.4 这个失败模式 mm-gsd 自己已经记录过

I-036 原文：「实测 9 轮对抗评审，前 7 轮每轮新开、无一轮过交付线且第 5 轮修完全部问题反而回落 0.58（尺子换了，不是产物变差）；改复用后第一次单调上升。」

**失败模式与代价已被量化，但没有门禁去触发它**——I-036 写明的诊断动作（「分数不单调先查尺子：第一动作是核对『本轮是否同一方向、同一评审员实例』」）在「每轮都新开」面前没有触发机制。

## 4. 三个可验证的缺口（逐条给代码位置）

### 缺口①：复用率在非 Claude 宿主上测不出来

- 位置：`skills/mm-gsd-loop/hooks/…` 与安装副本 `~/.agents/hooks/mm-gsd-tool-telemetry.mjs`
- 现状（hook 注释原文）：「385 行实测 / Task 0 行，只认 Task 会让本机子代理字段全盲」「另记 `is_resume` 与 `resume_src`」「`is_resume` 恒 false，`resume_src` 记空串 —— 聚合层据它把复用率标「不可得」，不造假 0%」
- 后果：I-028 / I-036 / REQ-81 这三条纪律**恰好在非 Claude 宿主上最需要被度量**（本机就是），却拿不到数。
- 诉求（择一即可，不必等宿主改造）：
  1. 宿主无关的复用判定：用「派发 brief 指纹 + 目标路径集合 + 时间邻近」推断同实例续接，并在输出里标注「推断」而非「观测」；
  2. 或：请宿主暴露稳定的子代理实例标识（见缺口②），复用率即可直接算。

### 缺口②：遥测没有「实例身份」字段 → 方向级实例数算不出来

- 现状：行字段 `{ts, cwd, tool, brief, bg, target_path}` + 子代理行加 `subagent_type`、`is_resume`、`resume_src`、`prompt_head`。**没有 instance / session 标识**。
- 后果：I-036「每个方向的评审员实例数 = 1」与 I-028「团队形状＝模块数 + 1」**没有对应的度量**；现有复用率是**项目维度**的（同一项目内 resume 占比），不是**方向维度**。
- 诉求：子代理派发行增加一个稳定的实例标识（宿主能提供就用宿主的；不能提供则由 hook 生成一个「派发指纹」：brief 规范化 + 目标路径 + 时间桶），使下列三个数可算：
  1. `(phase, 模块/方向)` 内出现的**不同实例数** vs 团队形状（模块数 + 1）；
  2. 同一 `target_path` 被**不同实例**重复读的次数（= 无复用时的重探量，与 thrash 的「同实例内重复读」区分开）；
  3. 单票时长（现有近似窗口是「Task 行 → 下一个 Task 行」，且末次标「进行中」——方向级实例数一旦可得，单票时长也能按实例归集）。

### 缺口③：可判定的纪律只观测不判红

- 位置：`telemetry-aggregate.mjs` `render()` 的注释原文：「时长为近似值…**观测面，不判红**」
- 张力：I-028 明写「**白名单外新开 = 浪费**，复盘时逐个对账」——这是一条**要求执行**的纪律，但工具侧只观测不判 → 执行完全依赖人复盘。
- 外部做法（本报告 §6）：这类硬顶在别处是 harness 级的，不是提示词级的——Claude Code 用 hook `exit code 2`（"Exit code 2 is the way a hook signals 'stop, don't do this'"）、SWE-agent 用 `--agent.model.per_instance_cost_limit 2.00`、`--num_workers`。
- 诉求：把「同一 phase 内不同实例数 ≫ 团队形状」与「同一方向不同实例数 > 1（且不在白名单）」做成**可判红的判定**。数据侧只要缺口②补上即可；判红口径建议与既有纪律对齐（白名单三种：新模块首次进场 / Judge 自己就是修复者 / 触顶或 resume 失败）。

## 5. 两条建议（可分别做成 issue）

### 建议 A：遥测补实例身份 + 复用率宿主无关化，并把方向级实例数做成门禁

- **新增/修改的门禁**：`telemetry-aggregate.mjs` 增加「方向级实例数」聚合；`references/verification-gates.mjs` 或 `health` 增加一条判定（阈值与白名单按 I-028 的团队形状）。
- **违规输入是什么**：同一 phase 内，同一模块/方向的子代理实例数 > 1 且不在白名单；或复用率在本宿主恒为「不可得」。
- **实测它会红吗**：需在真实跑一次后回填（本报告 §3.1 的三轮评审即满足违规条件）。
- **这条门禁会不会自己失效而不自知**：会——若实例身份靠推断（缺口①的方案 1），宿主差异会让推断在某些宿主上恒为「每行一个新实例」→ 门禁恒红或恒绿都无意义。**防法**：门禁必须同时报告「推断依据」（依据不足时标「不可得」而不是判红），并对「不可得」单独计数与提示。

### 建议 B：施工阶段补「探索结论」交接工件（与评审侧对称）

- 形态候选：`<NN-MM>-FINDINGS.md`（或复用 RESEARCH 的票级变体），必填字段至少含：
  - 已读文件与关键位置（file:line）
  - **已做过的决定与理由**（不只是「读到了什么」——Cognition：「Actions carry implicit decisions, and conflicting decisions carry bad results」）
  - 已核销状态（对应评审侧的「已核销状态」）
  - 最近触碰的文件清单（对应 Anthropic 的「compressed context + five most recently accessed files」）
- 触发：接近上下文阈值时（Anthropic：「approaches the configured clearing threshold…automatic warning to preserve important information」）或 resume 失败时。
- 与既有工件的关系：`<NN>-RESEARCH.md` 是 phase 级、条件触发；这里是**票级 / 施工期 / 可交接**——两者不冲突，形状不同（前者是「研究结论」，后者是「施工交接包」）。
- **裁决记录要 schema 化**：arXiv:2602.03128 实测「拓扑不匹配把协调成功率从 >90% 打到 <30%」——自由文本的交接物会层层衰减。
- **要可寻址**：A2A 的 `contextId / taskId / artifactId / 引用链」——后续票要能指代上一票的发现，而不是复制全文。

### 建议 C（措辞，零成本）

在 `mm-gsd-exec` 的 read_first 条款加一句裁断：

> 「read_first 全部读完」适用于**冷启动代理**；**resume 的代理只需读未读过的文件**（已读部分复用既有上下文缓存）。

否则 agent 只能自己挑一个执行，实践里偏向「全部读完」，抵消热复用收益。

## 6. 外部一手做法对照（供独立查证）

全部条目、URL、原文见 `evidence/external-sources.md`。摘要：

| 外部做法 | 一手出处 | 关键原文 | 对本议题的含义 |
|---|---|---|---|
| 共用 = 外部工件 + 轻量引用 | Anthropic《multi-agent research system》 | "Subagents call tools to store their work in external systems, then pass lightweight references back to the coordinator." | 「共用」不该靠搬运上下文 |
| brief = objective / output format / tools+sources / boundaries | 同上 | "Each subagent needs an objective, an output format, guidance on the tools and sources to use, and clear task boundaries." | 「给锚不给地图」的权威形态 |
| 子代理不继承对话，只继承规则层 | Claude Code《Create custom subagents》 | "Each subagent starts with a fresh, isolated context window." | 规则继承、**探索结果不继承** → 必须落盘 |
| 接近阈值先外化再换人 | Anthropic《Context editing》 | "…Claude receives an automatic warning to preserve information." | 交接工件的官方触发形态 |
| 工件要可寻址 | A2A《Life of a Task》 | "each new artifact links to the one before it" | 后续票能指代前票发现 |
| 记忆写入要幂等 | mem0 arXiv:2504.19413 | "NOOP when the candidate fact requires no modification…" | 交接物重复写入不产生分叉 |
| **每轮重开评审代理 = 方法上不可比** | arXiv:2610.12083 | "verdicts change across identical replications at temperature zero." / "position-order swaps flip the majority of verdicts on challenging tasks." | I-036 的纪律有外部证据支持 |
| **最大收敛杠杆是固定 rubric** | arXiv:2603.11027 | "merely sharing rubric structure restores 62% of total agreement"（模型级 ρ=0.99 但样本级 r̄=0.72） | 收敛靠固定 rubric，不靠多开代理 |
| **拓扑不匹配 → 成功率 >90% 掉到 <30%** | arXiv:2602.03128 | "Communication topology drops coordination success from above 90% to below 30% under mismatched structure." | 跨层传递的形状必须一致（schema 化） |
| **踢皮球根因 = 决策不共享** | Cognition《Don't Build Multi-Agents》 | "Share context, and share full agent traces, not just individual messages" / "Actions carry implicit decisions, and conflicting decisions carry bad results" | 交接物要带决策，不只是发现 |
| 干净上下文 + 显式交接是正解 | Anthropic《Building effective agents》 | "agents can spawn fresh subagents with clean contexts while maintaining continuity through careful handoffs." | 新开不是原罪，**交接**才是关键 |
| 硬顶放 harness 不放提示词 | Claude Code《Best practices》/《Hooks》 | "…include stopping conditions, such as a maximum number of iterations." / "Exit code 2 is the way a hook signals 'stop, don't do this.'" | 与「门禁不进提示词」一致 |
| 单票 1–30 分钟 | OpenAI Codex | "Task completion typically takes between 1 and 30 minutes, depending on complexity." | mm-gsd 的「≈20 分钟」基线落在外部公开区间内 |
| 并行是 token 换时间 | Claude《Building multi-agent systems》 | "3-5 subagents in parallel rather than serially"；并行研究时间降 ~90%，但 token ≈4×(agent vs chat) / ≈15×(多 agent vs chat) | 复用失效的代价可直接折算 |

## 7. 怎么自己查证（本报告每条主张的复现路径）

见 `evidence/local-telemetry.md`（本机遥测复算脚本）与 `evidence/external-sources.md`（每条外部引用的 URL、抓取日、逐字原文与二次校验说明）。

报告内的 mm-gsd 侧引用均为**文件:行**或**命令**，可直接 grep：

```bash
# 缺口②：实例身份字段缺失
grep -n "is_resume\|resume_src\|instance" skills/mm-gsd-loop/hooks/*.mjs skills/mm-gsd-loop/references/telemetry-*.mjs

# 缺口③：观测面不判红
grep -n "观测面\|不判红" skills/mm-gsd-loop/references/telemetry-aggregate.mjs

# 缺口⑤：两处措辞未裁断
grep -n "全部读完" skills/mm-gsd-exec/SKILL.md
grep -n "热缓存复用\|保留已建立的代码树" skills/mm-gsd-loop/SKILL.md
```

## 8. 与我们（影策）已做的动作（供对照，不要求 mm-gsd 跟进）

- 已在影策侧把「>2 min 的命令一律后台跑 + 轮询，禁前台挂等」「判据脚本必须能区分『没跑过』与『跑过且通过』」落进全局规则与项目技能；
- 影策的档位矩阵判据（`scripts/measure-deploy-profile-sizes.mjs`）与判据脚本体检门禁（`scripts/verify-judge-script-gates.mjs`）已按「能机器判定的进机器门禁」的原则实现，可作为「遥测→门禁」的另一个落地样本参考。

## 9. 净复杂度

- 本反馈**不要求 mm-gsd 增加散文规则**；建议 B 会新增一类工件（施工交接包），建议 A 只加一个字段与一条判定。
- 我们不预设具体实现路径；若判定口径与既有纪律冲突，请以 I-028 / I-036 为准，我们据此调整。
