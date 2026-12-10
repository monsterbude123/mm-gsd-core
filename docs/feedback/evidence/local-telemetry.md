# 证据一：本机遥测实测（可复算）

> 数据源：`~/.agents/mm-gsd-tools.jsonl`（由 mm-gsd 自己的 `mm-gsd-tool-telemetry.mjs` 落的行）。
> 本文件里的每个数字都能用下方脚本在**任何装了 mm-gsd 的机器**上复算（路径不同则数字不同，形态相同）。

## 1. 复算脚本（Python 3 标准库，无依赖）

保存为 `recompute_telemetry.py`，在**任意目录**运行：

```python
#!/usr/bin/env python3
"""复算 mm-gsd 遥测里的三个数：子代理派发 / 同一方向的重复派发 / 复用标记可得性。

用法: python recompute_telemetry.py [遥测文件路径]
默认路径: ~/.agents/mm-gsd-tools.jsonl
只依赖 Python 3 标准库。
"""
import json
import os
import re
import sys
import collections
import datetime

ROUND = re.compile(r"[一二三四五六七八九十\d]+轮")
GAP = datetime.timedelta(minutes=30)


def load(path):
    rows = []
    with open(path, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            line = line.strip()
            if not line.startswith("{"):
                continue
            try:
                rows.append(json.loads(line))
            except Exception:
                pass
    rows.sort(key=lambda r: r.get("ts", ""))
    return rows


def direction(brief):
    """去掉轮次词与空白后的方向键。"""
    return re.sub(r"\s+", "", ROUND.sub("", brief or ""))


def cluster(strings):
    """把「互为前缀」的方向键并成一簇（同一评审对象的不同轮次）。"""
    uniq = sorted(set(strings))
    groups = []
    for key in uniq:
        for group in groups:
            if key.startswith(group[0]) or group[0].startswith(key):
                group.append(key)
                break
        else:
            groups.append([key])
    return groups


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/.agents/mm-gsd-tools.jsonl")
    if not os.path.exists(path):
        sys.exit("遥测文件不存在: " + path)

    rows = load(path)
    subs = [r for r in rows if str(r.get("tool", "")).lower() in ("task", "agent")]
    print("遥测行数 %d；子代理派发行 %d" % (len(rows), len(subs)))

    # ① 复用标记可得性 + 实例身份字段
    with_resume = [r for r in subs if r.get("is_resume") or r.get("resume_src")]
    identity_keys = ("instance_id", "agent_instance", "session_id", "instance")
    has_identity = [r for r in subs if any(k in r for k in identity_keys)]
    print("① 带 resume 标记的子代理行 %d/%d；带实例身份字段的行 %d/%d"
          % (len(with_resume), len(subs), len(has_identity), len(subs)))
    print("   子代理行字段全集:", sorted({k for r in subs for k in r}))

    # ② 完全相同 brief 被派发多次
    fam = collections.Counter((r.get("brief") or "").strip() for r in subs)
    repeat = [(k, v) for k, v in fam.items() if v > 1]
    print("② 完全相同 brief 被派发多次的:", repeat if repeat else "无")

    # ③ 同一方向（同一评审对象的不同轮次）被派发多次
    groups = cluster([direction(r.get("brief")) for r in subs])
    for group in groups:
        members = [r for r in subs if direction(r.get("brief")) in group]
        if len(members) < 2:
            continue
        ts = [r.get("ts", "")[:19].replace("T", " ") for r in members]
        types = [r.get("subagent_type") for r in members]
        gap = ""
        if len(members) >= 2:
            first = datetime.datetime.fromisoformat(members[0]["ts"].replace("Z", "+00:00"))
            last = datetime.datetime.fromisoformat(members[-1]["ts"].replace("Z", "+00:00"))
            gap = "；首末相隔 %.0f 分钟" % ((last - first).total_seconds() / 60)
        print("③ 方向「%s」派发 %d 次%s；类型 %s；时间 %s"
              % (group[0][:40], len(members), gap, types, ts))

    # ④ 项目维度规模（近似 mm-gsd thrash 口径：同一会话窗口内同一文件读 >= 3 次）
    by_proj = collections.defaultdict(list)
    for r in rows:
        by_proj[r.get("cwd", "?")].append(r)
    print("④ 按项目：调用 / 派发 / 会话内重复读盘文件数")
    for cwd, rs in sorted(by_proj.items(), key=lambda kv: -len(kv[1]))[:5]:
        dispatches = [r for r in rs if str(r.get("tool", "")).lower() in ("task", "agent")]
        reads = collections.defaultdict(list)
        for r in rs:
            if str(r.get("tool", "")).lower() == "read" and r.get("target_path"):
                reads[r["target_path"]].append(r.get("ts"))
        thrash_files = 0
        repeat_reads = 0
        for _, ts in reads.items():
            ts.sort()
            count = 0
            prev = None
            for t in ts:
                stamp = datetime.datetime.fromisoformat(t.replace("Z", "+00:00"))
                if prev is not None and stamp - prev > GAP:
                    count = 0
                count += 1
                prev = stamp
                repeat_reads += 1
            if count >= 3:
                thrash_files += 1
        print("   %5d 次调用 / %3d 次派发 / 重复读盘文件 %4d 个 / 读盘重复次数 %5d   %s"
              % (len(rs), len(dispatches), thrash_files, repeat_reads, cwd[-50:]))


if __name__ == "__main__":
    main()
```

