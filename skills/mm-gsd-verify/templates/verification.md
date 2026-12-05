# VERIFICATION.md 模板(独立验证报告:只认证据,不认自述)

```markdown
---
status: passed
phase: 01
score: 4/6
---

<!-- status 封闭三态,一次只写一个:passed / gaps_found / human_needed。
     写成 "passed | gaps_found | human_needed" 是错的 —— 那是选项说明,不是值,照抄即被判非法。
     人工项非空时禁止 passed;score 是 VERIFIED truths 数 / 总数(含 override)。 -->

## Observable Truths

| # | Truth(用户视角) | 状态 | 证据 |
|---|---|---|---|
| T1 | 导出的 CSV 能被 Excel 正确打开 | ✓ VERIFIED | tests/export.test.ts:18 通过 |
| T2 | 大表导出不耗尽内存 | ⚠ PRESENT_BEHAVIOR_UNVERIFIED | 流式写入已接线(w:42),未实测 10w 行 |
| T3 | ... | ✗ FAILED | ... |
| T4 | ... | ? UNCERTAIN | 拿不到证据,如实标注 |

状态词表:✓ VERIFIED(有行为证据)/ ⚠ PRESENT_BEHAVIOR_UNVERIFIED / ✗ FAILED / ? UNCERTAIN

## Artifacts(三层:exists → substantive → wired)

| Artifact | exists | substantive | wired | 判定 |
|---|---|---|---|---|
| src/export/csv-writer.ts | ✓ | ✓ 212 行 | ✓ 被 handler import 且调用 | VERIFIED |
| src/export/formatter.ts | ✓ | ✗ "Only 8 lines" | ⚠ 未被引用 | STUB / ORPHANED |

## Data Flow

<输出值 → 数据源回溯;链终于硬编码/mock/静态数据 → 标 HOLLOW_PROP>

## Behavioral Spot-Checks

- 探针 1:`node -e "..."` → 实际输出 vs 期望(探针在自己的进程跑,不信 SUMMARY 的 PASS 标记)
- 探针缺失的条目 = 缺口,列下方 Gaps

## Requirements Coverage

<!-- verdict 封闭词表:VERIFIED / FAILED / ORPHANED / DEFERRED。gap 改判 Deferred 时,
     REQ 行必须从 ✗ FAILED 改为 DEFERRED 并在证据列写明改判依据(引用 CONTEXT deferred 编号);
     ✗ FAILED 悬空 + status: passed 会被门禁判红 —— FAILED 悬空 = 判据退出追踪。 -->

| REQ | Verdict | 证据 |
|---|---|---|
| REQ-3 | VERIFIED | T1 |
| REQ-7 | ORPHANED | 映射到本 phase 但无任务认领——必须出现在报告里 |

## Gaps(编号 G-{phase}-{N},修复计划引用 gap_id)

- gap_id: G-01-1
  truth: T3
  reason: <为什么失败>
  artifacts: [{path: ..., issue: ...}]
  # 修完后:resolved_by: <plan/commit> + 证据,对账关闭,不重新诊断

## Deferred Follow-Ups(later/future 类反馈 ≠ 缺口,不生成修复计划)

- <test/idea/deferred_at>

## 重验记录(R 票收口时逐票追加;格式机器可判,勿改形状)

<!-- 每张点修 R 票收口时追加一行:`- Rk: passed — 重验 <truth 名>`(k 与票号一致,如 R1);未过写 failed。
     全部 R 票 passed → phase 状态回 shipped(checker 推导读本节)。 -->

- R1: passed — 重验 <truth 名>

## Human Verification Required(机器验不了,恒发不省略)

<!-- 人工项只兜「机器验不了」,不兜「没做」。内容等于某条阶段完成判据时不得挂这里:
     做成可验证的(PLAN 票 frontmatter criteria: S<N>,verify 证明它),或登记 gap。
     纯人工确认兜尾(判据已由票实现、只差人眼过一遍)可加尾注 criteria: S<N> —— 门禁核对该阶段有票认领。 -->
- [ ] 视觉:导出按钮 hover 态 —— 期望:<>;怎么算过:<>
- [ ] 端到端:真实浏览器下载流程 —— 期望:<>
```

生产纪律:
- 每条结论附 file:line 或命令输出;占位文本("TBD"/"待补")= 报告未完成。
- 债务标记(TBD/FIXME/XXX 且无 issue 引用)→ 阻断级发现进 Gaps。
- 写完自检:frontmatter status 与正文结论一致(人工区非空 → 只能 human_needed)。
- PLAN 票 frontmatter 有 criteria: S<N> 时:truths 表给该阶段判据一行判定(描述或证据列引用 S<N>);判不了 → 如实 gaps_found,别用 passed 盖。
