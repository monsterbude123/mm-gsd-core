---
name: mm-gsd-loop
description: "极简 GSD 主循环:discuss→plan→execute→verify→ship 五步成环 + STATE 状态工件 + fast 通道分级 + 暂停恢复协议。任何超过一步的工作先立 phase 再动手。"
---

# MM-GSD 主循环

## 工件布局(所有环节遵守,检查器按此推导状态)

```
.planning/
├── STATE.md                        # 唯一状态入口;frontmatter.status ∈ {discussing,planning,executing,verifying,completed,shipped,reopened,paused}
├── HANDOFF.md                      # 仅 paused 时存在
├── REQUIREMENTS.md                 # REQ-N 编号的唯一出处(discuss 落盘)
└── <NN>-CONTEXT.md / <NN-MM>-PLAN.md / <NN-MM>-SUMMARY.md / <NN>-VERIFICATION.md / <NN-MM>-SHIP.md / <NN>-RESEARCH.md
    (phase 用 NN 前缀;多 phase 可放 .planning/phases/<NN-slug>/ 下,检查器两种布局都认)
```

命名规则:`<phase>[-<plan>]-<类型>.md`,类型固定为 CONTEXT/PLAN/SUMMARY/VERIFICATION/SHIP/RESEARCH。**检查器只看文件存在性与 frontmatter 契约**——文件名不对,状态机就推导错。工件链 = CONTEXT → PLAN → SUMMARY → VERIFICATION → SHIP;**只有 SHIP 落盘才推出 `shipped`**(最后一环最容易被省掉)。

## 冷启动(项目里还没有 .planning/STATE.md 时)

一条命令,不要手搓模板:`node ~/.agents/skills/mm-gsd-loop/scripts/gsd-state-check.mjs --init "<一句话项目目标>"`。它建好 STATE 并告诉你下一步(已有 CONTEXT.md 会提示不必重来)。**为什么必须是命令**:门禁要求 STATE 存在,但建 STATE 是 loop 的职责、不是 discuss 的 —— 门禁要的东西执行方做不到,就不是门禁,是死锁。

- **新项目**:一句话目标 → 建 STATE(REQUIREMENTS.md 不在冷启动建 —— REQ-N 是 verify 逐条对 verdict 的对象,discuss 落盘)→ 第一个 phase 定为 walking skeleton,选型集中在其 CONTEXT 里定(D-NN)。
- **现存项目**:先读 README / AGENTS.md / package.json 再建 STATE(Project Reference 从现有代码提炼,**不装作绿地**),从 issue tracker 倒推 REQ;项目已有约定优先于本技能默认,冲突记为偏差。
- 冷启动是 loop 的职责 —— discuss 只产 CONTEXT。职责唯一,免得两个入口抢着建。

## 工件归属边界

| 类 | 位置 | 入库? | 内容 |
|---|---|---|---|
| **流程记忆** | `.planning/` | **否** | STATE / CONTEXT / PLAN / SUMMARY / VERIFICATION / HANDOFF / RESEARCH |
| **业务产出** | 项目既有票面目录 | **是** | 缺陷票 / 设计稿票 / DAG / 票面 README |

三个要点:`.planning/` 被双排除是既定决定不是漂移,直接落盘别改规则;业务目录入库确需 `git add -f`,该动作只用于业务产出;代码/测试/配置照常进 git。

## 分级路由(动手前先判断:入口 → 两档出口 → 规模,三个问题混在一起会走错路)

