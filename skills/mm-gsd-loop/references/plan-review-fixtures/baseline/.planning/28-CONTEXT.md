---
phase: "28"
title: 看板退成点缀包 + 一键批注 + REQ 依赖网 + discuss 必须深挖需求
status: planning
updated: 2026-11-17
depends_on: "27"
---

**Gathered:** 2026-11-17
**Status:** Ready for planning

<domain>

phase 26/27 把「门禁看得准不准、诊断说得对不对」修准了。这一 phase 处理的是**另一层**:
过程看板是**需求与 phase 的运营管理界面**,不是核心流程的一环 —— 但它现在长在核心里
(脚本与模板都在 `skills/mm-gsd-loop/` 下,`mm-gsd web` 直接指向核心技能目录),
于是每轮看板改动都像在改核心,核心纪律也开始替看板操心。用户原话:
「webview 这一块内容属于需求和phase管理,并不是核心流程……做成一个点缀包,不要和核心流程强耦合,
核心流程可以不用管理这种运营管理模块」。

**2026-11-17 深挖后的发现（本 phase 扩大的原因）**：第一次 discuss 只做了「勘查 → 问 4 个灰区 →
把用户的 6 句话翻译成 5 条 REQ」,**没有对每条诉求追到底**。补做深挖后,挖出 5 处真实缺口
(批注是「审核意见」而用户要的是「作业」；没有回程摘要；包会在技能表的环里露馅；核心代码里还有
第 7 处看板硬引用；REQ 依赖图上线后大概率为空图)。用户当场指出「我没看见你深挖需求这个动作」——
**这条本身也是缺口**：mm-gsd 的 discuss 纪律只要求「捕获灰区 + 落 REQ」,没有要求「落 REQ 前先追到底」。
本 phase 把它一并修掉（REQ-63 / D-13 / 28-07），并用本 phase 自己的深挖记录（见 `<mining>` 节）做示范。

四件事:

1. **降耦合** —— 看板搬成独立 skill(`skills/mm-gsd-board/`),核心五步环只留 `annotations.json`
   这个纯数据契约(看板写、discuss/plan 消费)。看板不可用时核心照常跑。
2. **补能力** —— 一键批注落成**「作业」型**(带作业类型,消费端按类型分流到诊断/点修 R 票/REQ 补登,
   消化后回填结论摘要)、REQ 依赖关系网状图(图 + 诊断标注)、
   REQ 与技术债务的建议提示词(复制 + 一键批注)。
3. **查缺口** —— 「mm-gsd 到底支不支持消化批注」这件事,查完的结论是**已经有**:
   `skills/mm-gsd-discuss/SKILL.md:52-56` 与 `skills/mm-gsd-plan/SKILL.md:33-39` 都有
   「用户批注消化(开头必做)」,`skills/mm-gsd-loop/SKILL.md:108` 的触发表也写着
   「discuss/plan 开头消化」。缺的不是能力,是**连接与去向**:看板没有「提示词一键落盘成批注」的通路,
   批注消化完没有结论回给人,技能表里也没有能指向这条链的条目(D-05)。
4. **修纪律** —— discuss 落 REQ 前必须先深挖(REQ-63 / D-13):每条诉求追到「真实需求 / 谁消费 /
   什么时候会废 / 做完长什么样」,并由机器门盯着(挂不上门禁的纪律等于没写,R-02)。

## 最近升级点(v0.7.1 → v0.7.4)

D-01 定了:这份清单**只作 phase 文档**,不补登成 REQ、不改 req-ledger 台账。
D-13 追加:**每一行挂到已有 REQ 上**(只挂,不新建)—— 用户要的是「记录需求点」,
挂得上才看得出「这条升级是为了哪条需求」(见 `<mining>` REQ-62)。

| 版本 | 提交 | 升级点 | 对应 REQ |
|---|---|---|---|
| v0.7.1 | `341db42` | 零匹配假绿通道堵死(门禁拆三面口径);已收口票退出该票全部门禁(全量 `--plan` 25 红 → 0);observe 遥测噪声 87.6% 清掉;检查器 root 三态回落 | REQ-32…REQ-48 |
| v0.7.2 | `dac6075` | 验收阶段查出的两处口径分叉:go 收窄例词与门禁对齐(`e5d2615`)、升级说明段内相反结论去掉(`b29f0af`) | REQ-47(口径修正随 0.7.2 到达) |
| v0.7.3 | `71eed8d` | phase 27:收口判定认全两种命名约定(`6db12bb`);observe 排行按版本分两段(`38612b4`) | REQ-49, REQ-50 |
| v0.7.4 | `40bb10e` | 看板一串改造:披露式明细(`c75df8b`) → 应用壳+蛇形拓扑(`a0b67c4`) → 设计系统重做(`dfd1ba8`) → 画布主导(`c0a6411`) → 指标条折叠(`b192c75`) → 排查提示词(`970a0a8`) | —(看板改造,非需求驱动) |

npm 通道现状:`latest` = 0.7.3,`next` = 0.7.4(v0.7.4 只在 next;晋级正式通道是人的动作)。

不做什么:
- **不补登升级点成 REQ** —— 用户拍板:升级点是文档,不是需求(D-01);只挂已有 REQ(D-13)。
- **不新造「批注消化」技能** —— 能力已经存在,再造一个等于两套口径(D-05)。
- **不把 phase 级依赖折成 REQ 边** —— 「需求依赖」与「交付批次先后」是两种语义,混在一张图里就说不清了(D-02)。
- **不给 REQ 加依赖字段** —— 依赖的唯一诚实来源是工件里写着的事实(票级 `depends_on`),人肉维护的 REQ 依赖
  会立刻与票的真实顺序分叉(D-02/D-12)。
