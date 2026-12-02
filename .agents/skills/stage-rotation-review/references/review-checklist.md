# 五格评审面清单

每轮只评 `next-stage.mjs next` 给出的那个格子。以下按五格分列评审面；每项发现必须落到
「不完善」或「造轮子」两类之一（见文末判据），并带可复核证据（`file:line` 或命令输出）。

## 共通评审面（每轮都查，不论哪格）

- **门禁覆盖**：该格涉及的纪律在 `.agents/rules/ledger.json` 里有没有 active 条目？有 `check` 字段吗？（R-02：挂不上门禁的规则只许进 candidates）
- **脚本可跑**：该格引用的 `scripts/*.mjs` `node --check` 通过吗？`--help` 给全展开示例吗？stdout 是单行 JSON 吗？
- **文档口径**：SKILL.md / AGENTS.md / references 描述的命令与实际实现一致吗？（权威表滞后代码 = 教用户做错事）
- **重复造轮子**：该格要做的事，仓里是否已有权威实现？（对照 `skills/`、`tools/`、reference-map.md）

## discuss（讨论格）

- 决策 D-NN 是否都标了可逆性？有没有该问没问的隐含期望？
- prior decisions 会不会被重问？deferred 是否捕获了范围蔓延？
- PRD 快速通道有没有绕过该有的拍板？

## plan（规划格）

- 任务四件套（files/action/verify/done）齐吗？`fails_when` 失败方向契约写了吗？
- goal-backward 能倒推回 phase 目标吗？tracer 是垂直切片吗？
- `--plan` / `--plan-check` 门禁真能红吗？（造一个违规输入实测）
- 决策核销：D-NN 在 PLAN 里有落点吗？Auto Decisions 是否集中在一处？

## exec（执行格）

- 执行端有没有越权（审批图纸 / 重做调研）？偏差 R1-R4 走通了吗？
- git 纪律：逐文件 staging、禁 clean、禁 stash 有没有被脚本/门禁兜住？
- SUMMARY 原子块是落盘不 commit 吗？commits 实测了吗？
- TDD 顺序守住了吗？analysis-paralysis 守卫在吗？

## verify（验证格）

- 三层倒推 TRUE→EXIST→WIRED 每层都有产出吗？真相四态用对了吗？
- 有没有「不信 SUMMARY」的独立取证？gap 编号闭环了吗？
- 人工项恒发清单机制还在吗？自评盲区（SUMMARY 与实测不符）有过案例吗？

## ship（发布格）

- `release` 只落 `next` 吗？promote 默认只演练吗？（R-19/R-20）
- 打包与可追溯（R-11/R-12）：版本清单、指纹、装回本机三步齐吗？
- `git add -A` 会不会扫进不该发的运行期产物？（.planning/、.issue/ 已 ignore 吗）

## 两类判据

**不完善**：承诺了但没做、做了但只做一半、边界情况没兜住、失败路径静默吞掉。
例：门禁 `catch {}` 后返回通过；hint 指向不存在的文件。

**造轮子**：仓里/全局技能里已有权威实现，又新写了一份；或为不存在的需求做设计。
判法：① `Grep` 同能力关键词于 `skills/`、`tools/`、`~/.agents/skills/`；
② 查 reference-map.md 有没有对应上游实现；③ 三步都无果才允许新造（留痕）。

## issue 落盘模板

```markdown
# ISSUE-NNN · <一句话标题>

- 格子: <stage> | 类别: 不完善 | 造轮子
- 证据: <file:line> 或 <命令输出摘录>
- 规则依据: <用户规则/AGENTS.md/ledger 条目原文一句>
- 建议: <一句修法；只写建议不改代码>
- 对抗裁决: keep | drop（附裁决理由一句）
```

编号取自 `next-issue-id.mjs`；取号后立即写文件（编号即文件名）；
同步在 `.issue/INDEX.md` 追加一行：`ISSUE-NNN | <stage> | <类别> | <标题> | <日期>`。
