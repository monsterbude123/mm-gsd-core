# AGENTS.md — mm-gsd-core 的开发规则

> 本仓库用 mm-gsd 的标准要求 mm-gsd 自己。所以这份文件很短——
> 每条纪律都在 `.agents/rules/ledger.json` 里有台账条目并挂了可跑的门禁。

---

## 这是一个环,两个入口

改动 mm-gsd 的所有路径最终都汇进同一个环。**入口分两个,格子共用**——
拆成两套流程只会让度量与门禁各写一遍,实际上二者共用同一个发布动作和同一批门禁。

```
入口 A:主动改动                     入口 B:收到问题
  ↓                                    ↓
discuss → plan → exec → verify    observe / inbox → issue
       ↓                                    ↓
       └──────────────→ fix ←──────────────┘
                          ↓
                   ★ 沉淀(distill)
                          ↓
                  release → 覆盖安装
                          ↓
                   health → 回到 observe
```

| 环上的格子 | 谁填 | 纪律挂在哪 |
|---|---|---|
| 改动的方案 / 计划 / 开发 / 验证 | `.planning/` 五步环 | 各 SKILL.md;PLAN 有 `--plan` 门禁 |
| 显式校验一份计划(能不能开工) | `mm-gsd-plan-check` 技能 | 机器判据(`--plan-check`)+ 独立预审 → 结论与退出码 |
| 问题从哪来 | `observe` / `inbox` | R-04 遥测门禁 |
| 修复 | `fix` | R-01 证据;R-13/R-14 报修不假绿 |
| 沉淀 | `distill` | R-02(挂不上门禁不许 active) |
| 发布 + 覆盖安装 | `release` | R-11 打包、R-12 可追溯 |
| 每次提交前 | `health --fast` | 全部 active 规则(跳过四条慢门禁) |
| 批次 / phase 收尾 | `health` | 全量(含慢门禁) |

**这三个格子原来都是空的**——有事实、没命令、也没挂门禁的纪律。列出来是为了不让它被当成不存在:

- **回退**:已填。走 `git revert` 对应提交 → 发新版本 → **先晋级到 `next` 自测 → 确认无误再晋级到 `latest`**。
  没有「该不该退」的判据之前**不接自动回退** —— 那是拿一个不可靠的判断去保护不可逆的动作。
- **预发布通道**:已填。两条 npm 标签:`next` = 刚发出来的那份(要新功能的人装它),
  `latest` = 给不想读文档的人的默认(必须指向最稳那条,不是最新那条)。
  `release` 发完自动把新版本钉到 `next`;`mmc promote <版本> --execute` 秒级晋级到 `latest`
  (不重新构建、不重跑发布链)。**发版只落 `next`**:npm publish 默认落 `latest`,
  那样「发个版」会把正式通道一起带走 —— 2026-10-22 真发 0.4.1 时就是这么发生的。
  **promote 默认只演练** —— 不加 `--execute` 一次 registry 都不碰:
  改公开的 npm 标签是外部副作用,「批 promote」是人保留的动作,工具不该自己按下扳机(**R-20**)。
  **R-19** 盯着 `next` 不得比 `latest` 旧 —— 标签靠人维护就会自己腐烂,门禁要当场抓住。
- **生效确认**:已填。闭环认的是「交付物被消费」,不是「问题消失」——
  所以 **close 不是不可逆终态**:同一个根因又以同一把尺子出现,`observe` 会自动把那条 issue
  拉回未解决(GitHub 侧 `reopen`,本地状态改回 `reopened` 并记下复发日期)。
  判定交给**事实本身**(遥测里失败消息的聚类键与关掉时留的证据逐字比),不交给某个环节手填的
  「已验证」字段 —— 人工写的那行字不构成证据。
  **代价**:从现在起关 issue 有副作用了 —— 拉回是自动的,撤掉这个机制得回头处理历史的 reopen 记录。

## 角色分工(执行端只施工,审批归验收)

本仓自己跑这套五步环,所以分工对自己也一样生效:

- **角色边界三层**:构造期工具白名单(发卡裁剪:discuss/plan 无 Bash/Edit,复核子代理纯只读卡
  `mm-gsd-plan-reviewer`)+ 散文纪律(SKILL.md)+ 工件门禁(`--plan-check`/漂移门)。
  复核发现以文本返回,PLAN-CHECK 工件由调用方落盘 —— 「只读子代理」从散文变物理。