- **不拆 npm 包** —— 「点缀包」是**职责与纪律上的点缀**(目录独立、核心不依赖),不是发布上的分包(deferred)。

</domain>

<decisions>

### [D-01] reversible — 最近升级点只落 phase 文档,不补登成 REQ

**决定**:
v0.7.1 → v0.7.4 的升级点清单写进本 phase 的 CONTEXT 文档(上表),
**不**追加进 `.planning/REQUIREMENTS.md`,**不**在 `.planning/req-ledger.md` 补处置行。

**理由**:升级点是**已交付的事实**,不是待办的需求。REQ 体系在 mm-gsd 里的语义是
「要认领的诉求 + 处置台账」;把交付记录塞进去会让 REQ 覆盖门去管一批永远不会被票认领的条目
(覆盖门对没有处置行的 REQ 判红 —— 那就得为每条补一行处置,徒增账目)。
用户拍板时选了「只作 phase 文档」,理由一致:记录要留,但不进需求台账。

**可逆**:是(要转成 REQ 就是追加条目 + 补处置行,动作简单)

### [D-02] reversible — REQ 依赖边只由票级 depends_on 推导

**决定**:
REQ 依赖图的边**只**从票级 `depends_on` 推导:
票 B 依赖票 A,且 A 覆盖 REQ-A、B 覆盖 REQ-B ⇒ 连边 `REQ-B → REQ-A`(B 依赖 A)。
phase 级 `depends_on` **不**折成 REQ 边;没有边的 REQ 画成孤立节点;**不编边**。
边上标「票级依赖」,同一 phase 的 REQ 标「同组」。

**理由**:knowledge-surface 的纪律是「关联要诚实」—— 关键词交集算实关联,同组/相邻只是位置关系,
UI 必须标成「同组」而不是编一个看起来像依赖的关键词。票级 depends_on 是**工件里写着的事实**,
是唯一诚实的边来源。phase 依赖是**交付批次先后**,语义不同:折成 REQ 边会让读者以为
「REQ-B 必须等 REQ-A 的功能」,而实际只是「B 的票排在 A 的票后面」。票号写全号(`28-02`)与写短号(`02`)都认,
但短号**只在同一个 phase 内**解析(跨 phase 的短号无从判断是哪张票 —— 存量里只有一张票用了短号,
写成全号即可);实测存量(2026-11-17):`.planning/` 下 68 张 PLAN 里 depends_on 非空的有 36 张、空的有 24 张
→ 图不会是空图,但依赖稀疏处的 REQ 会画成孤立节点 —— 稀是对的:图上每一条边都站得住。

**可逆**:是(换边的来源即可;改 phase 折边是加法)

### [D-03] reversible — 看板搬成独立 skill 目录,核心只留数据契约

**决定**:
看板的脚本、模板、自测从 `skills/mm-gsd-loop/` 搬到新目录 `skills/mm-gsd-board/`;
`mm-gsd web`(`bin/mm-gsd.mjs:334`)指向新位置;看板自建一份 `SKILL.md`。
核心五步环与看板之间**只保留 `annotations.json` 这一个纯数据契约**(看板写、discuss/plan 消费)。
核心纪律**不引用看板功能**,并由机器门断言(核心五步环的 SKILL.md 里不得出现看板相关表述)。

**理由**:技能表是**从 `skills/` 目录自动派生**的
(`skills/mm-gsd-loop/scripts/mm-gsd-install.mjs:44-47`,注释明写「写死过一次,结果新增的
mm-gsd-diagnose 永远不会被链接到宿主的 skills 目录」),所以新建目录 = 自动进技能表 +
自动有 `--route board` + 自动生成指针卡,不用改任何清单。
搬完之后耦合面肉眼可见地缩到一条:`annotations.json`。
「核心不许引用看板」这条纪律必须有机器门 —— 否则下一次「顺手在 loop 里提一句看板」就会把耦合加回来
(T-17:门禁给的解法必须是自己也认的解法;R-02:挂不上机器门的纪律只能进候选区)。

**可逆**:是(搬回去即可;搬动过程中路径引用点有限,见 specifics 的清单)

### [D-04] reversible — 一键批注落成「作业」型,消化按类型分流并回填结论

**决定(2026-11-17 深挖后修订,原版只落提示词、不回写结论)**:
一键批注落盘 `annotations.json` 的字段固定为:
`text` = 提示词全文(所见即所抄)、`target` = `phase:NN` / `REQ:REQ-N` / `debt:<键>`、
`type` = 审核意见四值之一(现有的那四个,服务端白名单**一字不改**;一键批注落 `备注`)、
**`action` = 作业类型**(`diagnose` / `repair` / `requirement` / `note`,新增字段)、
`status` = `open`。
消化时**按 `action` 分流**(未收口 phase 的排查 → 诊断;已交付 phase 的细节 → 点修 R 票;
需求遗漏 → 补 REQ),消化完把 `status` 改成 `digested` **并把结论摘要回填到 `note` 字段**。
**没有 `action` 的老批注仍按 `type` 消化** —— 新字段是加法,旧批注不迁就。

