// spec-gates —— 人读 SPEC/TICKETS 的六条机器门(phase 40,D-04/D-06/D-08/D-11;REQ-84/85)。
//
// 判据单一来源(N10/B3):门③④⑤⑥ 全部消费 spec-sync.checkSpec() 的结构化输出
//   {sections, us, reqs, tickets:{rendered,planned,setOk}, srcOk, selfOk, notes};
//   本模块只负责「何时调用 + 档位 + 工件缺失矩阵」—— 不重写节/US/REQ/票集合判据。
//
// 生效边界(D-08):STATE frontmatter `spec_contract: "40"` 声明采用;未声明 = 零判定零输出。
//   按 phase 号阈值判定会命中既有合成夹具(94-99)—— 声明式是唯一不破坏历史的边界。
//
// 档位矩阵(D-04):①L3 缺 SPEC 红;②L2/L3 缺 TICKETS 红;L1 两者都不要求(产了也不拦)。
//   ③④⑤⑥ 只在对应工件存在时判(工件缺失由①②负责,③-⑥跳过)。
//
// 纯模块:顶层零副作用(不 import 任何 CLI 入口),import 本模块不产生文件、不执行命令。

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkSpec } from "./spec-sync.mjs";
import { reqIdsWholeText, normalizeTier } from "./ssot.mjs";

const RENDER_SPEC = "跑 `mm-gsd spec render --what spec --phase <NN> --slug <slug>` 渲染";
const RENDER_TICKETS = "跑 `mm-gsd spec render --what tickets --phase <NN>` 渲染";

/** REQUIREMENTS.md 全文里的 REQ 号(存在性口径) */
function knownReqIds(planningDir) {
  try {
    const text = readFileSync(join(planningDir, "REQUIREMENTS.md"), "utf8");
    return new Set(reqIdsWholeText(text));
  } catch {
    return null;   // REQUIREMENTS.md 缺失 → 判不了不猜(引擎已记 note),跳过存在性
  }
}

/**
 * 门④后半:SPEC 引用的 REQ 是否真的存在。
 * 引用集来自引擎的结构化输出(checkSpec 的 reqs.referenced —— 不在本模块重解析 US 节);
 * 「存在」按 REQUIREMENTS.md **全文**判定(reqIdsWholeText):baseline 行是**核销口径**
 * (那条需求已交付),不是**存在性口径**(它仍然存在);reqIdsFromText 的 baseline 过滤
 * 是核销台账的口径,拿它判存在会把已交付的需求判成「不存在」。
 */
function unknownReqs(res, planningDir) {
  const known = knownReqIds(planningDir);
  if (known === null) return [];
  return (res.reqs?.referenced ?? []).filter((id) => !known.has(id));
}

/**
 * 六门判定。
 *
 * @param {object} o
 * @param {string} [o.root] 项目根(默认 cwd)
 * @param {string} o.phase phase 号(两位以上数字)
 * @param {string} [o.tier] 档位 L1/L2/L3;非法值 fail-closed 按 L3
 * @param {string} [o.planningDir] .planning 目录(双布局:根级或 phases/<dir>/)
 * @param {boolean} o.declared STATE 是否声明 spec_contract —— 未声明 = 零判定零输出
 * @returns {{problems: string[], warnings: string[], infos: string[]}}
 */
export function checkSpecGates({ root = process.cwd(), phase, tier = "L3", planningDir, declared = false } = {}) {
  const problems = [], warnings = [], infos = [];
  // D-08:未声明 spec_contract 的 phase 零判定零输出(既有合成夹具靠这一条不翻红)。
  if (!declared) return { problems, warnings, infos };
  const pl = planningDir ?? join(root, ".planning");
  const t = normalizeTier(tier) ?? "L3";          // 非法档位 fail-closed 按 L3
  const res = checkSpec({ root, phase, planningDir: pl });

  // ---- 门①:L3 必须产 SPEC ----
  if (t === "L3" && !res.specPresent)
    problems.push(`[spec] L3 phase ${phase} 缺 SPEC(docs/specs/${phase}-*.md)—— 人读 SPEC 是 L3 的必需工件;${RENDER_SPEC}`);
  // ---- 门②:L2/L3 必须产 TICKETS(L1 两者都不要求) ----
  if (t !== "L1" && !res.ticketsPresent)
    problems.push(`[spec] ${t} phase ${phase} 缺 TICKETS(.planning/${phase}-TICKETS.md)—— ${RENDER_TICKETS}`);

  // ---- 门③:只读节标题缺失或只读正文为空(保留区允许空) ----
  if (res.specPresent && !res.sections.ok) {
    const miss = res.sections.missing.length ? `缺节 ${res.sections.missing.join("、")}` : "";
    const empty = res.sections.empty.length ? `只读正文为空 ${res.sections.empty.join("、")}` : "";
    problems.push(`[spec] SPEC ${res.specPath} 的只读节不完整:${[miss, empty].filter(Boolean).join(";")} —— 语义改动回 discuss 改 CONTEXT 再重渲染`);
  }

  // ---- 门④:US 缺 [REQ-N] 或 REQ 不存在 ----
  if (res.specPresent) {
    if (!res.us.ok)
      problems.push(`[spec] SPEC ${res.specPath} 的 User Stories 有 ${res.us.missingReq.length} 行缺 [REQ-N] 标记 —— 每条 US 必须映射到一条已落盘的 REQ(D-06)`);
    const unknown = unknownReqs(res, pl);
    if (unknown.length)
      problems.push(`[spec] SPEC 引用不存在的 REQ:${unknown.join("、")} —— 先在 REQUIREMENTS.md 落 REQ 或回 discuss(D-06/D-12)`);
  }

  // ---- 门⑤:渲染区被人改 = 红;源已变 = 黄 ----
  if (!res.selfOk) {
    // 指名被改的是哪一节/哪一票 —— 只说「被人改」等于让人自己翻源码找(人工项:提示要能定位)。
    const named = [...(res.sections?.changed ?? []), ...(res.tickets?.changed ?? [])];
    const where = named.length
      ? `被改的是:${named.join("、")}`
      : "被改的是:只读区(逐节比对不可用:源缺失或源已变)";
    problems.push(`[spec] SPEC/TICKETS 的只读渲染区被人改(指纹与正文不符)—— ${where} —— 语义改动回 discuss 改 CONTEXT/PLAN 再重渲染,不要手改只读区`);
  }
  if (!res.srcOk)
    warnings.push(`[spec] 源工件已变(指纹 stale)—— 重跑 ${RENDER_SPEC} / ${RENDER_TICKETS}`);

  // ---- 门⑥:TICKETS 票集合与 PLAN 票集合一致(按集合比,不硬编码数量) ----
  if (res.ticketsPresent && !res.tickets.setOk)
    problems.push(`[spec] TICKETS 票集合与 PLAN 不对应:TICKETS [${res.tickets.rendered.join(",")}] vs PLAN [${res.tickets.planned.join(",")}] —— 重跑 ${RENDER_TICKETS}`);

  // ---- infos:人读提示(不进 --json;机读输出保持可解析) ----
  // 只在门④ 真的在判的时候才提(有 SPEC 才有 US 行可查):L1 零工件的 phase 不该收到噪音。
  if (res.specPresent && !existsSync(join(pl, "REQUIREMENTS.md")))
    infos.push("REQUIREMENTS.md 缺失:跳过 REQ 存在性检查(门④ 只判 US 缺 [REQ-N])");
  for (const n of res.notes ?? [])
    if (n.includes("份,只校验")) infos.push(n);

  return { problems, warnings, infos };
}