**本机运行结果（2026-12-10）**：

```
遥测行数 2918；子代理派发行 19
① 带 resume 标记的子代理行 0/19；带实例身份字段的行 0/19
   子代理行字段全集: ['bg', 'brief', 'cwd', 'is_resume', 'prompt_head', 'resume_src', 'subagent_type', 'tool', 'ts']
② 完全相同 brief 被派发多次的: 无
③ 方向「对抗评审skill-harvest」派发 3 次；首末相隔 61 分钟；类型 ['general-purpose', 'general-purpose', 'general-purpose']；时间 ['2026-12-09 07:49:20', '2026-12-09 08:25:00', '2026-12-09 08:50:01']
④ 按项目：调用 / 派发 / 会话内重复读盘文件数
    2030 次调用 /  12 次派发 / 重复读盘文件   19 个 / 读盘重复次数   491   .../mm-workspace
     361 次调用 /   4 次派发 / 重复读盘文件    0 个 / 读盘重复次数    28   <workspace>/open-ai-canvas
     286 次调用 /   3 次派发 / 重复读盘文件    1 个 / 读盘重复次数    18   .../ai-short-studio-monster-2
     167 次调用 /   0 次派发 / 重复读盘文件    2 个 / 读盘重复次数    27   <agent-home>/.minimax/workspace
      65 次调用 /   0 次派发 / 重复读盘文件    0 个 / 读盘重复次数     6   <workspace>/holy-agents-kits
```

> 遥测文件会随使用继续增长，行数会变；**形态**（0/19 带 resume 标记、同一方向 3 次全新实例、
> 重复读盘数百次）不会变。跑一次即可在自己机器上核对。
>
> 路径已匿名化（`<workspace>` = 工作区根，`<agent-home>` = agent 用户目录）——本仓有公开远端，
> 反馈不该带某一台机器的目录形状；复算只需要脚本与口径，不需要具体路径。

**最热文件（另一口径：整个项目内同一 `target_path` 的总读次数，不切会话窗口）**：

```
2030 次调用 | 最热文件被读  83 次 | tools/check_office_ui.py                     (.../mm-workspace)
 361 次调用 | 最热文件被读  13 次 | scripts/measure-deploy-profile-sizes.mjs     (open-ai-canvas)
 286 次调用 | 最热文件被读  36 次 | skills/skill-harvest/scripts/gen-tickets.py (ai-short-studio-monster-2)
```

> 83 次里既有「同一实例反复回看」（正常），也有「换实例后重读同一文件」（浪费）。
> 脚本④的「读盘重复次数」把两者混在一起；要分开，需要缺口②的实例身份字段。