**理由**:深挖发现**现有批注是「审核意见」,用户要的是「作业」**。现有四种 type
(备注 / 需求遗漏 / 方向不对 / 验收不过)的消化落点分别是「进 CONTEXT 参考 / 补 REQ / 重开决策 /
点修分流」(`skills/mm-gsd-discuss/SKILL.md:52-58`)。把「帮我查清 phase 26 卡在哪」这种作业塞进
「备注」型 → 讨论期只会当参考资料记进 CONTEXT → **活没人干,队列会烂**。
而作业的落点 mm-gsd **已经有**:点修 R 票(`skills/mm-gsd-loop/SKILL.md:276-292`,
`.planning/<NN>-Rk-PLAN.md`,批注标 digested)+ `mm-gsd-diagnose` 技能 ✓。
所以正解是**批注带作业类型,消费端按类型分流**,而不是新造一套队列。
回填 `note` 的理由:现状只有「消化完」没有「消化成什么样」——批注被标 digested 之后,
人还是得自己去翻 CONTEXT 才知道结果,等于看板没省事。
**作业类型落在新字段 `action` 上、不动 `type`**:服务端的 `type` 白名单是审核意见四值
(`skills/mm-gsd-loop/scripts/mm-gsd-web.mjs:81` 的 `TYPES`,校验在 `:379-415` 的
`TYPES.includes(type)`),改白名单 = 改既有校验语义(与 REQ-56 的「服务端只加字段不改既有校验语义」
相反),而且 `type` 是审核意见的既有维度,拿它装作业会让消费端的两套语义打架 ——
`action` 是加法(新字段),`type` 照旧,两件事各归各。

**可逆**:是(`action`/`note` 两个字段是加法;分流去向可以再调)

### [D-05] reversible — 批注消化链路在 loop 与技能表里闭合,不新造技能

**决定**:
批注消化**不新造技能**(能力已存在于 discuss/plan)。本 phase 做三件事:
① `skills/mm-gsd-loop/SKILL.md` 的触发表把「批注消化」这条写清(谁在什么时候消化);
② 看板这个新 skill 的 `SKILL.md` 写「## 完成后 → 回到 `mm-gsd-discuss` 消化批注」,
让技能表里这条链闭合(新 skill 自动进技能表,自动生成指针卡);
③ discuss/plan 的消化节按 D-04 的 `action` 分流,并在消化后回填 `note`。

**理由**:用户原话「你需要去确认 mm gsd 目前支持去消化批注的能力,没有的话就在 loop 和技能表里新增」。
查证结论:能力**有**(`skills/mm-gsd-discuss/SKILL.md:52-56`、`skills/mm-gsd-plan/SKILL.md:33-39`、
`skills/mm-gsd-loop/SKILL.md:108` 三处都在)。所以「没有的话才新增」这个条件不成立 ——
真缺的是**连接**:看板的一键批注产出要有一条明确的去处,技能表里要有条目指向它。
`checkRoutes`(`skills/mm-gsd-loop/references/agent-routing.mjs:38-60`)要求每个 `mm-gsd-*` 目录
都有 SKILL.md + 「## 完成后」小节 + 点名另一个存在的 mm-gsd 技能 —— 看板的「完成后」指回 discuss
天然满足这条门禁,不用改门禁代码。

**可逆**:是

### [D-06] reversible — REQ 依赖图按 knowledge-surface 范式做,复用看板现有画布手绘

**决定**:
REQ 依赖视图按用户指定的 knowledge-surface 四步范式做(结构化 → 图型化 → 一眼全图 → 披露式明细),
**复用看板已有的 `<canvas>` 手绘管线**(与现有拓扑板同一套:canvas 2d + rAF + dpr 感知),
**不引第三方图库**,**不运行时依赖用户级技能脚本**。

**理由**:knowledge-surface 是用户级技能(`C:\Users\septe\.agents\skills\knowledge-surface\SKILL.md`),
它的边界写得很清楚:「只管呈现范式,不产出内容」,脚本是
`node scripts/build_surface.mjs --in <语料目录> --out <产物>.html` —— 那是给静态语料用的。
看板是**实时渲染**的(每请求现读 `.planning`),不能用静态脚本;引图库会破 R-06 零外部请求与零依赖,
且 ECharts 那种 1MB 依赖之前已经被明确否掉(画布主导那次改造就是为这件事)。
范式借用,脚本不借用。

**可逆**:是

### [D-07] reversible — 技能表/环里,核心五步与可选包分栏显形

**决定**:
路由提示的「环」视图**只列核心技能**;声明了 `optional: true` 的技能包**另起一栏**
「可选包(点缀,不参与环)」。核心不硬编码任何包名 —— 可选项的判定来自包自己的 frontmatter
(`optional: true` + `entry:` + `display:` + `aliases:`),枚举复用 `discoverPacks` ✓。

**理由**:深挖发现 `buildRouteBrief` 的 ring 分支把**所有** `mm-gsd-*` 目录一律列进环
(`skills/mm-gsd-loop/references/agent-routing.mjs:142-148`)→ 看板会以「环里的一环」出现,
连它的「完成后」边都指向 discuss —— 这正是用户反对的「和核心流程强耦合」。
用户拍板:「环里只列核心五步,可选包另起一栏」✓。

**可逆**:是(渲染层改动)

### [D-08] reversible — 核心文案与代码不许点名看板命令

**决定**:
**核心** = `skills/` 下除可选包以外的文件 + `bin/`;这些文件不许出现看板的目录名或命令名
(文档、代码注释、检查器输出文案一律算);README 与 `docs/product/` 是**产品文档**,允许把它写成「可选包」
并写出命令名 —— 那是告诉用户怎么用可选包,不是核心承诺它;「看板功能」不许被核心承诺,
「批注」这个**数据契约**可以提。