- **入口**:需求(想做功能/改进)→ 五步成环;异常(门禁红了但输入没错 / 测试挂了 / 行为与文档不符 / 指令自相矛盾)→ **先调 `mm-gsd-diagnose --diagnose`**,定位根因再进 plan,诊断期间不改代码(改代码污染现象)。
- **两档出口**(该不该开环):**轻路径** —— 单文件改动 / 单个回答 / 单个判断:先用决策工具(jev)取证 → 直接做 → 门禁转绿 → STATE 记一行,**不为此起 phase、不派独立预审**;**五步环** —— 跨模块 / 新增工件族 / 不可逆 / 并行。**判据**:触及几个模块、要不要新增工件族、有没有不可逆动作、要不要并行 —— 任一命中即走五步环,全不命中走轻路径。**轻路径出口**:门禁照样转绿(该跑的 verify / batch_verify / health 一个不少),交付说明照样含用户层结论(「用户层：已验」/「用户层：未验（原因）」)—— 轻路径省仪式不省判据。
- **判断类先取证**:选型、措辞取舍、越界与否、这活该不该开环 —— 先调决策工具;降级三档:**①工具在宿主工具面 → ②工具不在宿主工具面,按 `jev-usage` 规约直连 jev-local launcher → ③仍不可用 → 明说未用工具并给读过的证据**,不许静默凭印象下结论。
- **决策工具调用也有单次预算**(时限写在 harness / Task 配置,同一处,不写进提示词):超时就按上面第 ③ 档降级 —— 判据是「裁判在预算内回不回」,不是「有没有调过」(实测:裸模型推理 0.8–3 秒,而经 jev shim 的结构化调用十分钟未回,慢在裁判读出那一层,读出口径见 `jev-local-stack`;工具不可用时还排队等它,轻路径就变成了重路径)。
- **规模**:按 STATE/PLAN frontmatter 的 `tier:` 字段分流（L1/L2/L3，缺省 = L3 全环，历史项目零回归）：`L1 Direct`（单域明确微调 ≤5 文件，零工件，直接做 + verify 转绿后原子提交 + STATE 记一行；检查器免全套工件缺席阻塞）、`L2 Lite`（常规迭代，保留轻量上下文与 PLAN，免独立预审与 SHIP —— 检查器免预审收敛门与 SHIP 缺席黄，终态词表照旧；**验证形态** = 门禁转绿(batch_verify/--selfcheck/health)+ 主循环逐 REQ 对证据，独立冷 verify agent 仅 L3 或用户点名 —— 判据不放松，只是不派冷 agent 重探全仓）与 `L3 Full`（跨多域/高风险/并行，五步完整成环）；**「小改动」不是跳过验证的理由，只是减少过程仪式**。放行判据机器化在检查器（state-derive.mjs），建议档位用 `suggestTier`（agent-routing.mjs）—— 它是建议不是开关；**逐票按形状定档**：档位是票的性质、不是 phase 的标签 —— 每张票按自己的形状（触及几个模块 / 要不要新增工件族 / 有没有不可逆动作 / 要不要并行）声明 `tier`，「本 phase 是 L3」不构成逐张照抄的理由（phase 的档位取各票的严格度最大值，照抄是唯一能把轻票拖进重档的动作）；**项目档位是维护方的拍板**：STATE 的 `tier` 是用户对项目节奏的拍板，票只能在其之上抬档、不能自行降档，而票自己抬到超出自己形状预算的那一档由机器拦（抬档刹车：自称 L1/L2 但文件数超 L1/L2 预算 → 判红；自称 L3 必须在正文有一行升级理由 —— 跨多域 / 不可逆 / 高风险 / 并行 四选一 + 一句为什么；刹车只对没有 phase 级收敛工件的新 phase 生效，老 phase 不追溯）。

## 五步成环(是环不是线)

1. **discuss** → 调用 mm-gsd-discuss。**灵魂环节**:执行期偏差的源头多半是讨论期没捕获的隐含期望;捕获标准是"下游不再需要追问用户"。跳过例外:必须引用具体既有决策清单(STATE Decisions / 已有 D-NN 逐条),不再自判「路径清晰」可跳。
2. **plan** → 调用 mm-gsd-plan。PLAN 落盘后必须 `--plan` 转绿;**预审门**:L3 重型计划或跨模块变动执行前由编排层调用 mm-gsd-plan-check(Judge 冷只读上下文),产出预审结论(`status` 非 passed **不许进执行**)—— 票级工件 `.planning/<NN-MM>-PLAN-CHECK.md`,
或本 phase 走了 phase 一次预审时的收敛工件 `<NN>-REVIEW-CONVERGENCE*.md`(R-26:收敛在场票级预审被取代);L2 常规迭代可走增量核对。**Judge 只审机器判不了的语义**(架构耦合/语义冲突/验不验得通),纯结构检查归机器门,预审不复述、不重查。也可手动跑 `node ~/.agents/skills/mm-gsd-loop/scripts/gsd-state-check.mjs --plan-check <PLAN>`;用户问「这份计划能开工吗」时调技能,别凭印象回答。**收敛判据与轮次上限见 mm-gsd-plan-check「收敛判据」节**(机器门绿 ∧ 零 BLOCKER ⇒ 开工;WARNING 归 Deferred;上限 2,到顶升级到人)。产品面变更的 PLAN 声明 `product_surface: REQ-N…`。
3. **execute** → 调用 mm-gsd-exec。**施工方,不是设计师**:照票施工,不重做调研、不重新理解项目、**不审批**(图纸对不对是 verify 的活)。
4. **verify** → 调用 mm-gsd-verify。验证不过 → 回 execute 修(优先热 resume 原 Worker)→ 重 verify;每条 REQ 拿到证据才准进 ship。修复预算 2 次,超了升级到人。
5. **ship** → 交付物**被消费**才算完成(PR 已开/合并/发布),落 `<NN>-MM-SHIP.md`(模板 templates/ship.md)。**验证通过不等于交付**:没有 SHIP,状态机停在 completed。STATE 勾 phase = SHIP 落盘之后;声明 product_surface 的批次在 req-ledger 落 delivered 行。

