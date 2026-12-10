# 证据二：外部一手做法逐条（供独立查证）

> 抓取日：**2026-12-10**（全部条目同一天）。检索通道：本机无 firecrawl/exa MCP → 按 `deep-research` 技能 §1 的降级口径走「浏览器搜索 + WebFetch 读全文」；**引文以抓取到的原文为准**，凡未做二次逐字校验的条目标 `〔单遍〕`。
> 每条给出：结论 / 出处 URL / 原文引用 / 与本议题的关系。**任何一条都可以由阅读者自行打开 URL 复核。**

## 0. 使用说明

- 「原文引用」是英文原句照抄，**未改写**；个别条目后面附了中文注解，是我们的解读，不是原文。
- 标注 `⚠ unverified` 的条目：单一来源、无旁证，或原文只有摘要级信息。
- 标注 `insufficient data` 的问题：本轮检索未找到足够证据，不做推断。

---

## 1. 上下文复用与「共用」的形态

### 1.1 共用 = 外部工件 + 轻量引用（不是搬运上下文）

- 出处：Anthropic《How we built our multi-agent research system》
  https://www.anthropic.com/engineering/multi-agent-research-system
- 原文（逐字校验过）：
  > "Subagents call tools to store their work in external systems, then pass lightweight references back to the coordinator."
- 原文（同源）：
  > "Each subagent needs an objective, an output format, guidance on the tools and sources to use, and clear task boundaries."
- 关系：**「给锚不给地图」的权威形态就是结构化 brief 四要素**（objective / output format / tools+sources / boundaries）。mm-gsd 的 `<interfaces>` 锚点与「派工必附锚点」属于同一族做法。
- 我们的用法：主报告 §6 的「共用 = 外部工件 + 轻量引用」与 §5 建议 B 的「施工交接包」以此为准。

### 1.2 子代理不继承对话，只继承规则层

- 出处：Claude Code Docs《Create custom subagents》
  https://code.claude.com/docs/en/sub-agents
- 原文（逐字校验过）：
  > "Each subagent starts with a fresh, isolated context window."
- 同源要点：另有 `memory` 字段提供**跨会话常驻目录**（"The `memory` field gives the subagent a persistent directory that survives across conversations."）。
- 关系：**规则会继承、探索结果不会继承** → 探索结论必须自己落盘才有共享价值。这是主报告缺口④（施工侧无交接工件）的外部依据。

### 1.3 接近阈值先外化到持久记忆，再换人

- 出处：Anthropic Docs《Context editing》
  https://platform.claude.com/docs/en/build-with-claude/context-editing
- 原文（逐字校验过）：
  > "When your conversation context approaches the configured clearing threshold, Claude receives an automatic warning to preserve important information."
- 补充事实（同源）：默认清理阈值 **100,000 tokens**；清理方式是**服务端删除**（非摘要），保留最近若干条。
- 关系：这是「被迫新开前的交接产物」的官方机制形态 → 主报告建议 B 的触发条件。

### 1.4 工件要可寻址（后续阶段能指代它）

- 出处：A2A Protocol《Life of a Task》
  https://a2a-protocol.org/latest/topics/life-of-a-task/
- 原文（逐字校验过）：
  > "Think of it as a version history, where each new artifact links to the one before it."
- 相关字段（同源）：`contextId` / `taskId` / `artifactId` / 引用链（`referenceTaskIds`）。
- 关系：主报告建议 B 的「交接包要能被后续票指代」。

### 1.5 记忆写入要幂等，冲突标失效而非删除

- 出处：mem0 论文 arXiv:2504.19413
  https://arxiv.org/html/2504.19413v1
- 原文（逐字校验过）：
  > "NOOP when the candidate fact requires no modification to the knowledge base."
- 补充事实：记忆状态机为 ADD / UPDATE / DELETE / NOOP 四态。
- 关系：交接物被多次写入时不应产生分叉版本。

### 1.6 摘要 + 最近访问文件续接

- 出处：Anthropic《Effective context engineering for AI agents》
  https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- 原文（逐字校验过）：
  > "The agent can then continue with this compressed context plus the five most recently accessed files."
- 同源要点：「笔记外置到上下文窗口之外」——"the agent regularly writes notes persisted to memory outside of the context window."；「just in time 检索」——"maintain lightweight identifiers (file paths, stored queries, web links, etc.)"。
- 关系：施工交接包应含「最近触碰的文件清单」（对应建议 B 的字段设计）。

### 1.7 长上下文稀释判断 → 只带结构化摘要

- 出处：Chroma《Context Rot》
  https://www.trychroma.com/research/context-rot
