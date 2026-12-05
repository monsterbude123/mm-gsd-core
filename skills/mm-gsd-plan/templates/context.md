# CONTEXT.md 模板(phase 的决策真相源,写一次,后续只追加不重写)

```markdown
**Gathered:** <日期>
**Status:** Ready for planning

<domain>
本 phase 的领域边界:做什么、不做什么。类别从本 phase 实际讨论中涌现
(CLI phase 有 CLI 节、UI phase 有 UI 节),不用预定义模板。
</domain>

<decisions>
锁定的实现决策,每条编号 D-NN,phase 内唯一。规则:
- 只放用户在意且有多个合理答案的决策(灰区);技术路线由 agent 定,不进这里
- 好决策 = 具体("卡片式布局,不用时间线");坏决策 = 模糊词("现代简洁")
- 下游 plan 每条 D-NN 必须被任务引用;矛盾 → 停下问人
- **每条必须标可逆性**:`reversible` / `costly` / `one-way`。没说清可逆性的决策不算被决策过
- 标 `one-way` 的必须举证:指名 migration、已发布契约或外部依赖系统。「这个很难改」不算举证

- [D-01] reversible — 认证用 JWT + 刷新令牌轮换,不用 session
- [D-02] one-way — 列表用卡片式布局,不用时间线。撤销需要 migration 03-02 把既有时间线页改写
</decisions>

<specifics>
具体引用:文档/spec/ADR 链接(canonical refs)。用户在讨论中引用的任何文档立即记入。
无外部 spec 时显式写 "No external specs",不许静默省略。
</specifics>

<deferred>
范围蔓延与"以后再说":不丢失、不实施。规划时禁止实现这里的条目。
- 记录:导出 CSV 功能(用户 2026-10-13 提出,独立 phase 处理)
</deferred>

<sequencing>
阶段划分与顺序依据(phase 预计 ≥3 张 PLAN 票时必须填;depends_on/wave 从这里派生;
顺序依据引用具体事实或约束,不写「一般来说」)。表头固定六列,阶段行以 S0/S1 开头:
| 阶段 | 内容 | 票 | 顺序依据 | 完成判据 | 可并行 |
|---|---|---|---|---|---|
| S0 | 决策与边界 | 41-01 | 后两阶段都要读它的 D-NN | CONTEXT 冻结、无待决灰区 | 否 |
| S1 | 模板与指导语 | 41-02 | 依赖 S0 的决策落点 | 三处工件指向同一节名 | 是 |

完成判据的连线(I-041):该阶段的「票」列指向的 PLAN 要在 frontmatter 写 criteria: S<N> 认领,
verify 证明判据,VERIFICATION 给判定行 —— 判据没被任何票认领时,phase 不能因票全绿而宣布完成。
</sequencing>

<mining>
深挖需求的五行答案(28-07/D-13,39-01/D-01):落 REQ 前先答四问并标明来源(用户原话 / 文档:<ref> / 既有决策:<D-NN> 三选一),每条 REQ 一块;没有 <mining> 节的老项目豁免。
### REQ-51 示例需求
- **真实需求**: 用户要在没有 agent 的时候也能看到进度
- **谁消费**: 用户每天打开一次;交付验收时看一眼
- **什么时候会废**: 核心流程改成推送式进度后就没人再看
- **做完长什么样**: 打开 URL 能看到五步环与欠账,不用问 agent
- **来源**: 用户原话「我希望不用每次都问 agent,打开页面就能看到当前进度和欠账」
</mining>
```

维护规则:
- discuss 阶段产出;planning 前冻结;执行中只读。
- 每 phase 一个新的 CONTEXT(决策编号 phase 内唯一);跨 phase 通用的决策升进项目级文档。
