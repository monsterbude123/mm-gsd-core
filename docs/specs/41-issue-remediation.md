<!-- mm-gsd-spec src:75c7de1155980dd2 self:7a847e522c1c04b5 what:spec -->

# 41 SPEC: issue-remediation

## Problem

只修「本地 issue 台账里仍然成立、且能落成代码门禁」的项,并同步 GitHub 状态。
不做外部基准仓库工程(I-016)、不拆巨型检查器(I-019)、不改使用侧写法漂移项(I-010/I-012)。

本轮 issue 全量清点(如实,不按文件名状态):
- I-027(新,2026-12-03):`--selfcheck` 在当前 Windows 上 1 项红 —— bash 用例把 Windows 绝对路径交给 WSL bash。门禁自身坏了,优先级最高。
- I-025(open):stage/commit 遇 gitignore 路径 `git add` 直接 exit 1,点修票的不入库产物走不通。已在本机复现。
- I-026(open,#37):PLAN 有票级 depends_on,但没有「阶段顺序推导」层;阶段序错了门禁全绿。采用方案 A(CONTEXT 增 `<sequencing>`)。
- I-021(#36)/I-022(#33):本地 fixed 0.7.22,提交 96d0e0a / 645e7d1 已在 v0.7.22..0.7.28 标签内,GitHub 仍 OPEN → 修完本轮后 close。
- I-016(#30)/I-019(#27):GitHub 已于 2026-11-19 COMPLETED,本地台账仍记「保留为开」且有具体理由 → 只同步台账事实,不在本轮动结构。
- I-010 / I-012:使用侧写法漂移,机器已逐条红,台账口径是「保留为开」→ 不动。
- I-006 / I-011:台账已 closed,issue 原件的 open 状态是审计痕迹(原件不改)→ 不动。

## Solution

- 无

## User Stories

- 无

## 决策摘要

- **[D-01]** reversible — I-026 采用方案 A:阶段顺序推导落进 CONTEXT 的 `<sequencing>` 节,不新增 `.planning/<NN>-SEQUENCING.md` 工件。理由是方案 B 会新增一条工件链,与「不新增工件链」冲突;A 只多一节,检查器仍按 CONTEXT 单文件读。
- **[D-02]** reversible — sequencing 门禁口径:phase 内 PLAN 票数 ≥3 且 CONTEXT 无 `<sequencing>` → advisory(黄,不拦);有 `<sequencing>` 时,票必须被且只被一个阶段行点名,且 `depends_on` 不得指向更晚阶段的票(红)。不对历史 phase 追溯判红。
- **[D-03]** reversible — stage/commit 对 gitignore 路径:先照常 `git add`;失败且 stderr 命中 gitignore 签名,再用 `git check-ignore -q` 二次确认 → 记 ignored 跳过并 exit 0;其他 add 失败仍 exit 1。已跟踪文件即使命中 ignore 规则也照旧走 `git add`;两处脚本必须同改,不得只改 stage 或只改 commit。
- **[D-04]** reversible — Windows 自测:bash 语法校验改为 stdin 传入(`bash -n` 不拿 Windows 绝对路径);bash 不可用时断言判红并明确报「缺 bash,语法校验无法完成」,不做条件跳过,避免零数据输入假绿。

## Testing Decisions（接缝）

## Out of Scope

- I-019(#27)拆巨型检查器:GitHub 已 COMPLETED 但本地复核仍成立;单独 phase 做,不在本轮混入。
- I-016(#30)外部仓库 E2E 基准:需要干净外部夹具与完整五步环,单独立 phase。
- I-010/I-012:使用侧写法漂移,机器已红;重开条件未触发,不改产品代码。
- 发布/晋级:本轮只做代码与门禁,不 `release`、不 `promote`(外部副作用归用户拍板)。

## Further Notes