**理由**:深挖补出**第 7 处耦合**,上轮只数到 6 处文档:
`skills/mm-gsd-loop/scripts/gsd-state-check.mjs:775` 的黄提醒文案写着
「N 条用户批注待消化 —— **mm-gsd web 查看**,discuss/plan 开头消化」→ 核心直接点名了看板命令 ✓。
看板搬走后这句要改成包无关的措辞(如「用批注工具查看」)✓。
边界门只扫 `.md` 的那条(规则①显示名)**不足以覆盖这处** → 所以规则②(目录名/命令名,扫所有文件)必须存在 ✓。

**可逆**:是

### [D-09] reversible — 「核心不许知道可选包」进台账 active 规则,由边界门执行

**决定**:
这条纪律写进 `.agents/rules/ledger.json` 的 **active** 区(不是候选区),
门禁 = `checkCoreBoundary`(新建 `skills/mm-gsd-loop/references/core-boundary.mjs`)。

**理由**:用户这条是**长期规矩**「你后续开发注意把这些做成一个点缀包」——
按 R-02「挂不上门禁的规则只能进 candidates」+「写成散文但没检查的纪律和没写一样」,
它必须挂机器门才能算落地 ✓。三条规则:①核心 `.md` 不许出现包的**显示名**(从 `display:` 读;
只扫 `.md`,因为 `.mjs` 里的禁则词表合法 —— `skills/mm-gsd-loop/selftests/readme-lf.selftest.mjs:221`
的 `const SUBJECT = /(本仓|我们|mm-gsd|看板|工具)/g;` 是检查 README 措辞的门禁,改了等于拆门禁);
②核心任何文件不许出现包的**目录名或命令名**(别名 `web` 太通用,不查);
③**没有包时返回 0 条** —— 核心不要求可选包存在(看板删掉,核心照跑 ✓)。

**可逆**:是(台账条目可撤;门禁可停用)

### [D-10] reversible — REQ 依赖图 = 图 + 诊断标注

**决定**:
依赖图在 D-02 的边上加**诊断标注**:①**空态说明** —— 图上无边时明写
「还没人写票级依赖(这不是『这些需求彼此无关』)」;②**孤立节点标「无人认领」**;
③同 phase 的节点用淡色底纹圈「同组 · phase NN」(位置关系,不是依赖);
④图例写清「实线 = 票级依赖;同组 = 同一个 phase 的需求」。

**理由**:用户要这张图的真实用途是**诊断**(「哪些需求没人管 / 哪条链断了」),不是看图 ✓。
数据现实:REQ 本身没有依赖字段,边只能从票级 `depends_on` 推导,而现有 60 张 PLAN 的 depends_on
**大半为空或短号** → 上线后**大概率几乎无边** → 不说清楚空态,人会把空图读成「需求之间没关系」✗。
「无人认领」的标注正是这张图要回答的问题 ✓。

**可逆**:是

### [D-11] reversible — 债务提示词必须是条件式的,且同 target 同类批注要去重

**决定**:
债务条目的建议提示词写成**条件式**（「当…时,帮我…」),不是命令式;
同一 target + 同一 `action` 的未消化批注已存在时,前端提示「已有同类批注」而不是再落一条。

**理由**:债务条目自带 `condition`(何时触发,`skills/mm-gsd-loop/references/debt-panel.mjs:87` 的
`parseDeferredBlock` 产出 `{text,kind,condition,owner,source}`)→ 照抄命令式提示词给 agent,
agent 会当成「立刻去修」而不是「条件到了再修」,语义就错了 ✓。
去重:一键批注是按钮,连点两次就会落两条一样的 open 批注 → 队列变脏 ✓。

**可逆**:是

### [D-12] reversible — 升级点清单挂到已有 REQ(只挂,不新建)

**决定**:
`<domain>` 的升级点表加一列「对应 REQ」,值只能引用**已存在的 REQ 号**;
**不**为升级点新建 REQ(与 D-01 一致)。

**理由**:用户要的是「记录需求点」——挂不上 REQ 的清单只是变更日志,不是需求账 ✓。
只挂不新建:D-01 已定「升级点不是需求」✓,两条不冲突 ✓。

**可逆**:是

### [D-13] reversible — discuss 落 REQ 前必须先深挖(纪律 + 机器门)

**决定**:
`skills/mm-gsd-discuss/SKILL.md` 增加一节「深挖需求(落 REQ 前必做)」:
每条用户诉求在写成 REQ 之前,必须先答出四个问题 ——
**① 真实需求(背后那个用户动作是什么)② 谁消费(谁在什么时候看它/用它)
③ 什么时候会废(什么情况下这东西没人用)④ 做完长什么样(可观察的结果)**;
四个答案落在 `.planning/<NN>-CONTEXT.md` 的 `<mining>` 节(每条 REQ 一块),
**确认门要连深挖结论一起复述**,不许只复述 REQ 一行。
由机器门执行:`checkRequirementMining`(新建 `skills/mm-gsd-loop/references/requirement-mining.mjs`)
在 `--plan` 时核对「本 phase 的票覆盖的每条 REQ,在 CONTEXT 的 `<mining>` 节都有四个问题的答案」;
缺一条 → 判红。这条纪律同时进台账 active 区(门禁 = `checkRequirementMining`)。