**ship 硬要求**:写 `delivered` 前先核对真的被消费了,证据写具体;受阻写 `status: held` 并说明(蒙混成 shipped 会让整个 phase 判成终态)。删数据/force push/动生产/发布属拍板权第 2/3 类,**先问用户**。

## 完成后

phase 走完五步环(SHIP 落盘、交付物被消费)→ 下一步是**下一个 phase**:回到 `mm-gsd-discuss` 或 `mm-gsd-plan`;环没走完按「五步成环」接着走。

## 门禁接线(每步跑哪个模式,不是"想起来才跑")

`CK=~/.agents/skills/mm-gsd-loop/scripts/gsd-state-check.mjs`,下表 `node $CK` 代指:

| 时点 | 命令 | 转绿才准进入下一步 |
|---|---|---|
| 项目无 STATE | `--init "<目标>"` | 建好 STATE;不要手搓、不要留给"下一步" |
| phase 清单定完 | `--phases` | 波次无环、同波次零重叠 |
| PLAN 落盘 | `--plan` | 四件套 + read_first 齐、失败方向明确、预算未超;PLAN-CHECK passed 才准进执行;顺带打印过程健康三数(票/受阻/缺口 —— 过程健康,不是质量分) |
| 每步收尾 | 默认(无参数) | 声明与工件推导一致、无假完成信号、无交付缺口 |
| 开多 worktree 前 | `--worktrees` | 跨 worktree 文件与 REQ 无冲突 |
| 改了模板或技能 | `--templates` / `--routes` | 模板合规;每个技能说清了下一步 |
| 用户在批注工具里批注后 | 默认(无参数) | open 批注 → 黄提醒「N 条待消化」;discuss/plan 开头消化,规则正文在 mm-gsd-discuss 的「批注分流表」,plan 只多做认领这一步 |
| 排查 | `--stats` | 反复失败 = 死锁嫌疑 |
| 改了检查器正则 | `--selfcheck` | 门禁对自己用例仍全绿 |

另有两个独立脚本(不进上面的表 —— 它们不是「每步都跑」的门,是一次性/按需的工具):

| 脚本 | 何时用 | 判据 |
|---|---|---|
| `scripts/ssot-check.mjs --planning <dir>` | 怀疑 `.planning` 契约形状不对 | 对该树跑全部契约解析并出结构化报告;非法结构非零退出(`--json` 机读 / `--strict` 严格) |
| `scripts/ssot-migrate.mjs --planning <dir>` | 想让机器按结构化真相读契约 | `--check` 体检(差异+陈旧,非零退出)/ `--apply` 迁移(原子写)/ `--dry-run` 只报告。幂等;**不改变任何判定**(迁移前后判定逐字一致) |

迁移是**可选**的:没跑 `--apply` 的项目走 Markdown 解析路径,行为不变。

每步收尾 = 跑检查器转绿(含把 STATE status 改为 derived,是转绿的一部分)。**门禁必须自带解法**:转绿需要的东西这一步做不到,门禁就是挡路的墙。分层采样与批量收尾细节、遥测、报修、worktree、三层门禁宿主矩阵、pre-commit → `references/operations.md`。