- **计划也要被复核**:写计划的人不自己审 —— 预审派一个**全新上下文的只读子代理**做(照 mm-gsd-verify 的
  「执行前预审」节),产出 `.planning/<NN-MM>-PLAN-CHECK.md`;`status` 不是 `passed` 就不许进执行。
  机械判据(`--plan`:前提存在性、载量、批图、决策核销)与判断层(预审)各管一半。
  复核强度按规模分级(L1/L2/L3,见 mm-gsd-loop「规模」节):**L3 重型计划或跨模块变动**才启用
  Judge 冷隔离(全新只读上下文);**L2 常规迭代**走机器门 + 增量销号核对,可复用熟悉本模块的 Worker。
  机器判据对三档一视同仁 —— 分级减的是仪式,不是验证。
- **想知道「这份计划现在能不能开工」,跑一条命令就行**:`node ~/.agents/skills/mm-gsd-loop/scripts/gsd-state-check.mjs --plan-check <PLAN>`
  (= `mm-gsd check --plan-check <路径>`)。它把机械判据与预审工件合成一个结论 + 退出码,
  预审没做时把该派的子代理提示词直接打印出来。别凭印象回答这种问题。
- **执行端(execute)是施工方,不是设计师**。照 PLAN 那张票施工,只核对自己落的与图纸对不对得上;
  **不审批** —— 图纸对不对是 verify 的活;**不重做调研** —— 本 phase 的 `*-RESEARCH.md`
  存在就先读它,调研过的结论不重查;**不重新理解项目** —— read_first 里的真理来源文件是
  核对点不是通读义务。
- **审批与审核只有别的角色做**:verify 判目标达成、判 stub 阻不阻碍目标、逐票对 verdict;
  discuss 判用户拍板(每条 D-NN 标可逆性);plan 判技术选型(`[AUTO]` 落在 PLAN 的
  Auto Decisions 一处)。执行端一插手就既越权又慢。
- **遇到图纸本身有问题**(决策错/范围错/验不验得通)→ 记偏差 + 停下升级,不自己改图纸。
- 这条纪律有门禁:**R-21** 判「phase 有研究产物却没有票引用它」→ 判红(研究落盘了没人读
  = 执行端会自己重查一遍,调研的时间花两遍)。

## 修复循环(入口 B 的细节)

```
observe ──→ issue ──→ fix ──→ distill ──→ health ──→(回到 observe)
```

| 步 | 命令 | 干什么 |
|---|---|---|
| observe | `node tools/mmc.mjs observe` | 读遥测找重复失败 |
| inbox | `node tools/mmc.mjs inbox` | 把使用方报修拉成本地 issue（接进同一条修复流）|
| issue | `node tools/mmc.mjs issue "<标题>" --evidence "<证据>" [--push]` | 带证据转 issue（**没证据不给建**）|
| fix | `node tools/mmc.mjs fix <id>` | 标记解决并跑全部门禁 |
| close | `node tools/mmc.mjs close <id>` | 关掉已修的 GitHub issue |
| distill | `node tools/mmc.mjs distill` | 复盘 → 规则 / 理论条目 |
| health | `node tools/mmc.mjs health --fast` | **每次提交前必跑**(快检);全量 `health` 在批次与 phase 收尾跑 |

### 派子代理时怎么用路由提示

本仓自己也是「主会话只做编排与验收,重活开子代理做,只传路径不传内容」。
要派哪个技能、该让它读哪些文件、这个项目的门禁是哪几条,一条命令就有:

```bash
node skills/mm-gsd-loop/scripts/gsd-state-check.mjs --route plan
```

速查是**现场从 `.agents/rules/ledger.json` 与 `budget.json` 读出来的**,不是抄进 prompt 的 ——
抄的那份迟早与台账分叉,而分叉没人发现。用户项目里没有台账时,它会说「没有台账」,不补写。

**本仓不给自己的 agent 卡发指针卡**:指针卡是给使用方的宿主(ZCode / Claude Code)用的,
分发通道是 `node skills/mm-gsd-loop/scripts/mm-gsd-install.mjs --agents-only`,
只写指路与边界,不接管用户已有的卡。

### 闭环两端

**使用方报修**（随包分发，agent 在任何项目里都能跑）：

```bash
npx mm-gsd-core report "<标题>" --evidence "<复现命令或报错>"
```