**理由**:用户当场指出「我没看见你深挖需求这个动作」——这不是执行者的疏忽,
是**纪律本身缺了这一步**:现有 discuss 只要求「捕获灰区 + 落 REQ」,
从「用户说了什么」直接跳到「REQ 怎么写」,中间那一层「这功能背后真实的需求是什么、谁用、什么时候会废」
没人负责 ✓。挖出来的 5 处缺口(批注是意见不是作业 / 没有回程 / 包在环里露馅 / 第 7 处耦合 / 依赖图会是空图)
全部来自这一层 ✓。
为什么要有机器门:纪律只写进 SKILL.md 而没人守,下一次就退回原样(phase 26 的教训:
「纪律写了但没机器门 = 没写」;R-02:挂不上门禁的规则不许进 active)✓。
为什么门禁落在 `--plan` 而不是 discuss:discuss 阶段没有票、也没有机器可核的「本 phase 的 REQ 集合」,
而在 `--plan` 时「票覆盖的 REQ」就是确切的集合 —— 判据是事实,不是自觉 ✓。

**可逆**:是(纪律节与门禁都可撤)

### [D-14] reversible — 决策声明只认带方括号的 ID(散文里的裸引用不算声明)

**决定**:
`skills/mm-gsd-loop/references/decision-gates.mjs` 的 `DECISION_LINE` 改成**要求 ID 带方括号**:
`/^(?:(?:#{2,4}|[-*])\s+|\*\*)?\s*\[([Dd]-\d+)\]/` —— 四种前缀(标题 / 列表项 / 粗体 / 裸方括号)照旧,
但 ID 必须是 `[D-NN]` 这种带括号的形式;散文里那种以 `- D-04` 开头的裸引用**不再算决策声明**。
于是三条决策契约(核销 `checkPhaseCoverage` / 可逆性 `checkReversibility` / 陈旧 `staleDecisions`)
用**同一把尺子**:「带方括号的 ID 才是一条决策」—— 核销门本来就只认方括号,可逆性门以前却更宽。
本 phase 自己的 CONTEXT 里那条长得像声明的散文 bullet 也改掉(散文不该长得像声明):
那是工件侧的对齐;门禁侧的对齐由 28-08 落地(带违规输入自证与门禁自测)。

**理由**:门禁自己的注释(:22-25)写的是「裸写 `D-01`(无方括号无标记)刻意不认」,
而代码里的 `\[?` / `\]?` 把方括号做成可选 —— **代码与自家注释相反**。
后果实测:`.planning/28-CONTEXT.md` 的 `<specifics>` 里一句散文
(以 `- D-04` 开头的 bullet)被认成决策起点 → `checkReversibility` 在标题行找不到可逆性标记 →
报「决策 D-04 没标可逆性」→ **phase 28 的每一张 PLAN 都判红,人根本没法开工**。
存量实测(探针,仓库外):旧正则命中 163 行,要求方括号后命中 162 行,差的正好是那一条散文;
命中行**全部**在 `<decisions>` 段内、**全部**带可逆性标记 —— 收紧后零假红、零漏判 ✓。
为什么不是「只认段内」:CONTEXT 缺 `<decisions>` 段时会静默放过(空集 ≠ 核验通过);
为什么不是「只认标题形态」:模板 `skills/mm-gsd-plan/templates/context.md` 给的是列表形态。
按「带方括号」收,三条契约同一口径,判据是字符形态而不是位置 ✓。

**可逆**:是(一行正则 + 自测,可回退)

</decisions>

<mining>

每个 REQ 一块,四问齐了才算挖过(门禁 `checkRequirementMining` 按这四个标签核对,缺一条判红)。

### REQ-51 一键批注(phase / REQ / 债务三处)
- **真实需求**:人在看板上把活交给 agent,不用切窗口 —— 不是「把提示词存进 notes」。
- **谁消费**:agent(discuss/plan 开头读 `annotations.json`)+ 人(看板上看谁接了、结论是什么)。
- **什么时候会废**:批注只有 open/digested 两个状态时,活没有承接者 —— 队列看着在,其实没人干。
- **做完长什么样**:看板上点一下 → 批注落盘并带作业类型 → agent 消化后批注变 digested 且**看得见结论摘要**。

### REQ-52 REQ 依赖关系网状图
- **真实需求**:回答「哪些需求没人管 / 哪条链断了」—— 是诊断表,不是装饰图。
- **谁消费**:人(排查需求覆盖)+ agent(判断某条需求能不能先做)。
- **什么时候会废**:图上线后几乎无边(现有 60 张 PLAN 的 depends_on 大半为空)→ 空图被读成「需求之间没关系」。
- **做完长什么样**:图能一眼看出孤立且无人认领的 REQ;空态明说「还没人写票级依赖」。

### REQ-53 批注消化链路在 loop 与技能表里闭合
- **真实需求**:用户提的「确认 mm-gsd 支不支持消化批注,没有就新增」—— 要的是**一个确定的去处**。
- **谁消费**:discuss/plan(读 open 批注)+ 人(知道被消化了)。
- **什么时候会废**:消化能力存在但去向模糊时,批注既不被消化也不报错,慢慢堆成垃圾。
- **做完长什么样**:四类作业各有明确去处(诊断 / 点修 R 票 / 补 REQ / 记参考),技能表里有条目指向它。

### REQ-54 看板退成点缀包
- **真实需求**:核心流程不该被运营管理界面绑架 —— 看板不可用时核心照跑,核心纪律不替看板操心。
- **谁消费**:核心五步环的使用者(agent 与人)+ 看板自己的使用者。
- **什么时候会废**:看板目录独立了,但技能表的环里它仍像一环、或检查器文案仍点名看板命令 → 耦合从缝里长回来。
- **做完长什么样**:看板在独立目录;核心任何文件不出现包名/命令名;环视图里可选包另起一栏;边界门会红。