## 拿不准就去查参考系

mm-gsd 是从更大项目蒸馏的,丢掉的部分往往是「为什么这么设计、哪些做法被否掉了」。查 `references/reference-map.md` 对照表 → 读对应文件 → 结论**落盘**进 CONTEXT 或提交描述(没落盘的参考等于没参考)。理论在 `docs/theory.md`(含「明确排除的做法」)。**不是照抄** —— 参考的是判据与理由,不是实现;查完发现缺了什么,记进对照表「已知差距」。

## 派活纪律(Worker 热复用 vs Judge 冷隔离)

- **稳定团队制（I-028 定案,2026-12-03）**:**一个 phase 一个团队**,团队规模 ≈ 模块数 + 1 个审核角色;子代理实例数 ≫ 这个形状 = 复用失效,先查派发再继续。
  - **角色在派发提示词里定位**:派每个子代理时,提示词第一段声明其角色(任务执行者/审核者/调研者),宿主有对应角色卡则把卡路径指给它(如 `mm-gsd-plan-reviewer`),没有则用一句话边界(执行者只施工不审批;审核者只审不修)。角色由提示词锚定,不靠代理自悟。
  - **复用判据 = 上下文高价值**:同模块连票、同票修订、多轮核销、方向微调 → resume/SendMessage 在场代理(高价值上下文:已读的代码树、发现清单、踩过的坑);跨模块/全新领域/上下文过期 → 新开。
  - **600k 上下文硬顶**:任一子代理上下文逼近 600k(**由子代理自己在汇报里声明,或主上下文读其上下文占用**)→ 强制新开,旧代理的上下文按工件兜底交接 —— 写 `.planning/HANDOFF.md` 的**「强制换人交接」节**(发现清单/已核销状态落盘,新代理只读清单不重探);**写出方是被换人的代理**(它最清楚已读了什么、核销了什么,主上下文代写会把施工侧的事实写成主上下文的记忆);该节是**追加**的 —— 会话中断写 HANDOFF 时保留已写的强制换人交接节,不整体覆盖。
  - **合法新开白名单(仅三种)**:① Judge 自己就是修复者(不得核销自己写的东西);② 全新模块首次进场;③ 600k 触顶或 resume 失败。**白名单外新开 = 浪费**,复盘时逐个对账。
  - **Worker 热缓存复用**：在同一模块探索后紧接修改、文档纠偏、gap 修复、同票修订时，**优先 `resume` 原 Worker 代理**保留已建立的代码树与上下文缓存，避免新代理重复读盘探索。**方向变更也不例外**：探索中途要换工具/换路子（grep→CodeGraph 之类），SendMessage 向在场代理补充新指令，不弃置重开——沉没的是已建立的上下文，不是方向。**resume 的代理只读未读过的文件**（read_first 里已读过的部分复用既有上下文缓存，冷启动才全读）——与 `mm-gsd-exec` 的 read_first 条款、下面「恢复后只读要改的行」同一口径。
  - **Judge 冷隔离**：仅**独立 `verify`** 与 **L3 高风险/跨模块计划预审**必须用只读隔离上下文（防止作者自评盲区）——判据是**冷于修复者**（不得核销自己写的东西），不是「每轮必须新开」：预审多轮时若上轮 Judge 不是修复者，SendMessage 复用它做增量核销（复用细则归 `mm-gsd-plan-check`「多轮核销复用」）；日常轻量修复验证由主循环或门禁脚本直接回归。
  - **评审员按方向固定（I-036,2026-12-05）**：**方向** = 同一评审对象 + 同一打分口径；**每个方向的评审员实例数 = 1，全程复用**——一个任务可以同时有多个评审员（跨方向各建一个正常），但同一内容不反复新开。复用走 `task_append`（新 task_id、session_id 不变、上下文保留），不走 `task` 新开。复用同一评审员时任务书写死四要素：① 逐条核上一轮条目，标「已修/部分修/未修」+ 证据；② 用上一轮**完全相同**的打分映射并写明数值（不写「按清单打分」）；③ 新发现必须标【新】；④ 不重复论证已知的权威文档缺陷。**分数不单调先查尺子**：连续 ≥2 轮分数不单调（尤其修好问题后反而降分），第一动作是核对「本轮是否同一方向、同一评审员实例」，不是先改产物——实测 9 轮对抗评审,前 7 轮每轮新开、无一轮过交付线且第 5 轮修完全部问题反而回落 0.58（尺子换了,不是产物变差）；改复用后第一次单调上升。