多个 `--evidence` 合成一条 issue —— 同类问题一次报清楚，别拆成三条让维护方做三次上下文切换。

**维护方闭环**：`inbox` → `fix` → `release` → `close`。

`close` 只作用于已 `fixed` 且带 `github:` 行的 issue。本地 fixed 而 GitHub 没关，
`inbox` 会再拉一遍，`close` 会明确说"别当成已闭环"。两边状态不同步是常态，
所以门禁不假设它同步，而是每次都去 GitHub 读回真实状态。

`close` **不是终态**:同一个根因又以同一把尺子出现，`observe` 会自动 reopen 那条 issue
（GitHub 侧拉回未解决，本地状态改回 `reopened` 并记下复发日期）。见上文「生效确认」那一格。

---

## 不可协商的三条

**1. `mmc health` 必须绿才能进 main。** 它逐条执行台账里每条 active 规则挂的检查。
逐次提交跑 `--fast`(全量实测 24.3 秒/次,逐次跑会吃掉上下文);全量留到批次与 phase 收尾 ——
**贵的门禁不在每次改动里跑**。
不绿就是没门禁了,不是"门禁坏了可以绕过"。

**2. 体积只报不拦,别为了「看起来小」而删。** `budget.json` 现在没有任何硬顶
(2026-10-26 退役 `fileCaps` 与 `maxTotalFiles`,理由见 `docs/theory.md` T-16)。
硬顶逼出的删除大多不是去脂肪,是「为凑行数做等价交换」——把该有的内容压成注释、
把该拆的模块塞进邻居文件。**该写就写,该拆就拆;唯一标准是读起来顺不顺。**

**3. 挂不上门禁的规则,只能进 `candidates`,不能进 `active`。**
这是台账的元规则（R-02）。写成散文但没检查的纪律,和没写一样——
本仓库的历史已经证明:写了没门禁的纪律会在真实项目里原形毕露。

---

## 发布部署(改完 mm-gsd 之后)

```bash
node tools/mmc.mjs sync            # 开发期:仓库 → ~/.agents/skills/
node tools/mmc.mjs release --patch  # 发布:门禁 → 版本 → 提交/标签 → npm → 钉 next → 推 GitHub → 装回本机
node tools/mmc.mjs promote 0.4.1    # 演练晋级(默认不碰 registry);真晋级加 --execute
npx mm-gsd-core doctor             # 看装的是哪一版、有没有漂移(doctor 属于发布出去的 CLI,不是 mmc)
```

**`~/.agents/skills/` 只能通过这条流程更新,不许手工 cp。** 手工拷的东西没有版本清单,
出了问题说不清是哪一版。安装会写 `~/.agents/skills/.mm-gsd-install.json`
(版本 / 来源 / 时间 / 每个技能的指纹),doctor 拿它和当前包比对,漂移会报出来。

**`sync` 装的是仓库副本,和 npm 包不完全一样**(仓库多带 `skills/mm-gsd-board/ui/` 源码,
npm 包按 `files` 白名单把它排掉了)。要对齐「用户拿到的那一份」,走 npm 通道带版本号装
(`npm i -g mm-gsd-core@<版本> && npx mm-gsd-core install --yes`)或让 `release` 的最后一步从 npm 装回。
**别用 `npx mm-gsd-core update` 补装刚发的版**——update 走 latest 通道,只会装回旧的正式版,
不会带来刚发到 next 的那份(2026-12-03 实测装回 0.7.22)。装回验收认 manifest 的 `source`
字段等于 `npm:<name>@<版本>`,sync 的 repo 来源过不了这道判据(I-030)。

`release` 的最后一步是**从 npm 装回本机**,不是从仓库装 —— 这样装回来的就是别人会拿到的那一份,
不会出现「本地改了没发出去」的错觉。

**两条通道各给谁用**:`next` 是刚发出来的那份(要新功能的人装 `mm-gsd-core@next`),
`latest` 是给不想读文档的人的默认。`release` 只动 `next`,`promote` 才动 `latest` ——
所以「发了但还没敢放出去」和「已经放出去」是两件可分开的事,回退才有落脚点。

**发布环上人只保留三个动作**:产品取舍、批 promote、异常升级(循环卡住 / 成本触顶 / 安全事件)。
其余全部 agent 驱动 —— 每个版本必须能被一句话退掉,所以人的价值在快速否决,不在批准。
「批 promote」是这三个动作里唯一会**立刻改到公开 registry** 的,所以 promote 默认只演练:
agent 只能把命令摆出来,按下扳机得是人显式说「晋级」。

