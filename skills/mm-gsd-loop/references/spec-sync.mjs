// spec-sync —— 人读 SPEC/TICKETS 双形态的渲染、校验与回写引擎(phase 40,REQ-83/84/85)。
//
// 三态一个模块:D-01 判定「同一事实只维护一处」,所以双哈希、节边界、票集合判据
// 必须在 render / check / import / 门四侧同源 —— 拆文件就会漂移。
//
// 契约解析零复制(RESEARCH 复用点清单):
//   CONTEXT:parseContextDecisions(decision-gates)/ parseMiningRequirements(requirement-mining)/
//           parseDeferred(debt-panel)
//   PLAN:   parsePlan(plan-review-gate, headingLevel:4)/ depsFromPlanText + deriveWaves(worktree-view)/
//           planFieldsFromText(ssot)
//   REQ:    reqIdsWholeText(ssot) —— 存在性口径一律全文(baseline 是核销口径,不是不存在)
// 渲染专用逻辑(本文件自写,各带孪生):Markdown 节切分、file:line 剥离、双哈希投影。
//
// 双哈希(D-09):头 `<!-- mm-gsd-spec src:<sha16> self:<sha16> what:spec|tickets -->`。
//   src  = 源工件内容 sha(CONTEXT 或 PLAN 集合)。
//   self = 只读渲染区正文 sha;排除 SPEC 的 Testing Decisions/Further Notes/人注与
//          TICKETS 的阻塞边/人注/勾选。
// render 见 self 不符即拒写(exit 2),--force 覆盖并 warn;check 分报源已变(黄)与渲染区被改(红)。
//
// 纯模块:顶层零副作用,CLI 入口由 import.meta.url 守卫(import 本模块不执行 main)。
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  contentSha,
  atomicWriteText,
  planFieldsFromText,
  reqIdsWholeText,
  listPlanningArtifacts,
  findPlanningArtifact,
} from "./ssot.mjs";
import { parseContextDecisions } from "./decision-gates.mjs";
import { parseMiningRequirements } from "./requirement-mining.mjs";
import { parseDeferred } from "./debt-panel.mjs";
import { parsePlan } from "./plan-review-gate.mjs";
import { depsFromPlanText, deriveWaves } from "./worktree-view.mjs";

// ---- 节模型(D-11 / AUTO)----
// SPEC 七节固定次序;readonly=true 的正文进 self,human 区不进 self 且重渲染时原样保留。
const SPEC_SECTIONS = [
  { key: "problem", heading: "Problem", readonly: true },
  { key: "solution", heading: "Solution", readonly: true },
  { key: "us", heading: "User Stories", readonly: true },
  { key: "decisions", heading: "决策摘要", readonly: true },
  { key: "testing", heading: "Testing Decisions（接缝）", readonly: false },
  { key: "oos", heading: "Out of Scope", readonly: true },
  { key: "notes", heading: "Further Notes", readonly: false },
];
const SPEC_READONLY = SPEC_SECTIONS.filter((s) => s.readonly).map((s) => s.key);
const HEADER_RE = /^<!--\s*mm-gsd-spec\s+src:([0-9a-f]{16})\s+self:([0-9a-f]{16})\s+what:(spec|tickets)\s*-->\s*$/m;
const TICKET_HEAD_RE = /^##\s+(\d+-[0-9A-Za-z]+)\s+(.*)$/;
const EDGE_RE = /^- \*\*阻塞边\*\*:\s*(.*)$/;
const PHASE_RE = /^\d+$/;
const SLUG_RE = /^[A-Za-z0-9._-]+$/;

/** 节标题 → 规范 key;不认识的标题保留为 human 区(不进 self) */
function sectionKey(heading) {
  const h = String(heading ?? "").trim();
  if (/^problem\b/i.test(h)) return "problem";
  if (/^solution\b/i.test(h)) return "solution";
  if (/^user stories\b/i.test(h)) return "us";
  if (/^决策摘要/.test(h)) return "decisions";
  if (/^testing decisions/i.test(h)) return "testing";
  if (/^out of scope\b/i.test(h)) return "oos";
  if (/^further notes/i.test(h)) return "notes";
  return null;
}