- **跨票热复用(REQ-81)**:同 phase 同模块的连续票优先 resume 前票 Worker(已建立的代码树与上下文缓存直接接着用);跨模块/跨 phase 才新开 —— 新开代理重读盘探索是轻档最贵的浪费。
- **派工必附锚点**:预审与 verify 的派工 prompt 必须附 `<interfaces>` 摘要或 file:line 锚点清单,禁开放式调查 —— 被派方只审点名面,不重探全仓(给锚不给地图)。
- **一批 = 一张 PLAN,一票 = 一个子代理**:一次只派一批;同批零文件重叠才可并行。
- **单票时长 = 观察基线,不是死预算**:参考量级 ≈ 20 分钟(≤5 文件、≤1 条 verify);**超时先问为什么**(票切分太粗 → 下批拆细;复用失效 → 重读盘)——时长是切分粒度的反馈信号,不是停车灯。SUMMARY `duration` 字段实测回填(检查器强制),历史时长让切分标准越校越准;**连续停滞或远超基线才停下升级**,不静默续做。
- **主上下文只管 todo 与进度**:todo 记「票 → 状态 → 结论」,不记实现细节;进度靠 STATE digest。
- **并发 ≤4 + 同票复用代理**:同一时刻最多 4 个子代理;同一张票的预审修订、施工修补、增量销号优先复用原代理（仅独立 Judge 保持隔离）。

## 黄金纪律

- 每步产出**落盘**,不留在对话里;位置按「工件归属边界」分流。
- 主会话只做编排与验收(上下文占比 ≤15%),只传路径不传内容；按上节执行 **Worker 热 `resume` / Judge 冷隔离**双轨制。
- 卡住或依赖缺失:记 blockers,跳过继续无依赖任务,不空转重试。
- 时效三层(冻结层/活跃层/临时层)与 deferred 卫生(三列 + 处置台账)的定义 → `references/operations.md`。
- **正在工作的执行者不被催促**:有近期活动就继续等;不注入催促,那会截断正确的运行。

## 拍板权(谁能问用户)

**技术细节一律自己决定**:选库、命名、重构边界、测试写法 —— 按项目约定定,记进 PLAN 的 Auto Decisions 节(`[AUTO]` + 一句理由;`[AUTO]` 的家只有 PLAN 一处)。技术问题的正确解法是查项目事实,不是问人;拿不准就去查,查不到选合理默认标明。

**只有这五类停下问用户**,且必须带选项、代价和推荐:①产品取舍(用户可感知地不同);②不可逆/破坏性(删数据/force push/发布/动生产);③花钱/外部副作用(付费 API/部署/真实消息);④法律/合规;⑤只有用户知道的输入(凭据/生产地址)。其余自己决定并记录。

## STATE.md 纪律(模板 templates/state.md)

每个循环第一步**先读** STATE,执行后更新。全文 **<100 行** —— 是 DIGEST 不是档案;`## Current Position` 整节覆写不追加;决策只留 3-5 条近期;blockers 只留活跃的;按索引地图分层(L0 一句话 / L1 阶段目录 / L2 当前明细),不堆散文。phase 完成 = 勾当前项 + 推进位置 + STATUS 推进;测试不过不标完成。

## 暂停与恢复(HANDOFF)

会话中断时写 `.planning/HANDOFF.md`(不 commit;含:当前 phase/plan/task、已完成/剩余清单、决策、blockers、`git status --porcelain` 实测未提交文件,绝不取整为空)。它本来是**会话级工件** —— 记「这个会话停在哪、还剩什么」,相位中途可读,不 commit 是因为它是流程记忆不是业务产出。**「强制换人交接」节是追加的**:施工代理被强制换人时由**被换人的代理**自己写(它最清楚已读了什么、核销了什么),落进同一份 HANDOFF 的该节;会话中断写 HANDOFF 时**保留已写的强制换人交接节,不整体覆盖** —— 整节覆盖会把刚写的交接冲掉。**业务侧交接另写进业务票面目录并入库** —— 那是给团队的。恢复顺序:HANDOFF → STATE → 未完成的 PLAN(有 PLAN 无 SUMMARY = 未完成,续做不重做)。