### REQ-55 升级点只作 phase 文档
- **真实需求**:留下「这段时间升级了什么」的事实,不污染需求台账。
- **谁消费**:将来回看的人(查「这个功能是哪来的」)。
- **什么时候会废**:升级点不挂 REQ 时,它读起来像变更日志而不是需求账 → 用户要「记录需求点」落空。
- **做完长什么样**:phase 文档里有版本→提交→升级点→**对应 REQ** 的表,且不新增 REQ、不动 req-ledger。

### REQ-56 批注落成「作业」型并按类型分流
- **真实需求**:把「人的判断」变成「队列里的一件作业」,有承接者。
- **谁消费**:agent(discuss/plan 按 `action` 分流)+ 人(看板上看得见类型与状态)。
- **什么时候会废**:所有作业都塞进「备注」型 → 讨论期当参考资料记进 CONTEXT → 活没人干,队列烂掉。
- **做完长什么样**:批注带 `action`;`diagnose`→诊断、`repair`→R 票、`requirement`→REQ、`note`→记参考,四条路都通。

### REQ-57 消化后回填处理摘要
- **真实需求**:人要知道「处理成什么样」,而不是只知道「处理完了」。
- **谁消费**:人(看板批注列表)+ 后续 discuss(读上次的结论)。
- **什么时候会废**:只有 status 时,人还得自己去翻 CONTEXT/票才知道结论 → 看板没省事。
- **做完长什么样**:消化后批注的 `note` 字段有结论摘要,看板直接显示。

### REQ-58 技能表里核心五步与可选包分栏
- **真实需求**:点缀包在入口处就该看出是点缀,不是环的一环。
- **谁消费**:新用户/新宿主(看技能表选技能)+ 核心流程的使用者。
- **什么时候会废**:环把可选包也列进去 → 看板变成「流程的一步」,耦合从视图层长回来。
- **做完长什么样**:环视图只列核心技能;可选包另起一栏「可选包(点缀,不参与环)」。

### REQ-59 核心文案与代码不点名看板
- **真实需求**:核心不该替看板承诺什么,也不该知道看板的命令。
- **谁消费**:核心使用者(读核心文案的人)+ 核心维护者(改核心时不被看板绑住)。
- **什么时候会废**:文档改了、代码里的硬引用没改(第 7 处)→ 耦合从代码缝里回来。
- **做完长什么样**:核心任何文件都不出现看板目录名/命令名;检查器的黄提醒文案改成包无关措辞。

### REQ-60 边界纪律进台账 + 机器门
- **真实需求**:长期规矩要落地,不能只写在这次的工件里。
- **谁消费**:未来的维护者(改核心时自动被门禁拦)+ 纪律审计(台账 active 区)。
- **什么时候会废**:只写散文 → 下次「顺手提一句看板」就加回耦合(phase 26 的教训:没机器门的纪律等于没写)。
- **做完长什么样**:台账里有一条 active 规则 + 门禁 id;往核心塞一个字看板就被门禁判红。

### REQ-61 依赖图带诊断标注
- **真实需求**:图的用途是诊断,不是看。
- **谁消费**:人(找没人管的需求)+ agent(判断先后)。
- **什么时候会废**:空图无说明 → 被读成「需求之间没关系」;孤立节点不标 → 没人认领的 REQ 淹没在图里。
- **做完长什么样**:空态有说明句;无人认领的节点有标记;同组用底纹且图例写清含义。

### REQ-62 升级点对照挂已有 REQ
- **真实需求**:「记录需求点」= 看得出每条升级是为了哪条需求。
- **谁消费**:回看的人(查需求来历)+ 需求盘点的人。
- **什么时候会废**:只挂新增不改旧的 → 表一半有对照一半没有,读的人不信这张表。
- **做完长什么样**:升级点表每行都有「对应 REQ」或明写「非需求驱动」;不新增 REQ、不动 req-ledger。

### REQ-63 discuss 落 REQ 前必须深挖
- **真实需求**:从「用户说了什么」到「REQ 怎么写」中间,必须有一层「这功能背后真实的需求是什么、谁用、什么时候会废」——
  这一层缺了,产出的就是「用户句子的翻译稿」。
- **谁消费**:discuss 的执行者(被迫先答四个问题)+ 需求的下游(票的验收标准更贴真实需求)+ 用户(确认门能看见深挖结论)。
- **什么时候会废**:纪律只写在 SKILL.md 而没人守 → 一次赶时间就退回「直接翻译」;或者四个答案变成四句空话
  (「真实需求:满足用户需求」—— 这要靠机器门判「四个标签在且非空」+ 人工判断内容)。
- **做完长什么样**:CONTEXT 的 `<mining>` 节里每条 REQ 有四个问题的答案;`--plan` 时缺一条就判红;
  确认门复述时带上深挖结论。

### REQ-64 门禁别把散文里的决策引用当成新决策
- **真实需求**:讨论文档里会自然冒出「这条按 D-04 办」「跟 D-03 冲突」这类引用;门禁要认的是
  「**声明了一条新决策**」,不是「**提到了某条决策**」。两者混在一起 → 一句散文就把整个 phase 判红,
  人根本没法开工(这次就是这么被卡住的)。
- **谁消费**:写 CONTEXT 的人(讨论时随时引用编号)+ 跑 `--plan` 的人(被红挡住)+ 维护门禁的人
  (三条决策契约必须用同一把尺子,不然谁写谁中招)。
- **什么时候会废**:三条契约口径不齐的时候 —— 可逆性门认裸引用、核销门只认方括号,
  同一篇文档两把尺子;或者有人为了躲红把散文里的编号删掉(信息丢了,下次还得猜)。