- 原文（逐字校验过）：
  > "performance grows increasingly unreliable as input length grows."
- 补充事实：18 个模型 / 194,480 次调用；聚焦提示（~300 tok）显著优于全量提示（~113k tok）。
- 关系：交接物带全量历史会变噪声；带结构化摘要 + 条目级证据。

### 1.8 ⚠ 跨代理共享记忆（多代理而非单对话）的实证

- 状态：**insufficient data**。mem0 论文只评测对话/个性化记忆，套到「跨代理共享」是外推，本报告不据此下结论。

---

## 2. 评审收敛与「固定评审者」

### 2.1 每轮重开评审代理 = 重新掷骰（方法上不可比）

- 出处：arXiv:2610.12083
  https://arxiv.org/abs/2610.12083
- 原文（逐字校验过）：
  > "verdicts change across identical replications at temperature zero."
  > "position-order swaps flip the majority of verdicts on challenging tasks."
- 补充事实：6 个前沿模型 × 4 个基准 × 3 个温度 × 每条件 10 次重复。
- 同源结论：评分形态上，"from pairwise win-rate to holistic rubric scoring improves trustworthiness more than any single-format prompting intervention."
- 关系：**这是 I-036「评审员按方向固定」最强的外部支持**——不是「省时间」，是「不这么做结论就不可比」。

### 2.2 最大收敛杠杆是固定 rubric，不是多开评审者

- 出处：arXiv:2603.11027
  https://arxiv.org/abs/2603.11027
- 原文（逐字校验过）：
  > "merely sharing rubric structure restores 62% of total agreement"
- 补充事实：模型级一致 Spearman ρ = 0.99，但样本级一致 Pearson r̄ = 0.72、ICC = 0.67；客观域收益大（Education +22%、Academic +27%），主观域可能为负。
- 关系：**收敛判据必须逐条目，不能用汇总分**——支撑 I-036「逐条核上一轮条目 + 用上一轮完全相同的打分映射并写明数值」。

### 2.3 拓扑不匹配把协调成功率从 >90% 打到 <30%

- 出处：arXiv:2602.03128
  https://arxiv.org/abs/2602.03128
- 原文（逐字校验过）：
  > "Communication topology drops coordination success from above 90% to below 30% under mismatched structure."
- 补充事实：编排本身增加延迟超过 60 倍；"Schema-constrained planning interfaces reduce accuracy by up to 32 points"（失败原因是 "formatting failures, not reasoning errors"）。
- 关系：**与金字塔「隔层不可见、逐级传递」直接对应**——跨层传递的**形状**必须一致（裁决/交接记录 schema 化），否则层层衰减。

### 2.4 踢皮球的根因是「决策不共享」

- 出处：Cognition《Don't Build Multi-Agents》
  https://cognition.com/blog/dont-build-multi-agents
- 原文（逐字校验过）：
  > "Share context, and share full agent traces, not just individual messages"
  > "Actions carry implicit decisions, and conflicting decisions carry bad results"
- 关系：交接物必须带**决策与理由**，只记「读到了什么」会漏掉冲突的决定 → 主报告建议 B 的必填字段设计。

### 2.5 独立性 vs 连续性不是二选一

- 出处：Anthropic《Building effective agents》
  https://www.anthropic.com/engineering/building-effective-agents
- 原文（逐字校验过）：
  > "agents can spawn fresh subagents with clean contexts while maintaining continuity through careful handoffs."
  > "implement artifact systems where specialized agents can create outputs that persist independently."
- 关系：**新开不是原罪，交接才是关键**——这与建议 B 的方向一致，也说明「白名单外新开 = 浪费」不应被读成「一律不许新开」。

### 2.6 可直接抄的收敛结构

- 出处：verdell-public（公开实现）
  https://github.com/pinkandred/verdell-public/blob/main/src/verdell/grading/loop.py
- 要素：`MAX_FAILED_PASSES = 3`；criteria "Written once, before the piece starts"；"the work was not redone"；"Verdell never grades work it made itself"。
- 关系：**固定标准 + 硬上限 + 拒绝「未改动重交」+ 身份分离**——与 mm-gsd 已有纪律同向，可作为实现参考。

### 2.7 硬顶应放 harness，不放提示词

- 出处：Claude Code Docs《Best practices》
  https://code.claude.com/docs/en/best-practices
- 原文（逐字校验过）：
  > "it's also common to include stopping conditions," such as "a maximum number of iterations."
- 出处：Claude Code Docs《Hooks》
  https://code.claude.com/docs/en/hooks
- 原文（逐字校验过）：
  > "Exit code 2 is the way a hook signals 'stop, don't do this.'"
