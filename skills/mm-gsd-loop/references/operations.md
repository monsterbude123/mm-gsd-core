# mm-gsd-loop 运行细节(正文外迁的知识,按需读;正文留指针)

> 本文件是 SKILL.md 的知识层:只在对应分支才需要的内容。判据语义与 SKILL.md 正文同源,改这里必须同步改正文指针。

## 门禁分层采样(贵的门禁别放在每一步)

| 层 | 什么时候跑 | 跑什么 |
|---|---|---|
| 票级 | 每张票做完 | **本票的便宜检查**(具名测试 / 单文件 / 单入口)—— 票级 verify **不许**是全量套件 |
| 批级 | 一批票全做完 | 批级检查**跑一次**;失败**一次修完**,再跑一次(≤2 轮) |
| 全量 | phase 收尾 | 全量套件 + 全量 health(仓库自己的 `mmc health`) |

**批量收尾**:一批实施完 → 跑一次批级检查 → 失败按票归还(本票失败由该票 exec 修;非本票失败由编排层开修复票派单 —— phase 11 D-03,别让单票 exec 决定别的票怎么修)→ 再跑一次(≤2 轮)。
**不做**「改一处 → 修一次 → 测一次 → 提交一次」:逐次循环里的重复检查没有新证据,只吃上下文。逐次提交可以(提交很便宜),但**贵的门禁不在票里跑**。

## 运行日志与工具遥测

**检查器每跑一次就自动记一行**到 `~/.agents/mm-gsd-runs.jsonl`(用户目录,跨项目可比)—— 之前让 agent 手工追加,实测跑完整个项目一个文件都没有:需要自觉的探子等于没有探子。遥测写失败也绝不阻断流程。每条记录带 mm-gsd 的版本号(`ver`)—— observe 靠它把「当前版本还活的失败」与「更早版本的历史累计」分开排行。不想被记录就设 `GSD_TELEMETRY=0`。

聚合视图(诊断入口,加 `--all` 看全部项目):`node ~/.agents/skills/mm-gsd-loop/scripts/gsd-state-check.mjs --stats`。
它报三样:**门禁失败率**、**同一项目反复失败的次数**(≥3 次 = 死锁嫌疑)、**高频报错类型排行**。字段含义跑 `--help` 看。

**每次安装 mm-gsd 后手动清一次这个日志文件**:它记的是上次安装前的使用历史,旧语义混进 `--stats` 会误导;自动清不可追溯,所以程序里刻意没这个开关 —— 要清就手动删。

工具遥测的**记录器**是纯观测面:只 append 一行 JSON 就 exit 0,永不阻断、永不进模型上下文;但同一份遥测上的**复用纪律判定**会判红并让 `--stats --tools` 退出码非 0(记录器不阻断,判定会阻断):聚合看 `node ~/.agents/skills/mm-gsd-loop/scripts/gsd-state-check.mjs --stats --tools`(grep 次数 / 派发角色 / 近似时长 —— 时长是近似值,单票时长按各实例分段归集(窗口 = 实例首段 → 该实例的下一次派发,末次标「进行中」;仍是近似:本机无实例结束信号);复用纪律判定有**两条红条件**:①同方向多实例且不命中三种合法新开 ②同 phase 实例总数超过团队形状(模块数+1)—— 命中即判红并给出 phase/票/方向/实例数;证据只到推断档时只报疑似、不可得单独计数,不影响退出码)。隐私:只记工具名与命令头(截 140),不记文件内容全文;`GSD_TOOL_TELEMETRY=0` 全停。

## 报修(卡住时把坑报回去,不要自己将就)

**什么时候该报**(这三条不是你的项目的问题,是 mm-gsd 自己的 bug,别绕过去):
- 门禁红了,但你确认输入没错
- 两处指令自相矛盾,你要自己挑一个执行
- 模板照抄不改动,却判非法

```bash
npx mm-gsd-core report "<一句话说清什么坏了>" --evidence "<你跑了什么 + 它报了什么>"
```