- **做完长什么样**:决策声明一律写成带方括号的形式(模板已经这么教);散文里的裸引用不再被判红;
  门禁自测里有两条对着干的用例:「散文裸引用不判红」与「真决策少可逆性标记仍然判红」。

</mining>

<specifics>

No external specs(无外部 spec 文档)。以下是代码事实与实测证据:

**批注消化能力的现存位置(查证结果)**
- `skills/mm-gsd-discuss/SKILL.md:52-56`「用户批注消化(开头必做)」:
  读 `.planning/annotations.json`,`status=open` 的批注按 type 消化,消化后把该条 status 改 digested;
  四种 type 的落点:需求遗漏 → 草拟 REQ;方向不对 → 重开决策;备注 → 记录参考(进 CONTEXT specifics);
  验收不过 → 走点修分流 ✓
- `skills/mm-gsd-plan/SKILL.md:33-39` 同名一节
- `skills/mm-gsd-loop/SKILL.md:108` 触发表:「用户在 Web 批注后 → 默认(无参数) → open 批注 → 黄提醒「N 条待消化」;
  discuss/plan 开头消化(看板本身:`mm-gsd web`,只读 + 批注落盘)」
- `skills/mm-gsd-loop/scripts/gsd-state-check.mjs:775`:`if (openAnn.length) warn(`${openAnn.length} 条用户批注待消化 —— mm-gsd web 查看,discuss/plan 开头消化`);`
  —— **这是第 7 处耦合(代码里,前 6 处在文档里)** ✓
- `skills/mm-gsd-loop/SKILL.md:276-292` 点修(已交付 phase 的快速修复):R 票形态 `.planning/<NN>-Rk-PLAN.md`
  挂原 phase(k 递增),四件套照填,verify 重验当时没达标的那条 truth,同名 `<NN>-Rk-SUMMARY.md` 收口,
  VERIFICATION 的「## 重验记录」节逐票追加 `Rk: passed`,**关联批注标 digested** ✓;R 票上限 2 张/同一根因,
  phase 累计 ≥3 张 → 黄提醒强制升级 ✓
- 现状:`.planning/annotations.json` 2 条批注全部 `status: digested`(a-mwczv995-thre / REQ:REQ-20 / 备注;
  a-mwd359gw-160b / issue:I-002 / 验收不过)—— 没有待消化批注

**批注的写通道与 schema**
- `skills/mm-gsd-loop/scripts/mm-gsd-web.mjs:379-411` 的 `POST /api/annotations` —— 唯一写通道,
  schema 校验失败不落盘;只追加 `annotations.json`,不碰其他工件
- 落盘字段:`{ id: "a-"+Date.now().toString(36)+"-"+random, ts, target, type, text, status: "open" }`
- `target` 形如 `REQ:REQ-20` / `issue:I-002` / `phase:NN`(校验只查非空,`debt:<键>` 天然可用 ✓);
  `type` 必须 ∈ TYPES(备注 / 需求遗漏 / 方向不对 / 验收不过)
- 批注契约要加 `action`(作业类型)与 `note`(结论摘要)两个字段 ✓;服务端**只加字段不改既有校验语义** ✓

**技能表与路由(自动派生,新增目录即入表)**
- `skills/mm-gsd-loop/scripts/mm-gsd-install.mjs:44-47`:`const SKILLS = (() => { ... readdirSync(SKILLSDIR)
  .filter(d => d.startsWith("mm-gsd-") && !d.endsWith(".bak-mmgsd")).sort() ... })()`
  —— 注释明写「写死过一次,结果新增的 mm-gsd-diagnose 永远不会被链接到宿主的 skills 目录 —— 没人发现,因为少一个技能不报错」
- `skills/mm-gsd-loop/references/agent-routing.mjs:38-60` 的 `checkRoutes(skillsRoot)`:每个 `mm-gsd-*` 目录
  必须有 SKILL.md、有「## 完成后」小节、且该小节点名另一个存在的 mm-gsd 技能
- `buildRouteBrief`(`:136-149`)的 stage = 技能名去掉 `mm-gsd-` 前缀 → 新目录 `skills/mm-gsd-board/` 自动有 `--route board`
- **环视图把所有 `mm-gsd-*` 一律列进去**(`:142-148` 的 `ring = skills.map(...)`)→ D-07 要分栏 ✓
- `agent-routing.mjs:184` 的 `CARD_TOOLS` 只硬编码 discuss/plan/plan-check/verify/exec 五个 →
  新包拿默认卡面 ✓(不用改)

**核心 ↔ 看板的耦合点全集(搬家时要改的就这些)**
- `bin/mm-gsd.mjs:334` —— web 子命令指向 `skills/mm-gsd-loop/scripts/mm-gsd-web.mjs`
- `skills/mm-gsd-loop/scripts/mm-gsd-web.mjs:34` —— `const TEMPLATE_PATH = join(SCRIPT_DIR, "..", "templates", "web.html")`
- `skills/mm-gsd-loop/selftests/board-probe.selftest.mjs:21-22` 与
  `skills/mm-gsd-loop/selftests/telemetry-view.selftest.mjs:30-31` —— 各自 `join(HERE, "..", "scripts", "mm-gsd-web.mjs")`
  与 `join(HERE, "..", "templates", "web.html")`
- 三个共用口径模块的文件头注释提到看板:
  `references/debt-panel.mjs:3`、`references/req-ledger.mjs:3`、`references/telemetry-view.mjs:12`
