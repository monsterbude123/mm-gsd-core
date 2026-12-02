# mm-gsd spec —— 人读 SPEC / TICKETS 双形态(教法)

> 本文件是正文外迁的知识层:SKILL 正文只留指针(带档位与次序),命令细节全在这里。
> 与 `skills/mm-gsd-loop/references/spec-sync.mjs` **同源** —— 改实现必须同步改这里,
> 反之亦然(教法写没实装的命令 = 教法是假的)。

## 两种形态,一份真相

| 形态 | 落点 | 入库? | 谁写 |
|---|---|---|---|
| SPEC | `docs/specs/<NN>-<slug>.md` | 入库(团队看) | 渲染器写只读节;人写保留区 |
| TICKETS | `.planning/<NN>-TICKETS.md` | 不入库(`.planning/` 整目录 gitignore,与 PLAN 同域) | 渲染器写只读节 + 阻塞边;人写人注/勾选 |

SPEC / TICKETS 都是**派生人读件**:真相在 CONTEXT / PLAN,人读面不新增真相。
`--slug` 只属于 SPEC 的文件名(票据名);TICKETS 固定 `<NN>-TICKETS.md`。

## 档位:什么时候必须产

| 档位 | SPEC | TICKETS |
|---|---|---|
| L3 | **必须** | **必须** |
| L2 | 不产 | **必须** |
| L1 | 不产 | 不产 |

L1 零工件(产了不拦,也不要求);L2 产了 SPEC 不判红 —— 多余不判红。
机器门是否对某个 phase 生效,由 STATE frontmatter `spec_contract: "40"` **声明式**采用(缺省不采用)。

## 六形态命令(实装的,退出码 0/1/2)

| 命令 | 干什么 | 消费源 |
|---|---|---|
| `spec render --what spec --phase <NN> --slug <S> [--force]` | 渲染人读 SPEC | **只**消费 CONTEXT |
| `spec render --what tickets --phase <NN> [--force]` | 渲染人读 TICKETS | **只**消费同 phase 的 PLAN 集合(不需 slug) |
| `spec check --phase <NN> [--self-only]` | 校验节 / US / REQ / 票集合 / 双哈希 | 产物(+ 源,`--self-only` 时不查源) |
| `spec import --phase <NN> [--dry-run]` | 阻塞边回写 PLAN + 全 phase 重推 wave | TICKETS + PLAN |
| `spec --list [--phase <NN>]` | 列 SPEC 各节与 TICKETS 票号 | 产物 |
| `spec --ticket <NN-MM>` | 打印单票只读面(标题 / 交付 / 验收 / 完成 / 阻塞边 / 人注) | TICKETS |

**没有 `--what all`**:两源不齐时语义歧义,不设。
两形态拆成两阶段是有意的:discuss 阶段只有 CONTEXT,plan 阶段才有 PLAN 集合 ——
单命令同渲染两形态,在 discuss 必然失败或产零票。

用户侧入口是 `mm-gsd spec <子命令>`;本仓内是 `node bin/mm-gsd.mjs spec <子命令>`。

### 退出码

| 码 | 含义 |
|---|---|
| 0 | 成功(含 `--dry-run` 与「无变化未写盘」) |
| 1 | 判红:源缺失 / 未知 REQ / 票集合不一致 / check 有红项 / `--ticket` 找不到票 |
| 2 | 用法错误:缺 `--phase`、`--what` 非法、`--slug` 缺失或不合法、**render 拒写**(只读渲染区被人改) |

`spec check` 的结果行:
`sections=ok|red us=ok|red reqs=ok|red tickets=ok|red src=ok|stale self=ok|red`。
`src=stale` = 源工件变了(要重渲染);`self=red` = 只读渲染区被人改了。
**产物不在场时 check 把对应判据跳过(不算红)** —— 「有没有产物」由门①②判,不由 check 判。

## 双哈希:源指纹 + 渲染区指纹

产物头一行:

```
<!-- mm-gsd-spec src:<sha16> self:<sha16> what:spec|tickets -->
```

| 字段 | 算什么 | 不符时 |
|---|---|---|
| `src` | 源工件内容 sha(SPEC 源 = CONTEXT;TICKETS 源 = 同 phase 全部 PLAN 票面按票号排序) | 「源已变」(黄)→ 重渲染 |
| `self` | **只读渲染区**正文 sha(不含保留区) | 「渲染区被人改」(红) |

**渲染区 = 人不能手改的那部分,保留区 = 人可以写的那部分。** self 只覆盖渲染区,
所以「人改正文」与「源变了」能分开判 —— 单一指纹判不出这件事。

- `render`:已有产物的 self 与现盘内容不符 → **拒写(exit 2)**,提示语义改动回 discuss 改 CONTEXT
  (TICKETS 的阻塞边走 `import`,不是手改源)。`--force` 覆盖并留 warn。
- `check`:分别报「源已变」与「渲染区被改」—— 前者黄、后者红。