**恢复后「只读要改的行」**(E6,2026-12-06 对抗审批定案):上下文切换回来,重读的分寸是
「读这一票要改的那几行 + 交接清单里点名的文件」,不是从头再读一遍。
已经定位到的文件(行号已知的、上下文还在的)不必整文件重读;**必须重读**的是:上次改到一半的
文件(可能已被别人动过)、交接清单点名的文件、以及本票 `read_first` 里明确要求先读的文件。
`read_first` 在 resume 形态下**只读未读过的**(已读部分复用既有上下文缓存),冷启动才全读 —— 与 `mm-gsd-exec` 的 read_first 条款同一口径。判据:恢复后第一次读操作,读的是「这一票接下来要动的那几行」还是「整个文件从头」——
后者通常是上下文切换后的惯性,不是需要。

## 预授权与自动续行

- **计划期预授权**:PLAN 里列出执行期可能要问人的点,规划时替用户定夺标 `[AUTO]` + 依据 —— 提问成本从执行期挪到规划期;预授权不匹配实际选项时**不许静默选一个**,停下升级。
- **不无限等**:子代理没发完成信号但 commits 可见 + SUMMARY 存在 → **按成功继续**(信号可能丢,文件系统不会说谎)。
- **非失败重新分类**:认证失败 = 等凭据;限流 = 等额度恢复再 resume,不要立刻重试烧配额;环境起不来 = 自己修。把"我跑不动"分类成已知状态,agent 就不会中途放弃。

## 状态机 = 工件存在性(可查询)

状态不是记录,是**从工件推导**:CONTEXT→PLAN→SUMMARY→VERIFICATION→SHIP。每步收尾跑检查器(加 `--json` 供程序消费),它做四件事:推导真实状态并与 STATE 声明比对(不符即错);工件字段契约(SUMMARY status∈{complete,halted}、commits 纯数字实测;VERIFICATION status∈{passed,gaps_found,human_needed};SHIP status∈{shipped,held});交付缺口(验证过没 SHIP → 警告);假完成信号(占位文本/STATE 超 100 行/paused 无 HANDOFF)。退出码 0 = 一致。

## 点修(已交付 phase 的快速修复)

已交付 phase 的细节缺陷(批注 type=验收不过、verify 新 gap)→ **不开新 phase、不贴疤**,走点修。分流判据三条全满足才点修,任一超出 → 升级新 phase(升级不是失败,是范围扩张的正确通道):不新增 REQ;不改 CONTEXT 的 D-NN;修复面 ≤5 文件。

R 票形态(命名钉死,checker 推导依赖):`.planning/<NN>-Rk-PLAN.md` 挂原 phase,四件套照填,verify 重验没达标的那条 truth;`<NN>-Rk-SUMMARY.md` 收口;VERIFICATION 的「## 重验记录」逐票追加;关联批注标 digested;预审走点修轻量三查(mm-gsd-plan-check)。STATE 翻转:开出时 reopened,重验 passed 改回 shipped —— STATE 不许说谎。**上限**:同一 truth/根因 R 票 ≤2 张;phase 累计 ≥3 → 强制升级。与 fast 通道分清:fast 不建工件;点修挂原 phase,全链可追溯。

## 假完成检测

占位文本("To be filled"/"placeholder"/"TBD")= 未完成;SUMMARY 缺失或无对应提交 = 未完成;完成判定要 SUMMARY + 提交双证。旧 PLAN 三态(未完成/没记账/过时)判据见 `references/historical-artifacts.md` —— 认出「做完了却没记账」最要紧,当成未完成重做一遍最贵。

## 引导安装/体检

`node ~/.agents/skills/mm-gsd-loop/scripts/mm-gsd-install.mjs`(交互)/ `--check`(只体检)。做:检测现状 + 列待修项 + 按需装宿主 hook + 询问 pre-commit(默认否)。不负责冷启动。已实测:幂等、合并不覆盖既有配置、备份只留最初原件。宿主矩阵、遥测、报修、worktree、pre-commit、失效模式自查 → `references/operations.md`。