**批量:同类问题合成一条**,多个 `--evidence`;**不同类问题分开报** —— 合成一条反而看不出哪个先修(维护方按 issue 排队修)。没有证据的抱怨不算 issue,`--evidence` 必填。**报完记下 URL** —— 命令打印的 issue 地址才是闭环凭据;没装 `gh` 或没登录时它会**非零退出**让你手动贴,那是真的没发出去。展开用法(`--evidence-file`、dry-run)跑 `mm-gsd-report.mjs --help`。

## 多 worktree 并发(默认不做)

**默认不做多 worktree。** 一个项目一个 worktree、串行走完五步环,是绝大多数项目的正解;多开换来的是合并冲突和 STATE 基线过期,不是速度。只在 phase 之间真能零重叠、或同一 phase 内有大片可并行的独立任务时才开。多 worktree 属 L3 Full 通道(跨域/并行)—— 三级放行口径见下节,不必再为并发项目单独记一套豁免。

确要开,五件事:①每个 worktree 独占一个 phase(同一 phase 内一组 `files_modified` 零重叠的任务);②动手前先跑 `--worktrees` 冲突检查(在**任意** worktree 里跑,它读全局列表),有冲突就回去改 phase 切分边界 —— PLAN 没落盘就等于没检查,顺序是"plan 落盘 → 跑检查 → 才建 worktree 并派活";③`files_modified` 是跨 worktree 的唯一安全契约,必须精确到路径:共享入口(路由表、schema、类型索引、公共 util)被两个 phase 碰到,并行必冲突,这个成本要在 plan 阶段暴露,不是合并时才发现;④`files_modified` 管不到的资源(端口、数据库/迁移、共享构建产物、单例服务、测试固定端口)自己分配,写进 plan 的前置条件;⑤合并一个 worktree 后**立刻**在剩余 worktree 里重跑检查器并重读 STATE —— 合并是唯一会全局改变并行安全性的事件。

`.planning/` 是每个 worktree 各自的工作记忆,不跨 worktree 同步;跨 worktree 的事实来源只有一个——git commit history。

## 三级规模路由(状态机侧放行口径)

档位声明通道:`STATE.md` / `PLAN` frontmatter 的 `tier:` 字段(L1/L2/L3,大小写不敏感);**缺省 = L3 全环**——历史 `.planning/` 零回归。放行判据只在检查器(state-derive.mjs 的 `resolveTier` + 契约判定),本表只转述:

| tier | 检查器放行 | 不变的部分 |
|---|---|---|
| `L1 Direct` | 免全套工件缺席阻塞(STATE 声明与推导的缺席错位不拦) | 状态词表照旧校验,不新增枚举 |
| `L2 Lite` | 免票级预审收敛门(开工无 PLAN-CHECK 不判红)与 SHIP 缺席黄 | 终态仍推导 completed/shipped |
| `L3 Full` | 无放行(全环) | 缺省即此 |

建议档位(编程消费):`suggestTier({ files, risk })`(references/agent-routing.mjs,阈值与 `ROUTE_TIERS` 的 `when` 字段同源)——规模未知/超 5 文件/高风险一律 L3(fail-closed)。它是建议不是开关:改放行判据只能改 state-derive.mjs,改建议阈值只能改 `when` 字段,两处别混。

**L2 验证形态(REQ-81,与 SKILL.md 分级路由/派活纪律同源)**:L2 的验证 = 门禁转绿(batch_verify/--selfcheck/health)+ 主循环逐 REQ 对证据;独立冷 verify agent 仅 L3 或用户点名 —— 判据不放松,只是不派冷 agent 重探全仓。派活两条同源:同 phase 同模块的连续票优先 resume 前票 Worker(跨模块/跨 phase 才新开);预审与 verify 派工必附 `<interfaces>` 摘要或 file:line 锚点清单,禁开放式调查(被派方只审点名面)。

### 跨波红窗(守卫跨波变红,计划期承载)

