<!-- mm-gsd-spec src:521389d3d02be31a self:a99a640e724d8bc4 what:spec -->

# 40 SPEC: readable-spec

## Problem

Phase 40 给人读输出一条完整的两形态通道：discuss 确认后落人读 SPEC，plan 拆票后落人读 TICKETS；人类直接编辑它们，经两段式回写与工件同步。
- 做：SPEC/TICKETS 渲染与落点（`--what spec|tickets` 两阶段）；两段式 import（干跑列影响面 → 确认 → 原子写回 + `.bak-mmgsd`）；只读节与保留区；双哈希 stale 检测；六条机器门；两 SKILL 各 ≤8 行指针 + `references/spec-sync.md`。
- 不做：不接 issue tracker（GitHub/Linear 的 ready-for-agent 标签与原生阻塞边）；不做每票一文件的外部 agent 分发形态；不补宽重构 expand-contract 纪律（上一次对比的另一真空，另立）；不改 `mm-gsd-loop/SKILL.md`（已 149/150 行，物理容不下新教法）。

## Solution

- **REQ-83**：用户要一份能直接读、直接改的需求说明，而不是机器工件；SPEC 是同一份内容的人面。
  做完长什么样：`docs/specs/<NN>-<slug>.md` 存在、章节可读、无 file:line 噪音、带内容指纹。
- **REQ-84**：拆的票要有人看得懂的形态——标题、阻塞边、交付内容、验收清单，而不是只有 `files_modified` 与 verify 命令。
  做完长什么样：`.planning/<NN>-TICKETS.md` 与 PLAN 票一一对应、阻塞边可读、验收清单可勾、无 file:line。
- **REQ-85**：人改看得懂的 SPEC/TICKETS（需求、阻塞边、验收），改动要进工件，而不是被下次渲染覆盖。
  做完长什么样：`--check` 指出人改与工件的差异；`--import --dry-run` 列影响面；确认后原子写回留 `.bak-mmgsd`；只读节被改判红指回 CONTEXT。

## User Stories

- 作为用户（快速确认需求落地情况）与团队（入库可读），我需要用户要一份能直接读、直接改的需求说明，而不是机器工件；SPEC 是同一份内容的人面，以便看到`docs/specs/<NN>-<slug>.md` 存在、章节可读、无 file:line 噪音、带内容指纹。 [REQ-83]
- 作为用户（看这批做什么、先后顺序）与执行编排（改阻塞边后回写 `depends_on`），我需要拆的票要有人看得懂的形态——标题、阻塞边、交付内容、验收清单，而不是只有 `files_modified` 与 verify 命令，以便看到`.planning/<NN>-TICKETS.md` 与 PLAN 票一一对应、阻塞边可读、验收清单可勾、无 file:line。 [REQ-84]
- 作为用户（改完即生效）与后续 agent（读到的工件是人确认过的版本），我需要人改看得懂的 SPEC/TICKETS（需求、阻塞边、验收），改动要进工件，而不是被下次渲染覆盖，以便看到`--check` 指出人改与工件的差异；`--import --dry-run` 列影响面；确认后原子写回留 `.bak-mmgsd`；只读节被改判红指回 CONTEXT。 [REQ-85]

## 决策摘要

- **[D-01]** reversible — 工件唯一真相：SPEC/TICKETS 是带双哈希指纹的派生人读件；阻塞边人改经两段式 import 回写，其余人改一律判红指回工件
- **[D-02]** reversible — 落点：SPEC → `docs/specs/<NN>-<slug>.md`（入库给团队）；TICKETS → `.planning/<NN>-TICKETS.md`（不入库，与 PLAN 同域）
- **[D-03]** reversible — 每 phase 一文件，不设行数硬顶；大文件解法是按节查询子命令（`--list`/`--ticket <id>`），拆分只留给「独立分发给外部 agent」的真需求
- **[D-04]** reversible — 档位：L3 必须产 SPEC；L2/L3 必须产 TICKETS；L1 零工件（L1 产了不拦，多余不判红）
- **[D-05]** reversible — file:line 三层口径：CONTEXT/PLAN 有（PLAN 的 `files_modified` 是并行安全契约），SPEC/TICKETS 一律禁
- **[D-06]** reversible — SPEC 每条 User Story 行必须带 `[REQ-N]` 且该 REQ 在 REQUIREMENTS.md 存在；未映射的故事必须先落新 REQ
- **[D-07]** reversible — 测试接缝进 SPEC 的 `## Testing Decisions（接缝）` 人读节，不设机器门
- **[D-08]** reversible — 门禁生效边界：由 STATE frontmatter `spec_contract: "40"` 声明采用（缺省=不采用）；挂载点 = `--plan-check`（phase 级一次、多票去重）与默认检查「已声明且 ≥1 SUMMARY」；未声明的 phase 与合成夹具零判定
- **[D-09]** reversible — 双哈希指纹与渲染 fail-closed：产物头记 `src:<sha16>`（源工件内容）与 `self:<sha16>`（仅渲染区正文，不含保留区）；`check` 分别判「源已变」（须重渲染）与「渲染区被人改」（红）；`render` 见 self 不符即拒写（exit 非零），`--force` 才覆盖并 warn
- **[D-10]** reversible — 自举次序钉死：T1 渲染器 → T3 phase 40 自渲染 dogfood（用新渲染器产出 40 自己的 SPEC/TICKETS）→ T2 六门上线（`depends_on: T3`）
- **[D-11]** reversible — 两形态的节契约与回写模型：SPEC 的 Problem/Solution/User Stories/决策摘要/Out of Scope 为**只读渲染**（分别渲染自 domain、mining 四问、D-NN、deferred）；Testing Decisions/Further Notes/人注为**保留区**（人填、不计 self、不判定）；TICKETS 的标题/交付/验收/票号为只读渲染（自 `parsePlan` 的 title/action/verify/done），**阻塞边可写**（import 回写 PLAN `depends_on` 并重推导 wave），人注与勾选为保留区；**语义改动一律回 discuss 改 CONTEXT 再重渲染**，人读面不得绕过机器判据
- **[D-12]** reversible — import 遇未知 `REQ-NN` 判红、不自动补：提示先在 REQUIREMENTS.md 落 REQ（或回 discuss）再 import

## Testing Decisions（接缝）

## Out of Scope

- issue tracker 直发（to-spec/to-tickets 的 ready-for-agent 标签、原生阻塞边）——本 phase 只做本地文件形态。
- TICKETS 每票一文件形态（`.scratch/<slug>/issues/NN-*.md`）——等「独立分发给外部 agent」的真需求。
- 宽重构 expand-contract 序列纪律——与 to-tickets 对比发现的另一真空，另立 phase。
- 三位 phase 号的 repair-gates 口径（旧 deferred，无行为风险）。

## Further Notes