## 2. 关键事实逐条（可 grep 复核）

| 事实 | 复核命令 | 期望 |
|---|---|---|
| 子代理行**没有**实例身份字段 | `grep -n "instance\|session_id" ~/.agents/hooks/mm-gsd-tool-telemetry.mjs` | 无命中（或仅注释） |
| `is_resume` 依赖宿主暴露的来源键 | `grep -n "is_resume\|resume_src\|385 行实测" ~/.agents/hooks/mm-gsd-tool-telemetry.mjs` | 命中 hook 注释里的说明 |
| 复用率在本机「不可得」 | 见上面脚本的 ① | `0/19` |
| 遥测聚合只观测不判红 | `grep -n "观测面\|不判红" skills/mm-gsd-loop/references/telemetry-aggregate.mjs` | 命中 |
| 复用率与 thrash 已被实现 | `grep -n "computeEfficiency\|reuseRate\|thrash" skills/mm-gsd-loop/references/telemetry-view.mjs` | 命中（**我们第一版反馈里漏了这两条，已在主报告 §0 更正**） |
| read_first「全部读完」措辞 | `grep -n "全部读完" skills/mm-gsd-exec/SKILL.md` | 命中「不是可选项」 |
| 热复用措辞 | `grep -n "热缓存复用\|保留已建立的代码树" skills/mm-gsd-loop/SKILL.md` | 命中 |
| I-036 已记录的失败模式与数字 | `grep -n "0.58\|前 7 轮每轮新开" skills/mm-gsd-loop/SKILL.md` | 命中 |
| 合法新开白名单 | `grep -n "合法新开白名单" skills/mm-gsd-loop/SKILL.md` | 命中「仅三种」 |
| 团队形状 | `grep -n "稳定团队制\|模块数 + 1" skills/mm-gsd-loop/SKILL.md` | 命中 |

## 3. mm-gsd 侧既有资产清单（我们核对过，避免「你缺规则」这种误报）

| 已有机制 | 位置 | 说明 |
|---|---|---|
| 稳定团队制 / 团队形状 | `mm-gsd-loop/SKILL.md` 派活纪律 | 模块数 + 1；「子代理实例数 ≫ 这个形状 = 复用失效，先查派发再继续」 |
| 合法新开白名单（仅三种） | 同上 | 白名单外新开 = 浪费，复盘时逐个对账 |
| Worker 热复用 / 方向变更也不例外 | 同上 | 优先 resume 原 Worker |
| Judge 冷隔离（判据是「冷于修复者」） | 同上 | 不等于「每轮必须新开」 |
| 评审员按方向固定（I-036） | 同上 | 每方向实例数 = 1，全程复用；复用走 `task_append` |
| 跨票热复用（REQ-81） | 同上 | 同 phase 同模块连续票优先 resume 前票 Worker |
| 派工必附锚点（给锚不给地图） | 同上 | 预审/verify 必须附 `<interfaces>` 摘要或 file:line |
| 单票时长 ≈ 20 分钟基线 | 同上 | 超时先问为什么（票太粗 / 复用失效 → 重读盘） |
| L1/L2/L3 分档 | `mm-gsd-plan-check/SKILL.md` | L2 → 机器门 + 增量销号，**复用熟悉本模块的 Worker，不冷启 Judge**；L3 → Judge 冷隔离 |
| 多轮核销复用上轮 Judge | `mm-gsd-plan-check/SKILL.md` | resume 失败 → 新开并**只喂工件**：发现清单 + 已核销状态 |
| 上下文占用自报 | `mm-gsd-exec/SKILL.md` | 子代理收口汇报带上下文占用量 |
| `mm-gsd context-pack` | CLI | 静态提取 export/interface 签名，生成紧凑 `<interfaces>` 块 |
| 复用率 + context-thrash 观测 | `telemetry-aggregate.mjs` / `telemetry-view.mjs` | 已实现（观测面） |

**结论：规则不缺，缺的是「在本宿主上测得出来」+「测得出来之后会响」。**