红窗写进票面 frontmatter 的 `red_windows` 列表(`- <守卫或测试路径> | wave <N> | ticket <NN-MM> | close <判据>`,缺兑现票计划门判红,防永久豁免)。放行通道唯一:`mm-gsd commit --ticket` —— 先正常提交,失败项全落该票清单才 `--no-verify` 重试并标注受控放行,清单外失败 exit 2 停下(细节 `node skills/mm-gsd-exec/scripts/mm-gsd-commit.mjs --help`)。phase 收尾逐条核对清单里 `close` 判据是否兑现 —— 计划期声明的红窗机器可读,收尾对账不再人工整理。

## 三层门禁(各管一段,互不替代)

| 层 | 时点 | 管什么 | 强度 |
|---|---|---|---|
| **宿主 hook**(PreToolUse) | 命令执行前 | 守卫:破坏性 git(reset --hard / clean -f / stash drop / force push / 删分支 / 全量 checkout)与**越 cwd 的递归删除**(rm -r 族;放行边界=cwd 之内与系统 Temp 之内两支柱,各自整棵子树;其他删除形态如 PowerShell Remove-Item / find -delete 目前不拦);工具遥测:纯记录每次工具调用(零上下文污染) | 环境级,agent 无法绕过 |
| **gsd-state-check**(每步收尾) | 工件写完 | 工件契约 + 状态一致性 + 假完成信号 + **交付缺口** | 流程级 |
| **gsd-state-check `--plan`** | PLAN 落盘 | 四件套 + read_first 完整性 / fails_when 失败方向 / files_modified 可解析 / 任务预算 / 决策保真 | 流程级 |
| **gsd-state-check `--phases` / `--worktrees`** | 并行开工前 | depends_on 环与波次 / 同波次零重叠 / 跨 worktree 文件与 REQ 冲突 | 流程级 |
| **git pre-commit** | 提交那一刻 | 入库前的工件 | 环境级,但有冲突风险 |

**真正不可替代的是第一层**:那些危险命令不是"提交了错东西",是根本不该执行——后面几层都拦不住(没有 commit 发生)。文本纪律里那串 git 禁令,只有它能机器化。阻断时给出理由和更安全的替代(丢工作用 stash / 要存 WIP 用分支 / 强推用 --force-with-lease)。真需要执行时:改写命令避开匹配,或临时禁用该条 hook。

安装(可选,影响该宿主的全部项目;先确认你接受"不能再随手 reset --hard"):

```bash
node ~/.agents/skills/mm-gsd-loop/scripts/mm-gsd-install.mjs   # 自动探测宿主并按各家格式安装
```

### 改判据前先找既有契约(E1,2026-12-06 对抗审批定案)

**收窄判据比放宽难**:判据写着"失败"时,最容易顺手把一条**既有契约**判成失败。
实例:stage/commit 的判据第一版写成 `staged === 0` 即失败 —— 但既有契约明写「路径不在磁盘且不在
索引 → 跳过不报错(新文件还没落盘属正常)」「退出码 0 = 暂存动作完成(跳过不算失败)」。
照第一版发版,「纯 skip(全未落盘、无忽略)」这条既有契约就被静默破坏了。

**动作**:改任何判据之前,先问「这条判据收紧后,有没有哪条既有契约被它判成失败」。
找到了 → 判据要写成**能区分两者**的形式(例:`staged === 0 && ignored.length > 0` ——
被 gitignore 挡住是硬伤,纯 skip 照旧 exit 0),并配一条**反向孪生**断言钉住既有契约路径仍绿。

**为什么这条纪律值得单列**:门禁的判据是**收紧**的(把更多情况判红),而收紧的副作用落在
**旧契约**上 —— 旧契约没有测试,新判据的红会先砸在它身上。收紧时必须同时钉住旧契约路径。

### 判据的输入形状照真实工件定(E2,2026-12-06 对抗审批定案)

