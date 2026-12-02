// 深挖需求机器门(28-07,D-13/REQ-63;39-01,D-01/REQ-82;39-R1 对抗加固):discuss 落 REQ 前必须先答四问并标明来源,答案进 CONTEXT 的 <mining> 节。
// 判据对象是 CONTEXT <mining> 节的既有形状:### REQ-N 块 + 五个固定标签行(四问 + 来源)。
// 豁免两套口径照 checkReqCoverage(:214/:233):REQUIREMENTS.md 标 (baseline 的行、req-ledger 已处置的 REQ。
// 返回问题数组(不靠回调报错),契约同 template-gates 的 validateInstance 一族。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseReqLedger, reqState } from "./req-ledger.mjs";
import { listPlanningArtifacts } from "./ssot.mjs";

const QUESTIONS = ["真实需求", "谁消费", "什么时候会废", "做完长什么样"];
const SOURCE_PREFIXES = ["用户原话", "文档:", "既有决策:"];
const SOURCE_HINT = "用户原话 / 文档:<ref> / 既有决策:<D-NN>(三选一)";

// B-04:与主检查器 FIELD_RE(gsd-state-check.mjs:294)同口径 —— [-*] 列表符/缩进/加粗可选/冒号内外空格与全角冒号容忍
const COVERS_FIELD_RE = /^\s*[-*]\s+\*{0,2}([A-Za-z_][\w]*)\s*(?:\*{1,2}\s*[:：]|[:：]\s*\*{1,2}|[:：])\s*(.*)$/;
// W-04:合法中文 Markdown 五行字段行 —— [-*] 列表符/加粗可选/全角冒号/冒号在加粗内(**来源:**)/冒号前空格(**来源** :)
const MINING_FIELD_RE = /^\s*[-*]\s+\*{0,2}(真实需求|谁消费|什么时候会废|做完长什么样|来源)\s*(?:\*{1,2}\s*[:：]|[:：]\s*\*{1,2}|[:：])\s*(.*)$/;
const LIST_ITEM_RE = /^\s*(?:[-*+]|\d+[.)])\s+/;
const BLOCK_STOP_RE = /^\s*(?:#{1,6}\s|```|~~~|---|===|\*\*\*)/;
// B-05 + W-04:仅独占行的真标签(或同行连续纯标签)参与切分,前文散文提及 <mining>/<\/mining> 不误抓
const TAG_ONLY_LINE_RE = /^\s*(?:<\/?mining>\s*)+$/;
const HTML_COMMENT_RE = /<!--([\s\S]*?)(?:-->|$)/g;
const COMMENT_WRAPS_TAG_RE = /(?:^\s*<\/?mining>|<\/?mining>\s*$)/m;
const COMMENT_HAS_PAIR_RE = /<mining>[\s\S]*?<\/mining>/;

// W-06:剥离 REQ 号句末点号(保留中间点号如 REQ-51.1)
function normReqId(raw) {
  const id = String(raw ?? "").replace(/\.+$/, "");
  return /^REQ-[\w]/.test(id) ? id : "";
}

// W-02:占位答案识别 —— 整值(或嵌套列表每条剥除列表符后)落 TBD/待补/-/N/A 等占位词
function isPlaceholderAnswer(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return false;
  const lines = s.split(/\r?\n/).map((l) => l.trim().replace(/^[-*+]\s+/, "").trim()).filter(Boolean);
  if (!lines.length) return true;
  const exact = /^(?:tbd|todo|n\/?a|na|none|null|placeholder|to\s+be\s+filled|待补|待定|待填|待完善|待确认|暂缺|[-—–_.…?？]+|<[^>\n]+>)$/i;
  const leading = /^(?:tbd|todo|to\s+be\s+filled|待补|待定|待填)(?:$|[\s:：,，(（\-—])/i;
  return lines.every((l) => exact.test(l) || leading.test(l));
}

/** 解析 <mining> 节(支持多节合并):先检注释包裹与剥 HTML 注释,再按真标签对切分并拦截未闭合/逆序 */
function parseMiningSections(ctxText) {
  const raw = String(ctxText ?? "");
  const formatErrors = [];
  // B-05:剥注释前先查是否有 HTML 注释包裹 <mining>/<\/mining>,防止注释掉整节冒充老项目豁免
  for (const m of raw.matchAll(HTML_COMMENT_RE)) {
    const inner = m[1];
    if (COMMENT_WRAPS_TAG_RE.test(inner) || COMMENT_HAS_PAIR_RE.test(inner)) {
      formatErrors.push({
        message: "<mining> 格式错(HTML 注释包裹):不能用 <!-- ... --> 包裹 <mining> 标签冒充老项目豁免",
        fix: "移除包裹 <mining> 标签的 HTML 注释,如实填写五行(四问+来源)",
      });
      break;
    }
  }
  // B-05:抽取前剥除全部 HTML 注释(含块内多行注释包裹来源行/问题行)
  const clean = raw.replace(HTML_COMMENT_RE, "");
  const sections = [];
  let inSection = false;
  let curLines = [];
  for (const line of clean.split(/\r?\n/)) {
    if (TAG_ONLY_LINE_RE.test(line)) {
      for (const tm of line.matchAll(/<\/?mining>/g)) {
        if (tm[0] === "<mining>") {
          if (inSection) {
            formatErrors.push({
              message: "<mining> 格式错(标签未闭合/重复打开):前一个 <mining> 尚未遇到 </mining> 又出现新的 <mining>",
              fix: "补齐闭合标签 </mining>,确保每对 <mining>…</mining> 正确配对",
            });
            sections.push(curLines);
            curLines = [];
          } else {
            inSection = true;
            curLines = [];
          }
        } else {
          if (!inSection) {
            formatErrors.push({
              message: "<mining> 格式错(逆序或孤立闭合):</mining> 出现在 <mining> 之前或无对应开标签",
              fix: "确保开标签 <mining> 在前、闭标签 </mining> 在后且成对闭合",
            });
          } else {
            sections.push(curLines);
            curLines = [];
            inSection = false;
          }
        }
      }
      continue;
    }
    if (inSection) curLines.push(line);
  }
  if (inSection) {
    formatErrors.push({
      message: "<mining> 格式错(标签未闭合):存在未配对的 <mining>,缺少闭合标签 </mining>",
      fix: "在深挖节末尾补上闭合标签 </mining>",
    });
  }
  return { hasMining: sections.length > 0 || formatErrors.length > 0, sections, formatErrors };
}

/** 合并全部 <mining> 节里的 ### REQ-N 块(保留重复块以便 W-03 判红) */
function extractBlocks(sections) {
  const blocks = [];
  for (const secLines of sections) {
    let cur = null;
    for (const line of secLines) {
      const h = line.match(/^###\s+(REQ-[\w.-]+)\s*(.*)$/);
      if (h) {
        const id = normReqId(h[1]);
        cur = id ? { id, lines: [] } : null;
        if (cur) blocks.push(cur);
        continue;
      }
      if (/^#{1,3}\s+/.test(line)) { cur = null; continue; }
      if (cur) cur.lines.push(line);
    }
  }
  return blocks;
}

/** 采集块内各标签行(支持跨行续写与嵌套列表),返回 Map<label, string[]> 以便 W-03 判重 */
function collectFields(lines) {
  const byLabel = new Map();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(MINING_FIELD_RE);
    if (!m) continue;
    const label = m[1];
    const baseIndent = (lines[i].match(/^(\s*)/) || ["", ""])[1].length;
    const parts = [];
    const first = m[2].trim();
    if (first) parts.push(first);
    let seenBlank = false;
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = lines[j];
      if (MINING_FIELD_RE.test(l)) break;
      if (!l.trim()) { seenBlank = true; continue; }
      const indent = (l.match(/^(\s*)/) || ["", ""])[1].length;
      if (indent <= baseIndent && (BLOCK_STOP_RE.test(l) || LIST_ITEM_RE.test(l) || seenBlank)) break;
      parts.push(l.trim());
    }
    i = j - 1;
    if (!byLabel.has(label)) byLabel.set(label, []);
    byLabel.get(label).push(parts.join("\n").trim());
  }
  return byLabel;
}

/**
 * CONTEXT 全文 → <mining> 节里每个 ### REQ-N 块的五行取值(人读 SPEC 的 Solution/US 渲染底座)。
 * 组合既有 local 解析(parseMiningSections / extractBlocks / collectFields),正则不复制;
 * 重复块原样保留(判重归 checkRequirementMining,渲染侧不静默丢数据)。
 * 返回 [{ id, 真实需求, 谁消费, 什么时候会废, 做完长什么样, 来源 }]。
 */
export function parseMiningRequirements(ctxText) {
  const out = [];
  for (const block of extractBlocks(parseMiningSections(ctxText).sections)) {
    const fields = collectFields(block.lines);
    const pick = (label) => (fields.get(label) ?? []).filter(Boolean).pop() ?? "";
    const row = { id: block.id };
    for (const q of QUESTIONS) row[q] = pick(q);
    row["来源"] = pick("来源");
    out.push(row);
  }
  return out;
}

/** 校验来源行值:非空、非占位、命中三前缀(全角冒号同权)、文档:/既有决策: 后不得空壳 */
function validateSource(id, sval, problems) {
  if (!sval) {
    problems.push({
      message: `${id} 缺 来源 —— 深挖五行(四问+来源)必须标明答案出处`,
      fix: `在 <mining> 节的 ### ${id} 块里补一行 - **来源**: ${SOURCE_HINT}`,
    });
    return;
  }
  if (isPlaceholderAnswer(sval)) {
    problems.push({
      message: `${id} 的 来源 是占位答案(${sval}) —— 不能用 TBD/待补/-/N/A 充数`,
      fix: `在 <mining> 节的 ### ${id} 块里改为真实出处: - **来源**: ${SOURCE_HINT}`,
    });
    return;
  }
  const refPrefix = sval.match(/^(文档|既有决策)\s*[:：]([\s\S]*)$/);
  if (refPrefix) {
    const kind = refPrefix[1];
    const payload = refPrefix[2].trim();
    if (!payload) {
      problems.push({
        message: `${id} 的 来源 为空壳(${sval}) —— 「${kind}:」后必须写明具体${kind === "文档" ? "文档路径或引用" : "决策编号(如 D-01)"}`,
        fix: `在 <mining> 节的 ### ${id} 块里补全具体引用: - **来源**: ${SOURCE_HINT}`,
      });
    } else if (isPlaceholderAnswer(payload)) {
      problems.push({
        message: `${id} 的 来源 含占位答案(${sval}) —— 不能用 TBD/待补/-/N/A 充数`,
        fix: `把占位内容替换为真实引用: - **来源**: ${SOURCE_HINT}`,
      });
    }
    return;
  }
  const quotePrefix = sval.match(/^用户原话([\s\S]*)$/);
  if (quotePrefix) {
    const rest = quotePrefix[1].trim();
    if (/^[:：]\s*$/.test(rest)) {
      problems.push({
        message: `${id} 的 来源 为空壳(${sval}) —— 冒号后缺少原话内容`,
        fix: `在 <mining> 节的 ### ${id} 块里补全用户原话: - **来源**: ${SOURCE_HINT}`,
      });
      return;
    }
    if (rest) {
      const inner = rest.replace(/^[:：]\s*/, "").replace(/^[「“"'（(]\s*|\s*[」”"'）)]$/g, "").trim();
      if (isPlaceholderAnswer(inner)) {
        problems.push({
          message: `${id} 的 来源 含占位答案(${sval}) —— 不能用 TBD/待补/-/N/A 充数`,
          fix: `把占位内容替换为真实用户原话: - **来源**: ${SOURCE_HINT}`,
        });
      }
    }
    return;
  }
  problems.push({
    message: `${id} 的 来源 前缀不合法(${sval}) —— 必须命中三前缀之一(${SOURCE_PREFIXES.join(" / ")})`,
    fix: `在 <mining> 节的 ### ${id} 块里改为 - **来源**: ${SOURCE_HINT}`,
  });
}

/** 五行核对(四问+来源):ctxText 的 <mining> 节里,reqs 每条 REQ 都要有一块,四问各有一行非空非占位答案且来源行非空非空壳并命中三前缀之一 */
export function checkRequirementMining({ ctxText, reqs }) {
  const problems = [];
  const parsed = parseMiningSections(ctxText);
  if (!parsed.hasMining) return problems; // 没有 <mining> 节 = 老项目,豁免(调用方只在有节时调用,这里再兜一层)
  if (parsed.formatErrors.length) return parsed.formatErrors;
  const blocks = extractBlocks(parsed.sections);
  const grouped = new Map();
  for (const b of blocks) {
    if (!grouped.has(b.id)) grouped.set(b.id, []);
    grouped.get(b.id).push(b);
  }
  for (const req of reqs) {
    const rawId = typeof req === "string" ? req : req.id;
    const id = normReqId(rawId) || rawId;
    const list = grouped.get(id);
    if (!list || !list.length) {
      problems.push({
        message: `${id} 在 <mining> 节里没有深挖块(### ${id} <短标题>)—— 落 REQ 前先答四问并标来源`,
        fix: `在 CONTEXT 的 <mining> 节补一块:### ${id} <短标题>,四问标签行与 - **来源**: ${SOURCE_HINT}`,
      });
      continue;
    }
    if (list.length > 1) {
      problems.push({
        message: `${id} 在 <mining> 节里出现 ${list.length} 次重复块 —— 重复块,以后一个为准前先清理`,
        fix: `合并或删除 <mining> 节里重复的 ### ${id} 块,每条 REQ 只保留唯一一块`,
      });
    }
    const block = list[list.length - 1];
    const fields = collectFields(block.lines);
    for (const q of QUESTIONS) {
      const vals = fields.get(q) ?? [];
      const nonEmpty = vals.filter(Boolean);
      if (nonEmpty.length > 1) {
        problems.push({
          message: `${id} 的 ${q} 出现 ${nonEmpty.length} 行非空重复字段 —— 同块内同一字段只允许一行非空答案`,
          fix: `合并或删除 ### ${id} 块里重复的 **${q}** 行,只保留唯一一行非空答案`,
        });
        continue;
      }
      const val = nonEmpty[0] ?? "";
      if (!val) {
        problems.push({
          message: `${id} 缺 ${q} —— 深挖四问必须逐条有非空答案`,
          fix: `在 <mining> 节的 ### ${id} 块里补一行 - **${q}**: <答案>`,
        });
      } else if (isPlaceholderAnswer(val)) {
        problems.push({
          message: `${id} 的 ${q} 是占位答案(${val}) —— 不能用 TBD/待补/-/N/A 充数`,
          fix: `在 <mining> 节的 ### ${id} 块里把 **${q}** 的占位词替换为真实答案`,
        });
      }
    }
    const sVals = fields.get("来源") ?? [];
    const sNonEmpty = sVals.filter(Boolean);
    if (sNonEmpty.length > 1) {
      problems.push({
        message: `${id} 的 来源 出现 ${sNonEmpty.length} 行非空重复字段 —— 同块内来源行只允许一行非空`,
        fix: `合并或删除 ### ${id} 块里重复的 **来源** 行,只保留唯一一行: - **来源**: ${SOURCE_HINT}`,
      });
    } else {
      validateSource(id, sNonEmpty[0] ?? "", problems);
    }
  }
  return problems;
}

/** 本 phase 票 covers 的 REQ 号并集(38-R2 认双布局:root + phases/<dir>/),剔两类:REQUIREMENTS.md 标 (baseline 的、req-ledger 已处置的 */
export function phaseReqs(root, phase) {
  const pdir = join(root, ".planning");
  const reqs = new Set();
  const { items } = listPlanningArtifacts(pdir, (f) => f.startsWith(phase + "-") && f.endsWith("-PLAN.md"));
  if (!items.length) return [];
  for (const item of items) {
    const txt = readFileSync(item.path, "utf8");
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(COVERS_FIELD_RE);
      if (m && m[1].toLowerCase() === "covers") {
        for (const rq of m[2].match(/REQ-[\w.-]+/g) ?? []) {
          const id = normReqId(rq);
          if (id) reqs.add(id);
        }
      }
    }
  }
  // 豁免一:REQUIREMENTS.md 里标 (baseline 的行(全角括号与半角同权,大小写不敏感,与 ssot.mjs 同口径)
  const reqFile = join(pdir, "REQUIREMENTS.md");
  if (existsSync(reqFile)) {
    for (const line of readFileSync(reqFile, "utf8").split(/\r?\n/)) {
      if (/(?:\(|（)baseline/i.test(line)) {
        for (const rq of line.match(/REQ-[\w.-]+/g) ?? []) {
          const id = normReqId(rq);
          if (id) reqs.delete(id);
        }
      }
    }
  }
  // 豁免二:req-ledger 里已处置(非 active)的 REQ
  const ledgerFile = join(pdir, "req-ledger.md");
  if (existsSync(ledgerFile)) {
    const parsed = parseReqLedger(readFileSync(ledgerFile, "utf8"));
    for (const rq of [...reqs]) {
      if (reqState(parsed, rq) !== "active") reqs.delete(rq);
    }
  }
  return [...reqs];
}

/** mmc health 的接线入口(38-R2 认双布局:root + phases/<dir>/,同名并存判红):只对含 <mining> 节(或畸形 mining 标签)的 CONTEXT 判(真老项目豁免),每条问题 report.fail 一行 */
export function checkRequirementMiningAll({ root, report }) {
  const pdir = join(root, ".planning");
  const { items: ctxItems, conflicts: ctxConflicts } = listPlanningArtifacts(pdir, (f) => f.endsWith("-CONTEXT.md"));
  const { conflicts: planConflicts } = listPlanningArtifacts(pdir, (f) => f.endsWith("-PLAN.md"));
  let pass = true;
  for (const c of [...ctxConflicts, ...planConflicts]) {
    report.fail(`${c.name} 在双布局并存(${c.paths.join(" 与 ")}) —— 同票/同工件两处并存属结构冲突,不做静默合并 —— 删除多余副本,只保留 root 或 phases/<dir>/ 其一`);
    pass = false;
  }
  for (const item of ctxItems) {
    const ctxText = readFileSync(item.path, "utf8");
    if (!parseMiningSections(ctxText).hasMining) continue; // 老项目豁免(散文提及不算节,注释包裹/畸形标签照判)
    const phase = item.name.split("-")[0];
    const reqs = phaseReqs(root, phase);
    const problems = checkRequirementMining({ ctxText, reqs: reqs.map((id) => ({ id })) });
    for (const p of problems) {
      report.fail(item.rel + ": " + p.message + " —— " + p.fix);
      pass = false;
    }
  }
  if (pass) report.pass("有 <mining> 节的 CONTEXT 五行(四问+来源)齐全,无 <mining> 节的老 CONTEXT 已豁免");
  return pass;
}
