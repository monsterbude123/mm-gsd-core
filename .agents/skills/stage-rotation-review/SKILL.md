---
name: stage-rotation-review
description: 定时轮换评审五步环的一个格子：每轮从 discuss/plan/exec/verify/ship 选一个与上次不同的阶段做详细评审——先加载用户全局规则作基准，结合 git commit msg 增量更新项目演化理解（落 .issue/ 不入库），逐条 issue 落盘前先自审核证据、再派独立子代理对抗评审（宁可推翻不可放行），主攻不完善与造轮子，最后编号落盘 .issue/ISSUE-NNN.md。当用户说跑一轮阶段评审、轮换评审、定时评审，或定时任务触发时加载。触发词：阶段评审、轮换评审、五步环评审、定时评审、不完善、造轮子。
---

# stage-rotation-review · 五步环阶段轮换评审

替你在**一轮**里换格评审五步环的一个格子，产出经过自审与对抗评审的编号 issue。
不归它管：不修代码（发现的问题只落 issue，修复走 fix 环）、不写 `.planning`、单轮只评一个格子。

## 主轴：一轮 = 7 步，按序走完即退出

1. **选格** —— 跑 `next-stage.mjs next` 拿 stage；完成判据：stdout JSON 的 `data.stage` 属五格且 ≠ 上次（幂等：本轮 `land` 前重复跑返回同一格）。
2. **载规则** —— 读 `~/.trae-cn/user_rules/` 下全部 `rule-*.md` + 仓根 `AGENTS.md`；完成判据：后续每条发现都能引用具体规则条目。
3. **读演化** —— 跑 `understanding.mjs get` 取锚点（null 则取最近 20 条 commit 起步），用它到 HEAD 的范围读 commit msg、提炼演化方向，**追加**一节到 `.issue/UNDERSTANDING.md` 后跑 `understanding.mjs set` 记下新 HEAD；完成判据：新节含 commit 范围与方向判断，旧节一字不动。
4. **评审** —— **先跑 `open-issues.mjs --list`**：状态非 `open` 的条目（`done`/`wontfix`/`dup`）**直接跳过，不再重新审计**（重复审计是最贵的浪费，这正是状态列存在的理由）；然后按 `references/review-checklist.md` 逐项评该格的 SKILL/scripts/门禁/文档（先过一遍 `references/execution-lessons.md` 的证据纪律），产出 issue 草稿；完成判据：每条草稿带可复核证据（file:line 或命令输出）。
5. **自审** —— 只列证据逐条核对：证据真实？规则依据在？与 `.issue/INDEX.md` 已有条目重复？（**同根因若已 `done` = 已修，不要重报；仍 `open` = 算重复**）站不住的删或降级，不补写新结论。
6. **对抗** —— 派一个全新上下文子代理，喂 `references/adversarial-brief.md` 任务书 + 草稿与源文件路径（不带自审倾向，按 execution-lessons 条 9 死判据核草稿无比较级/排序词）；完成判据：拿到逐条 keep/drop 裁决表（裁决行数 = 草稿条数）+ 至少 2 条盲区。
7. **落盘** —— 过双审的草稿：`next-issue-id.mjs` 取号（取号后立即写文件，编号即文件名）→ 写 `.issue/ISSUE-NNN.md` → `.issue/INDEX.md` 追加一行**（第 2 列状态必须写 `open`，6 列齐全，否则 `open-issues.mjs` 判红）** → **必跑** `next-stage.mjs land`（零发现也要跑，否则轮换卡在原格）。

**状态词表与归属**：`open` 待处理 / `done` 已修复并实测验证 / `wontfix` 决定不修（正文写理由）/ `dup` 重复（正文引被重复的 ID）。
**评审方只写 `open`（落新 issue 时）；把 `open` 改成 `done` 是修复方的活** —— 修完必须回写状态并附实测证据（命令 + exit code），否则下一轮评审仍会把它当待办重新审计一遍。状态改错或漏改由 `open-issues.mjs` 的列数/词表/双向对账门禁兜底。

**分叉**：对抗全推翻 → 0 issue 也算完成，`land` 照跑；脚本报 `state_corrupt` → 按其 hint 重建状态再跑；首跑无锚点 → 走步骤 3 的 null 分支；发现的问题想直接修 → 停，本技能只落 issue。

## §4 脚本（零依赖 Node；stdout 单行 JSON；按脚本自身位置定位仓库根，cwd 无关）

```bash
node .agents/skills/stage-rotation-review/scripts/next-stage.mjs next     # 选格（幂等）
node .agents/skills/stage-rotation-review/scripts/next-stage.mjs land     # 本轮收尾（必跑，零发现也跑）
node .agents/skills/stage-rotation-review/scripts/next-stage.mjs status   # 查看轮换状态
node .agents/skills/stage-rotation-review/scripts/understanding.mjs get   # 读演化锚点（无文件回 null）
node .agents/skills/stage-rotation-review/scripts/understanding.mjs set   # 写锚点为当前 HEAD（文件缺失则建）
node .agents/skills/stage-rotation-review/scripts/next-issue-id.mjs       # 取下一个 issue 号
node .agents/skills/stage-rotation-review/scripts/open-issues.mjs         # 待处理清单(--list 人读 / --all 全量);兼 INDEX 格式门禁,exit 1 = 索引坏了
```

## §5 参考文件

- `references/review-checklist.md` —— 五格各自的评审面、不完善/造轮子判据、issue 模板
- `references/adversarial-brief.md` —— 对抗子代理任务书（宁可推翻不可放行）
- `references/execution-lessons.md` —— 实操经验（两轮蒸馏：证据绑定快照、拆半诊断、锚点一致性、跨格发现）

> 反馈：本技能随 mm-gsd-core 仓库走。发现问题开 issue：https://github.com/monsterbude123/mm-gsd-core/issues
