# PLAN.md 模板(plan 的执行契约,planner 写、executor 照着做、verifier 逐条对 verdict)

只复制下面 ```markdown 块内的内容到 `.planning/<NN>-<MM>-PLAN.md`,连同上面的说明不要带走。
写完立刻跑:`node ~/.agents/skills/mm-gsd-loop/scripts/gsd-state-check.mjs --plan .planning/<你的文件>`
**转绿再进执行环节**——检查器会拦缺字段、缺失败方向、模糊文件清单、超预算、缩水措辞。

```markdown
---
phase: "02"
plan: "01"
goal: <结果形一句话:做完之后用户能做到什么。写"完成用户体系",不写"实现 auth 模块">
rollback: <这个 phase 怎么回退:删掉哪些文件/回滚哪个提交>
files_modified:
  - src/api/auth.ts
  - src/lib/session.ts
depends_on: []
cwd: .   # 执行树根;verify/batch_verify 里的 cd 必须与它一致,或干脆不写 cd(多 worktree 项目写实际树根,主检出不算)
batch_verify: <批级检查命令(有界:具名文件或子目录树;全量归 push 阶段 —— 批闸是每批都跑的,存量红会淹没信号;这一批跑一次,失败一次修完再跑一次)>
wave: 1   <!-- 批内序号:同 wave 的票必须零文件重叠,否则拆批 -->
wiring: []   # 同波共享接线点声明(聚合出口/路由表等;内联 [a.ts, b.ts] 或块式 - 路径);两票同声明 → 批图拦停,拆出后置 Wiring Ticket;没有留空
criteria: []   # 本票认领的 CONTEXT <sequencing> 阶段号(如 S13 或 S8,S13);认领了阶段的票,其 verify 要证明该阶段「完成判据」列,且 VERIFICATION 必须给该阶段一行判定(门禁判连线);不认领阶段判据的票留空
<!-- 跨波红窗(守卫/测试会跨波保持变红时才启用;整块是注释示例,启用时去掉每行行首的 # 落回 frontmatter):
# red_windows:
#   - guards/auth.guard.mjs | wave 3 | ticket 02-02 | close: 02-02 的 verify 转绿
-->
---

## Truths(用户视角,可观察;3-7 条)

- <"密码是安全的"✓ —— "bcrypt 已安装"✗,后者是 artifact 不是 truth>

## Tasks

<!-- 可选 <interfaces> 节(R-21 预打包):对 read_first 里的真理来源文件跑
     `mm-gsd context-pack <files>`,把输出的紧凑 <interfaces> 块整段贴进来 ——
     Worker 按 file:line 锚点直取签名,不为找接口通读整文件。没有就整节省略。 -->

### T1 <一句话任务名>
- **files**: src/api/auth.ts, src/lib/session.ts
- **read_first**: src/api/auth.ts, src/lib/types.ts   <!-- 要改的文件 + 作为真理来源的文件(接口定义/类型声明/既有同类实现) -->
- **action**: <做什么 + 避免什么及为什么。不写代码块,代码留给执行者;避免的手法要写出来,否则它会用最顺手的那个>
- **verify**: `npm test -- auth`   <!-- 票级只跑本票的便宜检查(具名测试/单文件/单入口);全量归 push 阶段,不进批闸 -->
- **fails_when**: <失败时看到什么:退出码非 0,或输出缺 "2 passing"。没有失败方向的验证是假验证>
- **done**: <可度量判据:测试名、命令输出、CLI 结果。不写"看起来对">
- **precondition**: <一行可检验的前置事实;不满足即停。选填>
- **covers**: REQ-3, D-01   <!-- 只写这张票真做的决策(判据只扫这个字段);本 phase 所有票的 covers 并集必须覆盖 CONTEXT 的全部决策,那是 phase 级那道门管的事 -->

<!-- 还需要 T2/T3 时:把上面 T1 整个块复制过来改标题与内容,五个字段一个都不能少。
     占位符(例如用 "..." 代替路径)会被门禁直接拦下,这是有意的。 -->

## Auto Decisions(预授权,执行期照做不再问)

规划时就把执行期可能需要问用户的点查清项目事实并定夺,标 [AUTO] + 依据。
只覆盖拍板权五类**之外**的点(库、文件组织、命名、实现路线、测试写法);五类白名单里的不预授权。

- [AUTO] 用 <选型> —— 依据 <哪个文件/既有约定>

## 覆盖审计(定稿前必做)

四源对照:GOAL / REQ / RESEARCH / CONTEXT。任何一项 MISSING → 显式报告并决定
(补任务 / 移到下一 phase / 用户裁决),绝不带缺口静默定稿。

CONTEXT 那一格要落到**票**:每条 D-NN 写明它由哪张票认领。一张票只认领它真做的决策 ——
把没碰的决策写进去,填出来的是一张填不实的 covers,与「记账不全」是同一类病。

| 源 | 覆盖情况 | 缺口如何处理 |
|----|---------|------------|
| GOAL | | |
| REQ  | | |
| RESEARCH | | |
| CONTEXT | | |

**RESEARCH 那一格不是装饰**:研究从「可选」变成「有条件必经」。满足任一触发条件就必须研究 ——
files_modified 跨 ≥3 个顶层目录 / 触及 git 历史里从未改过的目录 / goal 明写「深入了解」。

触发条件成立 → 写 `.planning/<NN>-RESEARCH.md`:读到了什么、**因此决定了什么**,
并至少给出一条 file:line 引用(形如 `src/foo.mjs:120`)——「读了 12 个文件」不能自证读对了。
触发条件不成立 → 这一格写「不适用:<理由>」。检查器 `--plan` 按同一套条件判定。
```

维护规则:

- 任务数 2-3 张;多于 3 张或多子系统 → 拆成多张票。超预算的正解是拆票,不是把内容做小
  (被禁的范围承诺措辞见 SKILL.md「缩水禁令」)。
- 单张票触及的文件多于 5 个 → 拆。执行者拿不到装得下的计划,就会临场发挥。
- `verify` 不得用 `||` 掩盖非零退出码,也不得重定向后 echo 一个假 0 —— 那样的命令永远为真,
  执行者照抄就能拿到绿。失败必须能失败。
- 一张 PLAN 就是**一批**(≤3 票),同批零文件重叠才可并行;**一票 = 一个子代理 20 分钟能做完的量**(≤5 文件、≤1 条 verify),超了就拆票。
- 任务数少时可以只写上面那个 T1 的骨架(标题 + 五个字段),但**必须落盘**——状态机靠它推进,
  验证环节靠它逐条对 verdict;不落盘等于闭环断裂。