/** SPEC 文本(已剥指纹头)→ { title, preamble, sections:[{key,heading,body}], byKey } */
export function parseSpecDoc(bodyText) {
  const lines = String(bodyText ?? "").split(/\r?\n/);
  let title = "";
  const preamble = [];
  const sections = [];
  let cur = null;
  for (const line of lines) {
    if (!cur) {
      if (/^#\s+/.test(line) && !title) { title = line.replace(/^#\s+/, "").trim(); continue; }
      if (/^##\s+/.test(line)) {
        cur = { key: sectionKey(line.replace(/^##\s+/, "")), heading: line.replace(/^##\s+/, "").trim(), body: [] };
        sections.push(cur);
        continue;
      }
      if (line.trim()) preamble.push(line);
      continue;
    }
    const h = line.match(/^##\s+(.+)$/);
    if (h) {
      cur = { key: sectionKey(h[1]), heading: h[1].trim(), body: [] };
      sections.push(cur);
      continue;
    }
    cur.body.push(line);
  }
  for (const s of sections) s.body = s.body.join("\n").trim();
  const byKey = new Map(sections.filter((s) => s.key).map((s) => [s.key, s]));
  return { title, preamble, sections, byKey };
}

/** 只读渲染区投影 —— render 与 check 用同一函数,任何一侧改口径都会让孪生红 */
function specSelfText(sections) {
  const byKey = new Map(sections.filter((s) => s.key).map((s) => [s.key, s]));
  const parts = [];
  for (const key of SPEC_READONLY) {
    const s = byKey.get(key);
    if (!s) continue;
    parts.push(`## ${s.heading}\n${s.body.trim()}`);
  }
  return parts.join("\n\n");
}

/** TICKETS 只读投影:标题行到阻塞边之前的全部原始行(含字段续行) —— 逐字比,不重排 */
function ticketsSelfText(blocks) {
  return blocks.map((b) => b.selfLines.join("\n")).join("\n\n");
}

/**
 * TICKETS 只读区指纹是否与正文相符 —— render / check / import 三处共用一个口径。
 * 为什么要有它:import 以前没有这道守卫,人改只读区 → import 静默覆盖 → 改动消失且事后全绿(G-40-3);
 * 三处各写一份判据必然漂移,所以口径住这一个函数。
 */
function ticketsSelfOk(header, blocks) {
  return Boolean(header) && header.what === "tickets" && header.self === contentSha(ticketsSelfText(blocks));
}

/**
 * SPEC 只读节逐节比对:哪些节的正文与「源工件重算出的期望」不符。
 * 为什么要有它:门⑤ 以前只说「渲染区被人改」,不说是哪一节 —— 人拿到提示得自己翻源码找。
 * 基准 = 源工件重算(同一渲染函数、同一口径);源缺失或源已变时不敢指名(那时差异可能来自源本身)。
 */
function changedSpecSections(doc, ctxText) {
  let expected;
  try { expected = buildSpecBodies(ctxText); } catch { return []; }
  const out = [];
  for (const key of SPEC_READONLY) {
    const s = doc.byKey.get(key);
    if (!s) continue;
    if (s.body.trim() !== String(expected[key] ?? "").trim()) out.push(s.heading);
  }
  return out;
}

/** TICKETS 只读字段逐票比对:哪些票的只读行与 PLAN 重算出的期望不符(理由同 changedSpecSections) */
function changedTicketBlocks(blocks, plans) {
  const byId = new Map((plans ?? []).map((p) => [p.id, p]));
  const out = [];
  for (const b of blocks) {
    const p = byId.get(b.id);
    if (!p) continue;
    const want = ticketReadonlyLines(p.id, planTicketFields(p));
    const same = want.length === b.selfLines.length && want.every((l, i) => l === b.selfLines[i]);
    if (!same) out.push(b.id);
  }
  return out;
}

function headerLine(src, self, what) {
  return `<!-- mm-gsd-spec src:${src} self:${self} what:${what} -->`;
}

function parseHeader(text) {
  const m = String(text ?? "").match(HEADER_RE);
  return m ? { src: m[1], self: m[2], what: m[3] } : null;
}

function stripHeader(text) {
  return String(text ?? "").replace(HEADER_RE, "").replace(/^\r?\n/, "");
}

// ---- 渲染专用解析(允许新写;各有孪生)----

/** file:line 剥离(D-05):SPEC/TICKETS 一律禁 `路径:行号`,只留路径 */
const FILE_LINE = /([\w./-]+\.(?:mjs|cjs|js|ts|mts|cts|json|md|ya?ml|html|css|txt)):(\d+(?:-\d+)?)/g;
export function stripFileLine(text) {
  return String(text ?? "").replace(FILE_LINE, "$1");
}

/** 取 <tag> 独占行包裹的正文(CONTEXT <domain> 等);缺标签 → "" */
function tagBody(text, tag) {
  const re = new RegExp(`(?:^|\\n)[ \\t]*<${tag}>[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n[ \\t]*</${tag}>`, "i");
  const m = String(text ?? "").match(re);
  return m ? m[1].trim() : "";
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compareTicketIds(a, b) {
  const pa = String(a).split("-"), pb = String(b).split("-");
  if (Number(pa[0]) !== Number(pb[0])) return Number(pa[0]) - Number(pb[0]);
  const ma = String(pa[1] ?? "").match(/^(\d+)(.*)$/);
  const mb = String(pb[1] ?? "").match(/^(\d+)(.*)$/);
  if (ma && mb) {
    if (Number(ma[1]) !== Number(mb[1])) return Number(ma[1]) - Number(mb[1]);
    return String(ma[2] ?? "").localeCompare(String(mb[2] ?? ""));
  }
  return String(pa[1] ?? "").localeCompare(String(pb[1] ?? ""));
}

function depsEqual(a, b) {
  const norm = (xs) => [...new Set(xs ?? [])].sort(compareTicketIds).join(",");
  return norm(a) === norm(b);
}

/** 同 phase 全部 PLAN 票面:<NN>-<MM>-PLAN.md(双布局,root 优先去重) */
export function loadPhasePlans({ root = process.cwd(), phase } = {}) {
  const planningDir = join(root, ".planning");
  const re = new RegExp(`^${escapeRe(phase)}-([0-9A-Za-z_]+)-PLAN\\.md$`);
  const { items } = listPlanningArtifacts(planningDir, (f) => re.test(f));
  const seen = new Set();
  const plans = [];
  for (const item of items) {
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    let text = "";
    try { text = readFileSync(item.path, "utf8"); } catch { continue; }
    const id = `${phase}-${item.name.match(re)[1]}`;
    plans.push({ id, name: item.name, path: item.path, text, fields: planFieldsFromText(text) });
  }
  plans.sort((a, b) => compareTicketIds(a.id, b.id));
  return plans;
}

/** PLAN 集合的源指纹:文件名 + 内容,按票号排序(render/check/import 同一投影) */
function planSourceSha(plans) {
  return contentSha(plans.map((p) => `${p.name}\n${p.text}`).join("\n---mmgsd---\n"));
}

/** PLAN 文本 → parsePlan(headingLevel:4) 的第一张任务;标题/action/verify/done 是票面来源 */
function planTicketFields(plan) {
  const { tasks } = parsePlan(plan.text, { headingLevel: 4 });
  const t = tasks[0] ?? { title: `票 ${plan.id}`, labels: {} };
  return {
    title: stripFileLine(t.title || `票 ${plan.id}`),
    action: stripFileLine(t.labels.action ?? "").trim(),
    verify: stripFileLine(t.labels.verify ?? "").trim(),
    done: stripFileLine(t.labels.done ?? "").trim(),
    deps: depsFromPlanText(plan.text),
  };
}

/** 一张票的只读行(标题/票号/交付/验收/完成),不含阻塞边与人注 —— self 的输入 */
function ticketReadonlyLines(id, f) {
  const lines = [`## ${id} ${f.title}`.trimEnd(), "", `- **票号**: ${id}`];
  const pushField = (label, value) => {
    const parts = String(value ?? "").split(/\r?\n/);
    lines.push(`- **${label}**: ${parts[0] ?? ""}`.trimEnd());
    for (const cont of parts.slice(1)) lines.push(`  ${cont}`.trimEnd());
  };
  pushField("交付", f.action || "无");
  pushField("验收", f.verify || "无");
  pushField("完成", f.done || "无");
  return lines;
}

function ticketHumanLines(lines) {
  return lines.map((l) => l.replace(/\s+$/, "")).join("\n").trim();
}

/**
 * TICKETS 全文 → blocks:[{id, title, selfLines, edgeLines, humanLines, deps}]
 * selfLines 从标题行到阻塞边之前;humanLines 为阻塞边之后的内容(人注/勾选,原样保留)。
 * 阻塞边缺失时不猜:edgeLines 空,deps=null,selfLines 收全部行(人改会体现为 self 不符)。
 */
export function parseTicketsDoc(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const blocks = [];
  let cur = null;
  for (const line of lines) {
    const h = line.match(TICKET_HEAD_RE);
    if (h) {
      cur = { id: h[1], title: h[2].trim(), lines: [] };
      blocks.push(cur);
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  return blocks.map((b) => {
    const edgeAt = b.lines.findIndex((l) => EDGE_RE.test(l));
    const before = edgeAt < 0 ? b.lines : b.lines.slice(0, edgeAt);
    const after = edgeAt < 0 ? [] : b.lines.slice(edgeAt + 1);
    const edge = edgeAt < 0 ? null : b.lines[edgeAt].match(EDGE_RE)[1].trim();
    const deps = edge == null ? null : edgeToDeps(edge);
    return {
      id: b.id,
      title: b.title,
      selfLines: [`## ${b.id} ${b.title}`.trimEnd(), ...before],
      edgeLines: edgeAt < 0 ? [] : [b.lines[edgeAt].replace(/\s+$/, "")],
      humanLines: ticketHumanLines(after),
      deps,
    };
  });
}

function edgeToDeps(text) {
  const raw = String(text ?? "").trim();
  if (!raw || /^(?:无|none|-|—)$/i.test(raw)) return [];
  return raw.split(/[,，、\s]+/).map((s) => s.trim()).filter((s) => /^\d+-(?:R\d+|\d+)$/.test(s));
}

/** 剥字段尾部句号 —— mining 字段自带「。」,直拼进句子会连写成「。,」(人读面缺陷) */
function trimStop(s) {
  return String(s ?? "").trim().replace(/[。．.]+$/, "").trim();
}

/** SPEC 渲染区正文(来源:CONTEXT 的 domain/mining/D-NN/deferred) */
function buildSpecBodies(ctxText) {
  const decisions = parseContextDecisions(ctxText);
  const mining = parseMiningRequirements(ctxText);
  const deferred = parseDeferred(ctxText, "CONTEXT");
  const domain = stripFileLine(tagBody(ctxText, "domain")).trim();
  const solution = mining
    .map((r) => {
      const need = stripFileLine(r["真实需求"]).trim() || "无";
      const shape = stripFileLine(r["做完长什么样"]).trim() || "无";
      return `- **${r.id}**：${need}\n  做完长什么样：${shape}`;
    })
    .join("\n");
  const us = mining
    .map((r) => {
      // mining 字段自带尾部句号 → 直拼会连写成「。,」;句号归渲染器管:字段剥尾,句子补标点。
      const who = trimStop(stripFileLine(r["谁消费"])) || "用户";
      const need = trimStop(stripFileLine(r["真实需求"])) || "该需求";
      const why = trimStop(stripFileLine(r["做完长什么样"])) || "达成目标";
      // 「以便」后面接的是「做完长什么样」= 可观察结果,不是收益 → 措辞改成「以便看到<结果>」
      return `- 作为${who}，我需要${need}，以便看到${why}。 [${r.id}]`;
    })
    .join("\n");
  const summary = decisions
    .map((d) => `- **[${d.id}]** ${d.reversibility ? d.reversibility + " — " : ""}${stripFileLine(d.title).trim()}`)
    .join("\n");
  const oos = deferred.map((d) => `- ${stripFileLine(d.text).trim()}`).join("\n");
  return {
    problem: domain || "- 无",
    solution: solution || "- 无",
    us: us || "- 无",
    decisions: summary || "- 无",
    oos: oos || "- 无",
  };
}

/** 组装 SPEC:指纹头 + 标题 + 七节(readonly 重建,human 区保留)+ 用户自定义节 */
function buildSpecText({ phase, slug, bodies, existing }) {
  const humanBodies = new Map();
  const extras = [];
  if (existing) {
    for (const s of existing.sections) {
      if (s.key === "testing" || s.key === "notes") humanBodies.set(s.key, s.body);
      else if (!s.key) extras.push(s);
    }
  }
  const sections = SPEC_SECTIONS.map((def) => ({
    key: def.key,
    heading: def.heading,
    body: def.readonly ? bodies[def.key] : (humanBodies.get(def.key) ?? ""),
  }));
  const self = contentSha(specSelfText(sections));
  const out = [headerLine("", self, "spec"), "", `# ${phase} SPEC: ${slug}`];
  if (existing && existing.preamble.length) { out.push(""); out.push(...existing.preamble); }
  for (const s of sections) {
    out.push("");
    out.push(`## ${s.heading}`);
    if (s.body.trim()) { out.push(""); out.push(...s.body.split(/\r?\n/)); }
  }
  for (const s of extras) {
    out.push("");
    out.push(`## ${s.heading}`);
    if (s.body.trim()) { out.push(""); out.push(...s.body.split(/\r?\n/)); }
  }
  return { text: out.join("\n") + "\n", self, sections };
}

function renderError(code, notes, warnings = []) {
  return { code, notes, warnings };
}

/**
 * render --what spec:只消费 CONTEXT(两阶段 N1;TICKETS 阶段不需要 slug)。
 * 已有产物的 self 不符(只读区被人改)→ 拒写 exit 2;--force 覆盖并 warn。
 */
export function renderSpec({ root = process.cwd(), phase, slug, force = false } = {}) {
  const notes = [], warnings = [];
  const nn = String(phase ?? "");
  if (!PHASE_RE.test(nn)) return renderError(2, ["--phase 必须是两位以上数字"]);
  if (!slug || !SLUG_RE.test(String(slug))) return renderError(2, ["--what spec 需要 --slug(文件名片段,只认字母数字._-)"]);
  const planningDir = join(root, ".planning");
  const found = findPlanningArtifact(planningDir, `${nn}-CONTEXT.md`);
  if (!found.path) return renderError(1, [`缺源工件 .planning/${nn}-CONTEXT.md —— 先 discuss 落 CONTEXT 再渲染`]);
  const ctxText = readFileSync(found.path, "utf8");
  const specsDir = join(root, "docs", "specs");
  const specPath = join(specsDir, `${nn}-${slug}.md`);

  const bodies = buildSpecBodies(ctxText);
  let existing = null;
  if (existsSync(specPath)) {
    const oldText = readFileSync(specPath, "utf8");
    const oldHeader = parseHeader(oldText);
    existing = parseSpecDoc(stripHeader(oldText));
    const oldSelf = oldHeader ? oldHeader.self : null;
    const currentSelf = contentSha(specSelfText(existing.sections));
    if (!oldHeader || oldHeader.what !== "spec" || oldSelf !== currentSelf) {
      if (!force) {
        return renderError(2, [
          `拒绝覆盖 ${specPath}:只读渲染区已被修改(self 不符)。`,
          "语义改动回 discuss 改 CONTEXT 再重渲染;确认要丢弃人改时加 --force。",
        ]);
      }
      warnings.push(`--force 覆盖了只读渲染区被人改的 ${specPath}(原 self 不符)`);
    }
  }

  const built = buildSpecText({ phase: nn, slug: String(slug), bodies, existing });
  const header = headerLine(contentSha(ctxText), built.self, "spec");
  const text = built.text.replace(/^<!--\s*mm-gsd-spec[^\n]*-->/, header);
  mkdirSync(dirname(specPath), { recursive: true });
  atomicWriteText(specPath, text);
  notes.push(`已渲染 SPEC → ${specPath}`);
  return { code: 0, notes, warnings, path: specPath, src: contentSha(ctxText), self: built.self };
}

/** 组装 TICKETS:title/action/verify/done + 阻塞边(可写)+ 人注/勾选(保留区) */
function buildTicketsText({ phase, plans, existing, depsOverride }) {
  const existingById = new Map((existing ?? []).map((b) => [b.id, b]));
  const blocks = [];
  for (const plan of plans) {
    const f = planTicketFields(plan);
    const ex = existingById.get(plan.id);
    const deps = depsOverride && depsOverride.has(plan.id) ? depsOverride.get(plan.id) : (ex && ex.deps ? ex.deps : f.deps);
    const selfLines = ticketReadonlyLines(plan.id, f);
    const edgeLine = `- **阻塞边**: ${deps.length ? deps.join(", ") : "无"}`;
    const human = ex ? ex.humanLines : "";
    const lines = [...selfLines, edgeLine];
    if (human) { lines.push(""); lines.push(...human.split(/\r?\n/)); }
    blocks.push({ id: plan.id, selfLines, deps, text: lines.join("\n") });
  }
  const self = contentSha(ticketsSelfText(blocks));
  const out = [headerLine("", self, "tickets"), "", `# ${phase} TICKETS`];
  for (const b of blocks) { out.push(""); out.push(b.text); }
  return { text: out.join("\n") + "\n", self, blocks };
}

/**
 * render --what tickets:只消费同 phase 的 PLAN 集合,不需要 slug。
 * 已有 TICKETS 的阻塞边视为人可写:原样保留;只读区被改则拒写/--force。
 */
export function renderTickets({ root = process.cwd(), phase, force = false } = {}) {
  const notes = [], warnings = [];
  const nn = String(phase ?? "");
  if (!PHASE_RE.test(nn)) return renderError(2, ["--phase 必须是两位以上数字"]);
  const plans = loadPhasePlans({ root, phase: nn });
  if (!plans.length) return renderError(1, [`没有 .planning/${nn}-*-PLAN.md 可渲染 —— 先 plan 拆票`]);
  const ticketsPath = join(root, ".planning", `${nn}-TICKETS.md`);
  let existing = null;
  if (existsSync(ticketsPath)) {
    const oldText = readFileSync(ticketsPath, "utf8");
    const oldHeader = parseHeader(oldText);
    existing = parseTicketsDoc(stripHeader(oldText));
    if (!ticketsSelfOk(oldHeader, existing)) {
      if (!force) {
        return renderError(2, [
          `拒绝覆盖 ${ticketsPath}:只读渲染区已被修改(self 不符)。`,
          "阻塞边请走 spec import 回写;确认要丢弃人改时加 --force。",
        ]);
      }
      warnings.push(`--force 覆盖了只读渲染区被人改的 ${ticketsPath}(原 self 不符)`);
    }
  }
  const built = buildTicketsText({ phase: nn, plans, existing });
  const header = headerLine(planSourceSha(plans), built.self, "tickets");
  const text = built.text.replace(/^<!--\s*mm-gsd-spec[^\n]*-->/, header);
  atomicWriteText(ticketsPath, text);
  notes.push(`已渲染 TICKETS → ${ticketsPath}(${plans.length} 票)`);
  return { code: 0, notes, warnings, path: ticketsPath, src: planSourceSha(plans), self: built.self };
}

/** 统一入口 --what spec|tickets;不设 --what all(两源不齐时语义歧义,B5) */
export function render(opts = {}) {
  if (opts.what === "spec") return renderSpec(opts);
  if (opts.what === "tickets") return renderTickets(opts);
  return renderError(2, [`--what 必须是 spec 或 tickets(不支持 ${opts.what ?? "空"};没有 all)`]);
}

// ---- check:结构化判据(40-05 六门唯一消费口,禁重写)----

function readOrNull(path) {
  try { return existsSync(path) ? readFileSync(path, "utf8") : null; } catch { return null; }
}

/**
 * 校验 SPEC/TICKETS 与源工件的一致性。返回:
 *   { sections:{present,missing,empty,ok}, us:{lines,missingReq,ok},
 *     reqs:{referenced,unknown,ok}, tickets:{rendered,planned,setOk},
 *     srcOk, selfOk, notes }
 * 工件缺失时对应部分 ok=true + skipped 标记(缺失由 40-05 的门①②负责,③-⑥跳过)。
 * --self-only(CI 无源,N8):跳过 src 与 REQ 存在性,出 note。
 */
export function checkSpec({ root = process.cwd(), phase, planningDir, selfOnly = false } = {}) {
  const notes = [];
  const nn = String(phase ?? "");
  const pl = planningDir ?? join(root, ".planning");
  const specsDir = join(root, "docs", "specs");
  const specRe = new RegExp(`^${escapeRe(nn)}-[^/\\\\]+\\.md$`);
  let specPaths = [];
  try { specPaths = readdirSync(specsDir).filter((f) => specRe.test(f)).sort(); } catch { specPaths = []; }
  const specPath = specPaths.length ? join(specsDir, specPaths[0]) : null;
  if (specPaths.length > 1) notes.push(`docs/specs/${nn}-*.md 有 ${specPaths.length} 份,只校验 ${specPaths[0]}`);

  let sections = { present: [], missing: [], empty: [], changed: [], ok: true, skipped: true };
  let us = { lines: [], missingReq: [], ok: true };
  let reqs = { referenced: [], unknown: [], ok: true };
  let srcOk = true, selfOk = true;
  let specPresent = false;
  let specSrcOk = true, ticketsSrcOk = true;
  let ctxText = null;          // 提到外层:门⑤ 要拿源工件重算期望正文,才能指名被改的节

  const specText = specPath ? readOrNull(specPath) : null;
  if (specText != null) {
    specPresent = true;
    const header = parseHeader(specText);
    const doc = parseSpecDoc(stripHeader(specText));
    const present = [], missing = [], empty = [];
    for (const def of SPEC_SECTIONS) {
      const s = doc.byKey.get(def.key);
      if (!s) { missing.push(def.heading); continue; }
      present.push(def.heading);
      if (def.readonly && !s.body.trim()) empty.push(def.heading);
    }
    sections = { present, missing, empty, changed: [], ok: missing.length === 0 && empty.length === 0 };

    const usBody = doc.byKey.get("us")?.body ?? "";
    const referenced = [];
    for (const line of usBody.split(/\r?\n/)) {
      if (!/^\s*-\s*作为/.test(line)) continue;
      us.lines.push(line.trim());
      const m = line.match(/\[(REQ-\d+)\]/);
      if (!m) { us.missingReq.push(line.trim()); continue; }
      referenced.push(m[1]);
    }
    us.ok = us.missingReq.length === 0;
    reqs.referenced = [...new Set(referenced)];

    if (selfOnly) {
      notes.push("self-only:跳过 src 指纹与 REQ 存在性检查(CI 无源,只验渲染区未被改)");
    } else {
      const reqText = readOrNull(join(pl, "REQUIREMENTS.md"));
      if (reqText == null) {
        notes.push("REQUIREMENTS.md 缺失:跳过 REQ 存在性检查");
      } else {
        // 存在性口径 = 该 REQ 在 REQUIREMENTS.md 里出现过 → 用全文(reqIdsWholeText)。
        // baseline 行是**核销口径**(那条需求已交付),不是**存在性口径**(它仍然存在)——
        // 拿 reqIdsFromText 判存在会把已交付的 REQ 判成「不存在」,与机器门两套结论(G-40-2)。
        const known = new Set(reqIdsWholeText(reqText));
        reqs.unknown = reqs.referenced.filter((id) => !known.has(id));
        reqs.ok = reqs.unknown.length === 0;
        if (!reqs.ok) notes.push(`未知 REQ(红):${reqs.unknown.join(",")} —— 先在 REQUIREMENTS.md 落 REQ 或回 discuss`);
      }
      const ctx = findPlanningArtifact(pl, `${nn}-CONTEXT.md`);
      ctxText = ctx.path ? readOrNull(ctx.path) : null;
      if (ctxText == null) {
        notes.push(`CONTEXT 缺失(.planning/${nn}-CONTEXT.md):跳过 src 指纹`);
      } else {
        specSrcOk = header ? header.src === contentSha(ctxText) : false;
        srcOk = specSrcOk;
        if (!srcOk) notes.push(`源已变(黄):CONTEXT 已改动,需重新 spec render --what spec`);
      }
    }

    if (!header) {
      selfOk = false;
      if (!selfOnly) { srcOk = false; specSrcOk = false; }
      notes.push("SPEC 缺 mm-gsd-spec 指纹头(红):不是 render 产出的文件");
    } else {
      selfOk = header.self === contentSha(specSelfText(doc.sections));
      if (!selfOk) {
        // 门⑤ 精度:逐节比对,指名被改的是哪一节(只说「被人改」= 让人自己翻源码找)。
        // 源缺失或源已变时不敢指名 —— 那时的差异可能来自源本身,不是人改了渲染区。
        const named = (!selfOnly && specSrcOk && ctxText != null) ? changedSpecSections(doc, ctxText) : [];
        sections.changed = named;
        notes.push(`渲染区被改(红):SPEC 只读节正文与指纹不符${named.length ? `(被改:${named.join("、")})` : ""} —— 语义改动回 discuss 改 CONTEXT`);
      }
    }
  } else {
    notes.push(`未找到 docs/specs/${nn}-*.md`);
  }

  let tickets = { rendered: [], planned: [], changed: [], setOk: true, skipped: true };
  let ticketsPresent = false;
  const ticketsPath = join(pl, `${nn}-TICKETS.md`);
  const ticketsText = readOrNull(ticketsPath);
  if (ticketsText != null) {
    ticketsPresent = true;
    const header = parseHeader(ticketsText);
    const blocks = parseTicketsDoc(stripHeader(ticketsText));
    const plans = loadPhasePlans({ root, phase: nn });
    tickets.rendered = blocks.map((b) => b.id);
    aot: {
      if (!plans.length) {
        notes.push(`PLAN 集合缺失(.planning/${nn}-*-PLAN.md):跳过票集合与 src 检查`);
        tickets.skipped = true;
        break aot;
      }
      tickets.planned = plans.map((p) => p.id);
      const rs = [...tickets.rendered].sort(compareTicketIds).join(",");
      const ps = [...tickets.planned].sort(compareTicketIds).join(",");
      tickets.setOk = rs === ps;
      if (!tickets.setOk) notes.push(`票集合不对应(红):TICKETS [${rs}] vs PLAN [${ps}]`);
      if (selfOnly) {
        // src 跳过;self 仍验
      } else {
        ticketsSrcOk = header ? header.src === planSourceSha(plans) : false;
        srcOk = specSrcOk && ticketsSrcOk;
        if (header && header.src !== planSourceSha(plans)) notes.push("源已变(黄):PLAN 集合已改动,需重新 spec render --what tickets");
      }
    }
    if (!header) {
      selfOk = false;
      if (!selfOnly) { srcOk = false; ticketsSrcOk = false; }
      notes.push("TICKETS 缺 mm-gsd-spec 指纹头(红):不是 render 产出的文件");
    } else if (!ticketsSelfOk(header, blocks)) {
      selfOk = false;
      // 门⑤ 精度:逐票比对,指名被改的是哪一票(理由同 changedSpecSections)
      const named = (!selfOnly && ticketsSrcOk) ? changedTicketBlocks(blocks, plans) : [];
      tickets.changed = named;
      notes.push(`渲染区被改(红):TICKETS 只读字段(标题/交付/验收/票号)与指纹不符${named.length ? `(被改:${named.join("、")})` : ""}`);
    }
  } else {
    notes.push(`未找到 .planning/${nn}-TICKETS.md`);
    tickets.skipped = true;
  }

  return {
    sections, us, reqs, tickets,
    srcOk: Boolean(srcOk), selfOk: Boolean(selfOk), notes,
    specPresent, ticketsPresent,
    specPath, ticketsPath,
  };
}

// ---- import:只回写 TICKETS 的阻塞边 → PLAN depends_on,并全 phase 重推 wave ----

function setFrontmatterList(text, key, items) {
  const lines = String(text ?? "").split(/\r?\n/);
  if (lines[0] !== "---") return text;
  let end = -1;
  for (let i = 1; i < lines.length; i++) if (lines[i] === "---") { end = i; break; }
  if (end < 0) return text;
  const newLine = `${key}: [${items.join(", ")}]`;
  let at = -1;
  for (let i = 1; i < end; i++) if (new RegExp(`^${escapeRe(key)}\\s*:`).test(lines[i])) { at = i; break; }
  if (at < 0) { lines.splice(end, 0, newLine); return lines.join("\n"); }
  let stop = at + 1;
  while (stop < end && /^\s+-\s+/.test(lines[stop])) stop++;
  lines.splice(at, stop - at, newLine);
  return lines.join("\n");
}

function setFrontmatterScalar(text, key, value) {
  const lines = String(text ?? "").split(/\r?\n/);
  if (lines[0] !== "---") return text;
  let end = -1;
  for (let i = 1; i < lines.length; i++) if (lines[i] === "---") { end = i; break; }
  if (end < 0) return text;
  const newLine = `${key}: ${value}`;
  for (let i = 1; i < end; i++) {
    if (new RegExp(`^${escapeRe(key)}\\s*:`).test(lines[i])) { lines[i] = newLine; return lines.join("\n"); }
  }
  lines.splice(end, 0, newLine);
  return lines.join("\n");
}

function currentWave(text) {
  const m = String(text ?? "").match(/^wave:\s*"?(\d+)"?\s*$/m);
  return m ? Number(m[1]) : null;
}

/**
 * import --phase NN [--dry-run] [--force]:
 * 1) TICKETS 的阻塞边 → 各 PLAN depends_on;
 * 2) deriveWaves 按同 phase 全部票面重推 wave(禁单票重推);
 * 3) PLAN 写盘 atomicWriteText + .bak-mmgsd;回写后更新 TICKETS 头 src/self。
 * 未知 REQ 判红、不自动补(D-12);dry-run 只列影响面,零写盘。
 * G-40-3:写盘前必须有 render 同款 self 守卫 —— TICKETS 只读区被人改就拒写(否则静默覆盖=丢数据,
 * 且事后 check/plan-check 全绿,人以为自己改的还在);--force 才覆盖并 warn。
 */
export function importTickets({ root = process.cwd(), phase, dryRun = false, force = false } = {}) {
  const notes = [], warnings = [];
  const nn = String(phase ?? "");
  if (!PHASE_RE.test(nn)) return renderError(2, ["--phase 必须是两位以上数字"]);
  const pl = join(root, ".planning");
  const ticketsPath = join(pl, `${nn}-TICKETS.md`);
  const ticketsText = readOrNull(ticketsPath);
  if (ticketsText == null) return renderError(1, [`缺 ${ticketsPath} —— 先 spec render --what tickets`]);
  const plans = loadPhasePlans({ root, phase: nn });
  if (!plans.length) return renderError(1, [`没有 .planning/${nn}-*-PLAN.md —— 没有可回写的票面`]);

  // ---- G-40-3:只读区 self 守卫(dry-run 与真 import 都先过这一关)----
  const blocks = parseTicketsDoc(stripHeader(ticketsText));
  if (!ticketsSelfOk(parseHeader(ticketsText), blocks)) {
    if (!force) {
      return renderError(2, [
        `拒绝导入 ${ticketsPath}:TICKETS 只读渲染区已被修改(self 不符)—— 覆盖会静默丢掉你的人改。`,
        "语义改动回 discuss/plan 改 PLAN 再重渲染 TICKETS;确认要丢弃人改时加 --force。",
      ]);
    }
    warnings.push(`--force 覆盖了 TICKETS 只读渲染区被人改的 ${ticketsPath}(原 self 不符)`);
  }

  // D-12:未知 REQ 判红,不自动补
  // 存在性口径同 checkSpec:用全文(reqIdsWholeText);baseline 行不代表需求不存在(G-40-2 同族)。
  const reqText = readOrNull(join(pl, "REQUIREMENTS.md"));
  if (reqText != null) {
    const known = new Set(reqIdsWholeText(reqText));
    const unknown = [...new Set(reqIdsWholeText(ticketsText))].filter((id) => !known.has(id));
    if (unknown.length) {
      return renderError(1, [`TICKETS 引用未知 REQ:${unknown.join(",")} —— 先在 REQUIREMENTS.md 落 REQ(或回 discuss),不自动补`]);
    }
  } else {
    notes.push("REQUIREMENTS.md 缺失:跳过 REQ 存在性检查");
  }

  const rendered = blocks.map((b) => b.id).sort(compareTicketIds);
  const planned = plans.map((p) => p.id).sort(compareTicketIds);
  if (rendered.join(",") !== planned.join(",")) {
    return renderError(1, [`票集合不一致(TICKETS [${rendered.join(",")}] vs PLAN [${planned.join(",")}]) —— 先 spec render --what tickets`]);
  }
  const depsByTicket = new Map(blocks.map((b) => [b.id, b.deps ?? []]));

  const waves = deriveWaves(plans.map((p) => ({ id: p.id, depends: depsByTicket.get(p.id) ?? p.fields.depends_on })));
  const impact = [];
  for (const p of plans) {
    const curDeps = p.fields.depends_on;
    const nextDeps = depsByTicket.get(p.id) ?? curDeps;
    const curWave = currentWave(p.text);
    const nextWave = waves.get(p.id) ?? 1;
    if (!depsEqual(curDeps, nextDeps) || curWave !== nextWave) {
      impact.push({ id: p.id, path: p.path, curDeps, nextDeps, curWave, nextWave });
    }
  }
  if (!impact.length) {
    notes.push("无变化:阻塞边与 wave 都与 PLAN 一致,未写盘");
    return { code: 0, notes, warnings, impact: [], dryRun };
  }
  const describe = (i) => `${i.id}: depends_on [${i.curDeps.join(", ")}] → [${i.nextDeps.join(", ")}]; wave ${i.curWave ?? "?"} → ${i.nextWave}`;
  if (dryRun) {
    notes.push(`dry-run:将回写 ${impact.length} 份 PLAN(未写盘)`);
    for (const i of impact) notes.push(`将回写 ${describe(i)}`);
    return { code: 0, notes, warnings, impact, dryRun: true };
  }

  for (const i of impact) {
    writeFileSync(i.path + ".bak-mmgsd", readFileSync(i.path, "utf8"), "utf8");
    let next = setFrontmatterList(readFileSync(i.path, "utf8"), "depends_on", i.nextDeps);
    next = setFrontmatterScalar(next, "wave", i.nextWave);
    atomicWriteText(i.path, next);
    notes.push(`已回写 ${describe(i)}(备份 ${i.path}.bak-mmgsd)`);
  }

  // 回写后按新 PLAN 集合重建 TICKETS:阻塞边来自已回写值,人注/勾选保留;头 src/self 更新
  const newPlans = loadPhasePlans({ root, phase: nn });
  const built = buildTicketsText({ phase: nn, plans: newPlans, existing: blocks, depsOverride: depsByTicket });
  const header = headerLine(planSourceSha(newPlans), built.self, "tickets");
  const nextTickets = built.text.replace(/^<!--\s*mm-gsd-spec[^\n]*-->/, header);
  atomicWriteText(ticketsPath, nextTickets);
  notes.push(`已更新 TICKETS 指纹头(${ticketsPath})`);
  return { code: 0, notes, warnings, impact, dryRun: false, path: ticketsPath };
}

// ---- CLI ----

function usage() {
  return [
    "mm-gsd spec —— 人读 SPEC/TICKETS 双形态(渲染/校验/回写)",
    "",
    "  spec render --what spec    --phase <NN> --slug <S> [--force]   只消费 CONTEXT",
    "  spec render --what tickets --phase <NN> [--force]              只消费 PLAN 集合(不需 slug)",
    "  spec check  --phase <NN> [--self-only]                        校验双哈希/节/US/票集合",
    "  spec import --phase <NN> [--dry-run] [--force]                  阻塞边回写 PLAN + 全 phase 重推 wave",
    "  spec --list [--phase <NN>]                                    列出 SPEC 节与 TICKETS 票号",
    "  spec --ticket <NN-MM>                                         打印单票只读面",
    "",
    "退出码:0 成功 / 1 判红 / 2 用法错误或拒写(渲染区 self 不符)。没有 --what all(两源不齐时语义歧义)。",
    "--self-only:CI 无源时只验渲染区未被改(跳过 src 与 REQ 存在性并出 note)。",
  ].join("\n");
}

function printResult(res) {
  for (const n of res.notes ?? []) console.log(n);
  for (const w of res.warnings ?? []) console.log(`! ${w}`);
}

function listDocs(root, phase) {
  const out = [];
  const specsDir = join(root, "docs", "specs");
  try {
    for (const f of readdirSync(specsDir).sort()) {
      if (!f.endsWith(".md")) continue;
      if (phase && !f.startsWith(`${phase}-`)) continue;
      const text = readOrNull(join(specsDir, f));
      const doc = parseSpecDoc(stripHeader(text ?? ""));
      out.push(`SPEC ${join(specsDir, f)}`);
      for (const s of doc.sections) out.push(`  ## ${s.heading}${s.body ? ` (${s.body.split(/\r?\n/).length} 行)` : ""}`);
    }
  } catch { /* docs/specs 不存在 */ }
  const pl = join(root, ".planning");
  let ticketsFiles = [];
  try { ticketsFiles = readdirSync(pl).filter((f) => f.endsWith("-TICKETS.md") && (!phase || f.startsWith(`${phase}-`))).sort(); } catch { ticketsFiles = []; }
  for (const f of ticketsFiles) {
    const text = readOrNull(join(pl, f));
    const blocks = parseTicketsDoc(stripHeader(text ?? ""));
    out.push(`TICKETS ${join(pl, f)}`);
    for (const b of blocks) out.push(`  ## ${b.id} ${b.title}`);
  }
  return out.length ? out : ["没有 SPEC/TICKETS(先 spec render)"];
}

function printTicket(root, id) {
  const m = String(id ?? "").match(/^(\d+)-([0-9A-Za-z]+)$/);
  if (!m) return { code: 2, text: "票号形如 40-02" };
  const text = readOrNull(join(root, ".planning", `${m[1]}-TICKETS.md`));
  if (text == null) return { code: 1, text: `缺 .planning/${m[1]}-TICKETS.md` };
  const block = parseTicketsDoc(stripHeader(text)).find((b) => b.id === id);
  if (!block) return { code: 1, text: `${id} 不在 TICKETS 里` };
  return { code: 0, text: [...block.selfLines, ...block.edgeLines, ...(block.humanLines ? ["", block.humanLines] : [])].join("\n") };
}

/** CLI 入口;返回退出码 0/1/2。import 本模块不会调用它(import.meta.url 守卫)。 */
export async function main(argv = []) {
  const root = process.cwd();
  if (!argv.length || argv.includes("--help") || argv[0] === "help") {
    console.log(usage());
    return argv.length ? 0 : 2;
  }
  const val = (f) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : null; };
  const has = (f) => argv.includes(f);

  if (argv[0] === "--list") {
    for (const line of listDocs(root, val("--phase"))) console.log(line);
    return 0;
  }
  if (argv[0] === "--ticket") {
    const r = printTicket(root, val("--ticket"));
    console.log(r.text);
    return r.code;
  }

  const sub = argv[0];
  const phase = val("--phase");
  if (!phase) { console.error("缺 --phase <NN>"); return 2; }
  if (sub === "render") {
    const what = val("--what");
    const res = render({ root, phase, what, slug: val("--slug"), force: has("--force") });
    printResult(res);
    return res.code;
  }
  if (sub === "check") {
    const res = checkSpec({ root, phase, selfOnly: has("--self-only") });
    for (const n of res.notes) console.log(n);
    console.log(`sections=${res.sections.ok ? "ok" : "red"} us=${res.us.ok ? "ok" : "red"} reqs=${res.reqs.ok ? "ok" : "red"} tickets=${res.tickets.setOk ? "ok" : "red"} src=${res.srcOk ? "ok" : "stale"} self=${res.selfOk ? "ok" : "red"}`);
    const ok = res.sections.ok && res.us.ok && res.reqs.ok && res.tickets.setOk && res.srcOk && res.selfOk;
    return ok ? 0 : 1;
  }
  if (sub === "import") {
    const res = importTickets({ root, phase, dryRun: has("--dry-run"), force: has("--force") });
    printResult(res);
    return res.code;
  }
  console.error(`未知子命令 ${sub}\n\n${usage()}`);
  return 2;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main(process.argv.slice(2)).then((code) => process.exit(code)).catch((e) => {
    console.error(String(e?.message || e));
    process.exit(2);
  });
}