- 核心技能里的文字提及(6 处):`skills/mm-gsd-discuss/SKILL.md:54`(批注来源)、
  `skills/mm-gsd-loop/SKILL.md:88`(看板与人类读者)、`:108`(`mm-gsd web` 入口)、`:167`(看板会计数)、
  `:278`(看板批注 type=验收不过)、`skills/mm-gsd-loop/templates/ship.md:11`(渐进披露第一层)
- **第 7 处(代码)**:`skills/mm-gsd-loop/scripts/gsd-state-check.mjs:775` 的黄提醒文案点名 `mm-gsd web` ✓
- **没有任何核心门禁读看板** —— 看板读核心工件是单向的;看板是 `annotations.json` 的唯一写通道,
  核心(discuss/plan)消费该文件 → 搬走后核心只需保留这个数据契约

**REQ 依赖图的可用数据**
- `skills/mm-gsd-loop/scripts/mm-gsd-web.mjs`:`reqs.push({ id, baseline, text, claimed: [] })`(:173)、
  `r.claimed.push(`${base} ${t.id}`)`(:198)、`r.disposition = reqState(...)`(:280)、
  `plans.push({ file, plan, goal, isRepair, wave, tickets, coversReq, coversD, check, summary })`(:200-212)
- **plan 级 `depends_on` 目前没被看板读** —— PLAN frontmatter 有该字段(如 `.planning/26-01-PLAN.md` 的
  `depends_on: []`);phase 级 `depends_on` 来自 STATE(`depByPhase`)
- ticket 级依赖在 PLAN 里怎么写:`depends_on: ["27-01"]` 这类票号列表(27-02 的 PLAN 即此形态)
- **门禁侧的坑**:`skills/mm-gsd-loop/references/worktree-view.mjs:125-146` 的
  `linked = a.depends.includes(b.id) || b.depends.includes(a.id)` 比的是**完整票号** →
  PLAN 的 `depends_on` 必须写全号(`["28-01"]`),写短号(`["01"]`)会被当成「互不依赖」→ 撞文件就误判并行冲突 ✓

**批图与四件套的机器判据(写 PLAN 时要守)**
- `skills/mm-gsd-loop/scripts/gsd-state-check.mjs:373` `if (tf.length > 5) e(...)` → **每任务 ≤5 文件**;
  `:358` 每 PLAN ≤3 任务;`:347` files_modified 非空且精确(模糊语判红);`:601` 同波次零重叠检查
- `skills/mm-gsd-loop/scripts/gsd-state-check.mjs:281-289` 的 `field()` **只取标签那一行的内容** →
  「`- **action**:` 换行再写」会被判「缺 <action>」✓(action 的正文必须落在标签同一行)
- `skills/mm-gsd-loop/references/verification-gates.mjs:135` 的 `checkTicketPremises`:
  read_first 与 verify 里引用的路径必须**磁盘上存在**或**在本任务的 `<files>` 里** →
  引用下一票才建的文件会被判「站在一个假前提上」✓(引用不存在的路径改引 `.planning/<NN>-PLAN.md`)

**knowledge-surface 范式(用户指定技能)**
- `C:\Users\septe\.agents\skills\knowledge-surface\SKILL.md`:四步 = 结构化(标题层级即结构,叶节点带一句话摘要)
  → 图型化(canvas 树/力导向,不是列表/表格/目录)→ 一眼全图(全展开不重叠、标签自动降级)
  → 披露式明细(hover 摘要 / 点开全文 / Esc 关闭)
- 「关联要诚实」:关键词交集 = 实关联;同组/相邻只是位置关系,UI 必须标成「同组」,不许编一个关键词充数
- 边界:只管呈现范式,不产出内容

**既有实测数字(可作回归基线)**
- dramagon-studio-rust 在 0.7.2 副本树上 `--plan` 红:128 → 117(只改文件名规则)→ 38(两条都改)
- 遥测 990 条记录 / 253 条失败 / 按天 41·42·13·149·8;今天还活的失败 0 条
- 本仓 `--plan .planning/*-PLAN.md` 全量:EXIT 0 / ✗ 0 处;`--selfcheck` 353 条全过(phase 27 后)

</specifics>

<deferred>

- **看板是否要能脱离核心单独发版/安装**:本 phase 只做到「目录独立 + 纪律独立」,仍随同一个 npm 包分发
  (拆包要动 `package.json` 的 files 与安装脚本,是另一件事)
- **升级点清单要不要在看板上开一个视图**:本 phase 不做(D-01 只落 phase 文档 + D-12 的对照列)
- **phase 级 depends_on 折成 REQ 边**:不做(D-02,语义不同)
- **给 REQ 加 depends_on 字段**:不做(D-02/D-10;人肉维护的依赖会与票的真实顺序分叉)
- **批注的「作业」型要不要独立成一个文件**(而不是并进 `annotations.json`):不做;
  现有契约扩两个字段(`action`/`note`)更省,拆文件会让核心多一个消费面
- **批注契约要不要单独一条机器门**(`annotation-gates.mjs`):本 phase 不做 —— 落盘形状由看板的 e2e 自测
  盯着(机器验 ✓),而消费端是 agent 的散文行为,机器判不了;R-02 的纪律门只覆盖台账里的 active 规则 ✓
- **门禁报错文案指向的 `templates/plan.md` 其实不存在**(`skills/mm-gsd-loop/templates/` 只有 ship.md /
  state.md / web.html):门禁的提示语让人去照抄一个没有的模板 —— 修它是另一件事(phase 26/27 的老账)
- **`cargo +nightly` 要不要进教法真过滤器清单**、**`echo "3 passed"` 自造标记堵不住**、
  **「教法与判据自动对账」无机器门(候选 C-05)**:phase 26 留下的账,本 phase 不碰

</deferred>