## 只读渲染区 vs 保留区

### SPEC 七节(次序固定)

| 节 | 角色 | 来源 | 人能改? |
|---|---|---|---|
| Problem | 只读渲染 | CONTEXT `<domain>` | 否 |
| Solution | 只读渲染 | mining 每条 REQ | 否 |
| User Stories | 只读渲染 | mining 三问,每行带 `[REQ-N]` | 否 |
| 决策摘要 | 只读渲染 | CONTEXT 的 D-NN | 否 |
| Testing Decisions(接缝) | 保留区 | 人填 | 是(允许空) |
| Out of Scope | 只读渲染 | CONTEXT `<deferred>` | 否 |
| Further Notes | 保留区 | 人填 | 是(允许空) |

标题不识别的自定义节 = 保留区(不进 self,重渲染原样保留)。
**语义改动一律回 discuss 改 CONTEXT 再重渲染** —— 手改只读节会被 render 拒写、被 check 判红。
人读面不得绕过机器判据。

### TICKETS 每票

| 块 | 角色 | 来源 | 人能改? |
|---|---|---|---|
| `## <NN-MM> <标题>` + 票号 / 交付 / 验收 / 完成 | 只读渲染 | PLAN 的 title / action / verify / done | 否 |
| `- **阻塞边**: <票号列表>` | **唯一可写结构** | import 回写 PLAN `depends_on` | 是(经 import) |
| 人注 / 勾选 | 保留区 | 人填 | 是(重渲染与 import 都保留) |

**为什么只有阻塞边可写**:散文可写节在 CONTEXT / PLAN 里没有落点 —— 硬做就造出第二真相,
两处必有一处腐烂。阻塞边例外,因为 PLAN 的 `depends_on` 就是它的落点。

## 两段式 import:先看影响面,再写盘

```
spec import --phase <NN> --dry-run    # 段一:只列影响面,零写盘
spec import --phase <NN>              # 段二:确认后写盘
```

段一逐票列:`<票号>: depends_on [旧] → [新]; wave <旧> → <新>`。
段二做三件事:

1. 回写受影响 PLAN 的 frontmatter `depends_on`(原子写,留 `.bak-mmgsd` 备份);
2. **全 phase 重推 wave**(按回写后的阻塞边重算全部票面,不是只算被改的那一票);
3. 重建 TICKETS 并更新指纹头;人注 / 勾选原样保留。

**禁**:dry-run 之前不写盘;人确认之前不写盘 —— 无人确认的覆盖就是静默改真相。
票集合与 PLAN 不一致 → exit 1,先 `render --what tickets` 再来。
阻塞边与 wave 都与 PLAN 一致 → exit 0 且不写盘。

## 未知 REQ 判红,人负责补

产物引用了 REQUIREMENTS.md 里不存在的 `REQ-NN` → **判红,不自动补**。
处置顺序:先在 REQUIREMENTS.md 落该 REQ(REQ 是 discuss 的职责),或回 discuss 重新拍板。
自动补会让 import 静默扩范围 —— 判红是为了让人看见,不是为了让人绕过。

## 跨机器回路(CI 只读,人确认才写)

`.planning/` 整目录 gitignore —— CI 新克隆**没有源**(CONTEXT / PLAN / REQUIREMENTS 都不在仓里)。
所以 CI 的回路只有一条:

```
spec check --phase <NN> --self-only
```

`--self-only` 只验渲染区**没被人改**(self),跳过源指纹与 REQ 存在性,并出一行 note 说明跳过了什么。
CI **禁止**自动 `import`(无人确认的覆盖 = 静默改真相);CI **不改**只读节(会红)。

**CI 的合法编辑面**:

- SPEC 的保留区(Testing Decisions / Further Notes / 人注);
- TICKETS 的阻塞边行。

**团队回路**:PR 里改 `docs/specs/` 的 SPEC(只改保留区)→ 合并 → 维护者本机
`spec check --phase <NN>` → `spec import --phase <NN> --dry-run` → 确认 → `spec import --phase <NN>`。

## 按节查询(大文件不拆)

```
spec --list [--phase <NN>]     # 列 SPEC 各节(带行数)与 TICKETS 票号
spec --ticket <NN-MM>          # 打印单票只读面 + 阻塞边 + 人注
```

每 phase 一份文件,没有行数硬顶 —— 大文件的解法是**查询口**,不是拆小。
拆文件只留给「独立分发给外部 agent」的真需求。

## 教法落点(SKILL 正文只留指针)

- **discuss**:确认门通过后,L3 渲染 `spec render --what spec --phase <NN> --slug <S>`;
  L2/L3 的 TICKETS 由 plan 侧渲染;L1 零工件。
- **plan**:拆票落盘后**先** `spec render --what tickets --phase <NN>`,**再跑** `--plan-check` ——
  次序反了会撞门②(缺 TICKETS 判红)。

细节全在本文件;SKILL 正文不放命令细节(各留 ≤8 行指针,带档位与次序)。