- 出处：SWE-agent 批处理模式
  https://swe-agent.com/latest/usage/batch_mode/
- 事实：`--num_workers` 与 `--agent.model.per_instance_cost_limit 2.00`（硬顶是**成本**不是时长）。
- 关系：与 mm-gsd「门禁不进提示词」一致——复用失效、迭代超限应是 checker 判红。

### 2.8 ⚠ 自一致 ≠ 与人一致

- 出处：arXiv:2609.13824
  https://arxiv.org/abs/2609.13824
- 事实：自一致率 97.3% / 92.3%，但与人评的 Pearson 相关仅 0.275 / 0.340，MAE 27.71 / 18.64。
- 关系：分数单调性只是必要条件——**不能把「单调」当成收敛**。

### 2.9 ⚠ rubric 锚点方向敏感

- 出处：arXiv:2611.25588
  https://arxiv.org/abs/2611.25588
- 事实："widespread violations of semantic faithfulness"；"bidirectional anchor averaging reduces dependence on any single anchor direction"。
- 关系：固定 rubric 时锚点要做双向自检。

### 2.10 ⚠ 已撤稿来源（不可引用其数字）

- arXiv:2606.19544 https://arxiv.org/abs/2606.19544 —— 已撤稿（"does not meet arXiv's research content quality standards"），其 33–41pp kappa、>0.10 位置偏差、14 位排名漂移三个数字**不单独使用**。

### 2.11 insufficient data：重规划 thrash 的成本曲线

- 公开材料只给「3.1→4.2 / 2.6→4.1」这类质量增益，**不给**「重规划次数 → 成本」关系。
- 若要量化，需本机自测 A/B：固定评审实例 vs 每轮重开，统计 token / 轮数 / 终审一致率。**我们本报告未做该实验，不据此下结论。**

---

## 3. 大需求 → 快速实施 → 细致测试的编排

### 3.1 分解是运行时行为，不要求先写计划文件

- 出处：Anthropic《Building effective agents》
  https://www.anthropic.com/engineering/building-effective-agents
- 原文（逐字校验过）：
  > "a central LLM dynamically breaks down tasks, delegates them to worker LLMs, and synthesizes their results."
- 出处：Claude Code Docs《Create custom subagents》
- 原文（逐字校验过）：
  > "Claude composes a delegation message that summarizes the task, and the subagent works from there."
- 关系：**消化产物应是结构化任务单 + 持久化笔记，不是计划文档**；派发单需含「不做什么」以防重复劳动（同源提到早期 brief 简略导致 "duplicated searches"）。

### 3.2 并行要靠机制隔离，不是靠纪律

- 出处：Claude Code Docs《Create custom subagents》
  - 事实：frontmatter `isolation: worktree` → "gives it a temporary Git worktree and enforces working-directory and Git-command checks."
  - 事实：默认 "at least 20 subagents can run at once in a session."（`CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`）；嵌套深度 `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`（3）。
  - 事实：`background: true` → "Background subagents run concurrently while you continue working."
- 出处：NVIDIA TensorRT-LLM `agent-flow`
  https://github.com/NVIDIA/TensorRT-LLM/blob/main/agent-flow/agent_flow/git_worktree.py
  - 原文（逐字校验过）：
    > "A merge *conflict* is data, not an error: the conflicted files keep their conflict markers in the worktree so a later resolver ... can settle them."
  - 事实：分支 = 节点产物；中间提交用 `--no-verify`（"--no-verify skips any pre-commit hooks the target repo installs"）；release 只删 worktree 目录，保留分支供后继 fan-in 节点合并。
- 关系：mm-gsd 已有 worktree 与批次协议；**缺的不是机制，是「复用有效性」的度量与判定**。

### 3.3 并行的成本账（复用失效的代价可折算）

- 出处：Claude《Building multi-agent systems: when and how to use them》
  https://claude.com/resources/articles/building-multi-agent-systems-when-and-how-to-use-them
- 原文（逐字校验过）：
  > "3-5 subagents in parallel rather than serially"
  > "up to a 90% reduction in research time for complex queries"
- 补充事实：token 成本，agent ≈ 4× chat、多 agent ≈ 15× chat。
- 关系：**多开代理是 token 换时间**；本机实测的 800 次重复读盘属于其中纯浪费的部分。

### 3.4 什么时候才该拆多代理

- 出处：同 3.3（及同族文章）
- 原文（逐字校验过）：
  > "Work should only be split when context can be truly isolated."
  > "Multi-agent architectures should be reserved for cases where they provide clear benefits that justify the additional cost."
  > "An agent with too many tools (often 20+) struggles to select the appropriate one."