新判据的**输入形状**必须来自真实工件,不来自想象。实例(两轮):①deferred 条目按「连续汉字 ≥3 字」
切分 —— 中文被标点切开,「导出」「功能」两段都 <4 字,强命中判据一条都不成立;读真实工件才发现
deferred 条目是「`**粗体关键词**:说明文字」形状。②REVIEW_PROMPT 的上限句写成硬编码数字,而常量
在别处 —— 双载体必然漂移(T-20),后来被 R-36 门禁当场抓到(提示词写 5/40、常量是 3/30)。

**动作**:写判据前,先打开**真实工件**看它长什么样(不是模板,不是想象);夹具照抄真实产出的逐字样本。
**适用范围**:`docs/theory.md` T-22 原本只写「格式的生产方不在版本控制里时」这一窄场景 ——
现在扩到**任何新判据**:判据作者看不到窄场景的警告,就会重犯。

安装器已适配的宿主与 hooks 落点:

| 宿主 | 技能 | 宿主 hook(守卫 + 工具遥测) |
|---|---|---|
| ZCode | 主仓原生(`~/.agents/skills/`) | ✅ `~/.zcode/cli/config.json` → `hooks.events.PreToolUse`(需 `hooks.enabled: true`) |
| Claude Code | ✅ → `~/.claude/skills/` | ✅ `~/.claude/settings.json` → `hooks.PreToolUse` |
| Codex | ✅ → `~/.codex/skills/` | ❌ 跳过(hooks 由插件托管,直装会与插件冲突) |
| Trae / Cursor | ✅ → 各自 `skills/` | ❌ 跳过(未验证 hooks 机制) |
| MiniMax | — | ❌ 跳过(未发现 skills 目录约定) |

用别的宿主?只要它读 `SKILL.md`,把 `~/.agents/skills/mm-gsd-*` 链到它的技能目录即可;hooks 那层对照它的文档手动加 PreToolUse 条目即可(守卫/遥测脚本本身是宿主无关的 node)。

## pre-commit 门禁(可选,多数项目**不建议装**,先查再装)

它的阻断项(status 契约 / commits 纯数字 / 占位文本)已被 **gsd-state-check 完全覆盖且更强**(检查器读全量工件并推导状态,pre-commit 只看 staged 的那几个文件),所以它**只剩一个独特价值:防止坏工件进入 git 历史**。若你不需要这层保险,只装检查器就够——文件流不进 git,工件污染不进历史。

⚠️ **装之前必须先查 `git config --get core.hooksPath`。** 若项目已指向 `.husky`(或任何现有目录),**本门禁不可安装**:它靠 `git config core.hooksPath .githooks` 生效,而 `core.hooksPath` 只能指向一个目录,改了等于**整体顶掉项目现有门禁**(husky 的 commit-msg / pre-commit / pre-merge-commit / pre-push 全部失效)。部分项目还在 `package.json` 的 `prepare` 脚本里自动重设该值,改完会被下一次 install 打回。

确认目标项目**没有**任何现有 hooks 体系时,才可用下面两条(不装也能用,纯文本纪律):

```bash
mkdir -p .githooks && cp ~/.agents/skills/mm-gsd-loop/hooks/pre-commit .githooks/pre-commit
chmod +x .githooks/pre-commit && git config core.hooksPath .githooks
```

阻断:SUMMARY 缺 `status: complete|halted` 或 `commits` 非纯数字;VERIFICATION 的 status 非法;警告:工件含占位文本。跳过单次用 `--no-verify`(想清楚为什么)。已有门禁体系的项目**不要叠加**——要加只能**追加到现有 hook 文件内**,不换 hooksPath。

## 编排层失效模式(你会怎么偷懒,逐条自查)

1. 把"跑完了"当"完成了"——verify 没 PASS 就 ship。
2. 每步产出留在对话里不落盘,下次会话全丢(STATE/CONTEXT/SUMMARY 才是记忆)。
3. STATE 越写越长,最后没人读(它是 <100 行的 digest)。
4. 中断时不写 HANDOFF,下次从零猜。
5. fast 通道做到一半发现是大事,硬着头皮降级做完(应该停下转完整循环)。
6. 修复回路超预算还继续盲修(2 轮不成就该找根因)。
7. 派活时替子代理把活想一遍 —— 那是它的工作,不是你的。你只给路径与目标。
8. 把流程记忆 commit 进业务目录、或对被 exclude 的 `.planning/` 硬 `git add -f` —— 越权污染共享契约。
9. 逐次循环:改一处 → 修一次 → 测一次 → 提交一次,贵的门禁插在每次改动里 —— 那是重复检查、没有新证据、只吃上下文。
10. 拿自查 + 抽查当对抗审查用 —— 两者都只验计划内形状;带判据的机器门发布前要另派独立上下文攻计划外形状(判据形态见仓库 `docs/theory.md` T-24,源码仓有)。
11. 判据只写单元级断言 —— CLI 接线(遮蔽、输出通道、挂载点)永远测不到;有进程级表面的判据至少要一条 spawn CLI 断言退出码的负例(T-24)。
12. 改了源不重渲染派生件 —— 派生件指着旧源,自检红或静默错;判「是否耦合」看指纹/hash,不是凭感觉(T-20 + T-24)。

## 发版失败恢复(release 断在半路)

`mmc release` 是七步串行。**版本号在第 2 步就写进 package.json 并在第 3 步入库** —— 所以从第 2 步起,`release --patch` 就不能再重跑(它会从已改的版本号再 bump 一次)。断在哪一步,以 release 输出的 `N/7` 步骤号为准(人眼可判)。

断在第 6 步(push 权限拒绝 `Permission to <repo> denied to <user>`)时,本地已提交+已打标、npm 已发。补法只走 6、7 两步,不碰版本号:

1. 推送换成本机 keyring 里**仓库属主**那份凭据(PowerShell;git-bash 用 `export GH_TOKEN=$(gh auth token --user <owner>)`):`$env:GH_TOKEN = gh auth token --user <owner>`,再 `git -c credential.helper= -c "credential.helper=!gh auth git-credential" push --force-with-lease origin main --follow-tags`
2. 复核远端标签:`git ls-remote --tags origin | findstr v<版本>` 必须有输出(push 返回 0 ≠ 标签在远端)
3. 补第 7 步从 npm 装回,核对 `~/.agents/skills/.mm-gsd-install.json` 的 `source` 字段等于 `npm:<name>@<版本>`(不是仓库副本)

MUST:断点以 `N/7` 步骤号判定,第 2 步之后不许 `release --patch` 重跑。MUST:补推后用 `ls-remote` 核对标签真到远端。MUST:装回后读 manifest 的 `source` 字段核对。
NEVER:断在第 2 步之后重跑 `release --patch`(版本号被再 bump 一次)。要么补步,要么用**显式版本号**重跑:`mmc release <已写入的版本>` —— 代码里 `version !== pkg.version` 为假时不改写版本(release-flow.mjs:166-173)。
NEVER:把「权限拒绝」直接当「真没权限」——先分账号错还是真没权限,两者修法完全不同。

push 被本仓守卫拦「直接推保护分支」:守卫 `skills/mm-gsd-loop/hooks/guard-dangerous-git.mjs:48`(注释)与 `:53`(判定)写明 `--force-with-lease` 不拦。发版推 main 属该出口的正当用例(历史不改写),不是绕过守卫。

断在第 5 步(钉 next 失败)→ 版本已在 npm,补 `mmc promote <版本> --channel next --execute`(release-flow.mjs:211 提示原文「补一次:mmc promote <版本> --channel next --execute」)。两步都**不需要重跑 release**。

断在第 7 步(装回失败)→ npm 已有,补装**只能走 npm 通道**,不许 `mmc sync`:

```bash
npm i -g mm-gsd-core@<版本>        # 必须带版本号:不带 = latest 通道(可能是旧版,实测曾装回 0.7.22)
npx mm-gsd-core install --yes      # install 脚本有交互提问,--yes 跳过
```

然后核对 `~/.agents/skills/.mm-gsd-install.json` 的 `source` 字段等于 `npm:mm-gsd-core@<版本>`(:134 的验收判据)。**`mmc sync` 补不了这一步**:sync 装的是仓库副本,source 写 `repo:<路径>`,照它做版本号绿了但来源判据永远不达标 —— 旧提示「下次 mmc sync 会补上」(release-flow.mjs 0.7.32 及之前)是错的,I-030 已修。另注意顺序坑:npm 装完**不要**再跑 sync,它会把 source 盖回 repo。

**装回 404 ≠ 没发出去**:publish 与 dist-tag add 都报成功后,registry CDN 有约 2-3 分钟复制延迟 —— 立刻 `npm view <pkg>@<版本>`(连 `--prefer-online` 也是)可能 404、dist-tags 还是旧版。0.7.33 实测:等了约 3 分钟才读到 next=0.7.33。先等再装,别把 CDN 延迟当 publish 失败去重发。

**反例(2026-12-03, v0.7.29)**:当时误以为「release 失败 = 整条重来」;实际第 3 步已提交打标、第 4 步已 publish —— 重跑会让 0.7.29 变 0.7.30、0.7.29 成孤儿。教训:**版本号第 2 步就落盘,之后一律补步或显式版本号重跑**。核对命令:`npm view mm-gsd-core versions --json | findstr 0.7.29`(发过才有)。
**反例(同次)**:git 凭据存的是 `monsterbude`,仓库属 `monsterbude123`,首推即拒;当时误以为「没权限 = 换 remote 或放弃」,实际是 helper 里账号错,`gh auth token --user <owner>` 覆盖即可。教训:**权限拒绝先分「账号错」与「真没权限」**。核对命令:`gh auth status`(看 keyring 里有哪些账号)。
**反例(2026-12-04, v0.7.34,close 也吃同一坑)**:`mmc close` 报 `GraphQL: Resource not accessible by integration (addComment)` —— 同一个「活动账号是 GH_TOKEN 的错账号」问题,只是这次拒的是 gh 的 GraphQL 而不是 git push。修法相同:`$env:GH_TOKEN = gh auth token --user <owner>` 后重跑 close(gh-issues.mjs 用 `gh issue close --comment`,吃的就是这个 env)。**凡 gh 报权限错,先 `gh auth status` 分账号错** —— push 与 close 是同一根因的两个面。
**反例(同次,归因坑)**:首推失败时误把「守卫拦了」和「凭据拒了」当同一件事 —— 实际守卫拦的是命令形状(push main)、GitHub 拒的是身份,两个修法不同:**先看 stderr 是 `mm-gsd:已拦截` 还是 `remote: Permission`**,再决定改命令还是改凭据。
**反例(2026-12-03, v0.7.32,装回来源坑)**:断在第 7 步后照旧文档建议跑 `mmc sync`,版本号比对绿了但 manifest source 变 `repo:<路径>`,没过自己 4 行前的 `npm:` 验收判据 —— 工具自己的提示与自己的验收判据自相矛盾(I-030)。另两个同源坑:`npx mm-gsd-core update` 走 latest 通道装回旧版(0.7.22),补装必须 `npm i -g mm-gsd-core@<具体版本>`;install 脚本有交互提问,非交互环境卡死,要 `--yes`。教训:**装回验收认 source 字段,不认版本号;sync 与 npm install 是两条通道,断点恢复只许走 npm 那条**。

## 三套 issue 体系与「已修复并发布」四层判据

本仓同时存在三套 issue,归属不同环节,**状态互不同步是常态,不是 bug**。AGENTS.md「闭环两端」讲的是单条规则;这里补的是**三套并查的视角** —— 回答「哪些还没修复并发布」这种复合问题时,四层缺一层就报不全。

| 体系 | 谁写 | 谁改状态 | 取号 | 查询 |
|---|---|---|---|---|
| `.issue/ISSUE-NNN.md` | 评审 stage-rotation-review | 评审只写 `open`;改 `done` 归修复方 | `next-issue-id.mjs` | `open-issues.mjs --list` |
| `.planning/issues/I-NNN.md` + `LEDGER.md` | 修复环 | `mmc fix` / `mmc close` | **自动**:`mmc issue` 数 `I-*.md` +1(mmc.mjs:191);`inbox` 另数一遍(gh-issues.mjs:137)—— **两处计数口径不同,别手算** | 读 LEDGER |
| GitHub issue | 使用方 `report` / `inbox` | `mmc close`(前置条件见 AGENTS.md 闭环两端) | GitHub | `gh issue list` |

**判「已修复并发布」必须过四层**(与同文件「三层门禁」无关,那讲的是门禁分段):

1. **修没修** —— 本体 `## 状态` + LEDGER 处置列。处置列词表 `open` / `fixed[ <版本>]` / `closed[ <版本>]`,**可带版本后缀**(`fixed 0.7.22`)。同一 ID 多行时**取最后一行**(I-023 有 `open` / `fixed 0.7.22` / `fixed 0.7.23(追记)` 三行)。
2. **关没关** —— 已关的本地件状态被改写成 `closed` + `closed_at`(gh-issues.mjs:193-194)。**没有 github 行的停在 `fixed` 是合法终态**:`fixed (待 distill)` 在 verification-gates 里算闭环;且 `findRecurrences` 只对有 `closedAt` 的条目生效(gh-issues.mjs:73)—— 没有关闭日期就不会被自动 reopen。
3. **发没发** —— `npm view mm-gsd-core dist-tags --json --prefer-online`。**必须带 `--prefer-online`**:npm packument 有本地缓存,不带它会读到晋级前的旧值(release-flow.mjs:70-72 有 2026-11-19 实测)。
4. **装没装回** —— 发出去 ≠ 本机生效:`~/.agents/skills/.mm-gsd-install.json` 的 `source` 必须是 `npm:<name>@<版本>`,再 `npx mm-gsd-core doctor` 看漂移。release 第 7 步的判据是「**能装**」不是「查得到」(release-flow.mjs:238-241)。