---

## 参考系:概念模糊时去 GSD Core 查

> **mm-gsd 是 GSD Core 的极简蒸馏版。概念模糊、拿不准怎么做时,先查 GSD Core 怎么做的。**

`skills/mm-gsd-loop/references/reference-map.md` 是对照表:把 mm-gsd 的每个概念映射到 GSD Core 里的
具体实现文件与决策记录(23 个门禁、100 份 ADR、4 张研究者角色卡)。

**为什么要查**:蒸馏必然丢东西,而丢掉的往往是**「为什么这么设计」**。
`docs/theory.md` 记了规律(T-01..T-14),但没记「哪些做法被否掉了、代价是什么」。
凭印象造一个做法,可能正是 GSD 那边早就踩过的坑。

**怎么查**:

1. 在对照表里按 mm-gsd 的概念查 → 打开 GSD Core 的对应文件读
2. 表里没有的概念,才去 GSD 那边翻目录;**翻到之后补进对照表**
3. 结论**落盘** —— 进 CONTEXT 的决策或提交描述。没落盘的参考等于没参考
4. 记差距:发现 mm-gsd 缺什么就补进对照表的「已知差距」

**不是照抄**。GSD 的规模是 mm-gsd 的十倍以上,它的多 phase 状态机、UI 门禁、
多 provider 集成在 mm-gsd 里没有对应场景。参考的是**判据与理由**,不是实现。

**R-17 会核对这张表**:引用的路径必须真的存在。引用失效的对照表比没有表更坏 ——
读的人会以为「已经查过上游」而直接照着编造。GSD Core 不在本机时判「没核对」
而不是判红,但会显式说出来。

**最该读的一份**:`docs/adr/5057-one-owner-per-workflow-verdict.md` ——
它记录了同一个判定在 4 处被推导、词表互不一致的完整事故。mm-gsd 没有
「一个 owner」的概念,状态词表在检查器里散落多处,这是已知的差距。

---

## 造门禁的判据(照着做,别自己发明)

> **任何新门禁上线时,必须先造一个违规输入,证明它真的会红。**

这不是形式主义。本仓库历史上最险的一次事故就是这个:
glob 匹配器坏掉时**不抛异常**,只是永远不匹配,于是按族分组的体积统计一路显示绿色对勾、静默空过。
**比没有门禁更坏**——没有门禁你知道没检查,假绿门禁你以为有。

所以:

- 匹配器 / 解析器 / 过滤器这类基础设施,**自带自测用例**(见 `check-budget` 里的 `MATCHER_SELFTEST`)
- 改门禁之后,造一个违规输入跑一遍,确认它红;再恢复,确认它绿
- 门禁自身出错时,要**明确报错**,不能 `catch {}` 吞掉后返回通过

---

## 加东西之前先问

- 这条纪律**能被机器检查吗**？能 → 写 check 挂台账。不能 → 说明为什么不能,进 `candidates`。
- 这会让系统变大吗？会 → **删掉等量的东西**。净增量为负,或者保持持平。
- 这是"这次的实现细节"还是"通用规律"？实现细节留在 git history 就够了,别写进 skill。

---

## 仓库结构与真理源

```
skills/       ← 分发给用户的产物(装进 ~/.agents/skills/)
tools/mmc.mjs ← 维护这个仓库自身的 CLI
docs/         ← 理论沉淀与复盘
.planning/    ← 本地 issue(运行期,gitignore)
```

**`skills/` 里的东西必须自洽**:模板要能通过自己的门禁(`R-05`)、
脚本要零依赖且六个模式都真能跑(`R-04`/`R-06`/`R-07`)。

**看板前端是唯一带构建的一处**:源码在 `skills/mm-gsd-board/ui/`,
产物是同目录 `../templates/web.html`(单文件,CSS/JS 全内联)。
改界面走 `npm run build:board`(根目录装 devDependencies,运行时零依赖不变),
坑与测法见 `skills/mm-gsd-board/ui/README.md`。源码不进 npm 包 —— 用户要的是产物。

---

## 已知局限(改了记得更新)

见 `README.md` 的「已知局限」。**这一节是承诺**:真跑过一轮就删一条,
发现新的坑就加一条。不要让它变成一句套话。