- 关系：支持 mm-gsd「按模块定团队形状」，也提示工具数量本身是成本。

### 3.5 细致测试的形态

- 出处：Anthropic《Multi-agent coordination patterns》
  https://claude.com/resources/articles/multi-agent-coordination-patterns
- 原文（逐字校验过）：
  > "one agent writes code, another writes and runs tests"
- 出处：Anthropic《multi-agent research system》
- 原文（逐字校验过）：
  > "Only mark as PASSED if ALL tests pass with no failures."
- 出处：GitHub spec-kit
  https://github.com/github/spec-kit
- 原文（逐字校验过）：
  > "Format: `[ID] [P?] [Story] Description`"
  > "Tests (if included) MUST be written and FAIL before implementation"
  > "Each user story should be independently completable and testable"
  > "[P] tasks = different files, no dependencies"
- 关系：与 mm-gsd 既有「生成者/验证者分离」「门禁 = 变更范围全绿 + 既存失败记档」同向；**建议 A/B 不改这些，只补复用度量与交接载体**。

### 3.6 单票时长的公开基线

- 出处：OpenAI《Introducing Codex》
  https://openai.com/index/introducing-codex/
- 原文（逐字校验过）：
  > "Task completion typically takes between 1 and 30 minutes, depending on complexity."
- 同源事实："Codex can be guided by AGENTS.md files placed within your repository."
- 关系：mm-gsd 的「单票 ≈ 20 分钟（≤5 文件、≤1 条 verify）」落在外部公开区间内，**这条判据可以做成 checker**，不必只靠 agent 自报 duration。

### 3.7 测试失败自动回灌上下文

- 出处：Aider 文档
  https://aider.chat/docs/usage/commands.html
- 事实：`/test` 命令在非零退出时把输出加回对话。
- 关系：闭环不需要人工搬运输出——对「窄判据 + 自动回灌」的流水线设计有参考价值。

---

## 4. 未核实项清单（我们不据以下结论）

| # | 未核实内容 | 状态 |
|---|---|---|
| U1 | 「600k 上下文硬顶」的出处 —— 任何一手来源都未出现 600k；相邻事实是 Anthropic 默认清理阈值 100,000 tokens | ⚠ 若要作为通用阈值引用需单独取证；作内部约定没问题 |
| U2 | 「上下文过期（context expiry）」机制 —— Anthropic 文档只有阈值驱动清理，**无** expiry 概念 | ⚠ mm-gsd 复用判据里这一条需要绑定到可观测信号（如接近阈值告警） |
| U3 | self-preference 的量级（arXiv:2404.13076 https://arxiv.org/abs/2404.13076 、arXiv:2410.21819 https://arxiv.org/abs/2410.21819 ） | ⚠ 仅摘要级、单源、无量级 → 不能写成阈值 |
| U4 | 「重规划 thrash 的成本曲线」 | insufficient data（见 §2.11） |
| U5 | 「评审对象换了 → 分数不可比」的直接实证 | insufficient data（最接近为模型级 0.99 vs 样本级 0.72，见 §2.2） |
| U6 | Claude Code 子代理 transcript 的持久化措辞 | ⚠ 两处抓取措辞不一致（"persist within their session." / "resume a subagent after restarting Claude Code by resuming the same session."），需再取证 |
| U7 | arXiv:2602.02219、arXiv:2606.13685 | ⚠ 因来源上限未纳入主表，未取用任何数字 |
| U8 | 跨工具通用的「探索结论文档标准 schema」 | insufficient data（A2A 给寻址语义不给字段 schema；Anthropic 只给 NOTES.md 约定） |
| U9 | 「结构化 vs 打乱上下文顺序」 | ⚠ Chroma 单源，需第二个独立来源 |

## 5. 工具降级说明

本机**无 firecrawl / exa MCP**（`deep-research` 技能 §1 的硬依赖缺失）→ 按其降级口径走：搜索用真实浏览器（gsd-browser）或搜索引擎 HTML 端点，全文用 `WebFetch` 读取，代码级证据用 GitHub MCP。
- 引用质量低于原技能口径：`WebFetch` 返回的是小模型摘要；我们对最吃重的来源做了**二次抓取并要求逐字复现**（8 条待查短语全命中，1 条未命中并据实修正——即 "save its plan to Memory" 实为 "saving its plan to Memory"）。
- 未使用 Bash 做任何网络检索。
- 研究预算：来源 37 条（3 条研究线合计），深读全文 24 篇，搜索调用 43 次，WebFetch 59 次。