MUST:读 dist-tags 带 `--prefer-online`。MUST:LEDGER 多行取最后一行。MUST:判生效读 manifest `source` + `doctor`,不能只看 npm 上有没有。
NEVER:把「GitHub 已 COMPLETED」当本地也闭环 —— I-016/I-019 就是 GitHub 关了、本地诉求仍成立,保留为开。
NEVER:以为门禁会替你盯 `latest` 落后 —— **R-19 只判 `next` 不得比 `latest` 旧,`latest` 落后于 `next` 是合法绿**(release-flow.mjs:58-64),要晋级得人显式跑 promote。

**反例(2026-12-03)**:被问「哪些 issue 还没修复并发布」时只查了 LEDGER 状态列,漏掉:(a) I-001/I-013/I-020 停在 `fixed (待 distill)`、LEDGER 无 `closed` 行 —— 状态合法但**教训尚未蒸馏入库**;(b) 0.7.23~0.7.29 四条修复只在 `next`,`latest` 还停 0.7.22。教训:**四层各查一遍,缺一层就报不全**。

## 时效三层(自包含定义)

工件按时效分三层 —— append-only 审计工件(REQUIREMENTS / 双 LEDGER / artifact-ledger)是**冻结层,永不焚毁**;STATE 是**活跃层**,可整节改写;临时产物**从一开始就不落 .planning**(工程标准已禁项目根临时文件)。"焚毁"指清掉临时产物这回事,**只作用于临时层,不删任何审计工件** —— 与审计文化不冲突,别误读成"删历史"。

## deferred 卫生(自包含)

写 deferred 条目必须带三列——分类(可做/挂条件/关闭)+ 触发条件或关闭理由 + 归属;未分类条目是没回答过「什么时候做、谁做」的欠账,会计数并黄条提醒(未分类超阈)。存量归位走 .planning/deferred-LEDGER.md 处置台账(原件零改动,同键追加行即修正);dismissed 必须引证据(实现它的 phase / 推翻它的决策),无证据销账是假销账。
