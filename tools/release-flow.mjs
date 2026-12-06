// 发布与晋级 —— mm-gsd-core 自己的发版通道。
//
// 为什么独立成文件:mmc.mjs 顶过 700 上限两次(本仓先例:gh-issues.mjs、rule-baseline.mjs
// 都是顶破时抽出去的)。phase 03 要加 promote 与标签时效门禁,主文件放不下 ——
// 就地扩是那条路的终点。
//
// 三个角色:
//   release  发版:门禁 → 版本 → 提交打标签 → npm publish → 钉 next → 推 git → 从 npm 装回来
//   promote  晋级:把某个已发布版本钉到 latest(秒级,不重新构建、不重跑发布链)
//   checkTags 标签时效门禁:预发布通道不得比正式通道旧 —— 通道腐烂的唯一方式
//
// 两条通道各给谁用(03-CONTEXT D-01/D-02):
//   latest 给不想读文档的人(默认,必须指向最稳那条)
//   next   给要新功能的人(刚发出来的那份)
// 回退走 git revert + 重发,先落 next 自测、确认无误再转 latest —— 没有「该不该退」的
// 判据之前不接自动回退(那是在用不可靠的判断保护不可逆的动作)。

import { readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HOME_SKILLS = join(homedir(), ".agents", "skills");
const MANIFEST_NAME = ".mm-gsd-install.json";
const readJSON = (p, fallback) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return fallback; } };

/**
 * 版本号比较:返回 -1 / 0 / 1。
 *
 * 带预发布后缀时 0.5.0-rc.1 < 0.5.0(semver 口径)。
 * 不用字符串比较:字符串会把 "0.10.0" 判成小于 "0.9.0"。
 */
export function compareVersions(a, b) {
  const parse = (v) => {
    const [core, pre] = String(v ?? "").trim().replace(/^v/, "").split("-");
    const nums = core.split(".").map((n) => Number(n) || 0);
    return { nums, pre: pre ?? "" };
  };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;          // 正式版 > 同号预发布版
  if (!y.pre) return -1;
  return x.pre > y.pre ? 1 : -1;
}

/**
 * 标签结论(纯函数,可离线判):
 *   error —— 预发布通道比正式通道旧:通道在腐烂
 *   warn  —— 通道还没建 / 读不到正式通道:判不了,但不判红
 *   pass  —— 通道正常
 */
export function tagsVerdict({ next, latest } = {}) {
  if (!next) return { level: "warn", message: "预发布通道(next)还没建 —— 第一次 mmc release 后自动建立" };
  if (!latest) return { level: "warn", message: "正式通道(latest)读不到 —— 判不了通道有没有在腐烂" };
  const c = compareVersions(next, latest);
  if (c < 0) return { level: "error", message: `预发布通道(next=${next})比正式通道(latest=${latest})旧 —— 通道在腐烂` };
  return { level: "pass", message: `通道正常(next=${next} ≥ latest=${latest})` };
}

/**
 * 读 npm 上的 dist-tags。查不到就说查不到 ——
 * **不能**把「查不到」当成「标签没问题」(那是假绿)。
 *
 * `--prefer-online` 不是洁癖:npm 的 packument 有本地缓存,刚 promote 完再读,
 * 读到的可能还是 promote 之前的旧标签 —— 2026-11-19 实测:晋级 0.7.12 后立刻读,
 * 报的还是 latest=0.7.11(直连 registry 读是 0.7.12)。通道核对读到旧值 = 假绿。
 */
export function readDistTags(pkg, exec = execFileSync) {
  try {
    const out = exec("npm.cmd", ["view", pkg, "dist-tags", "--json", "--prefer-online"], { encoding: "utf8", shell: true, stdio: "pipe" });
    return { ok: true, tags: JSON.parse(out) };
  } catch (e) {
    return { ok: false, tags: {}, error: String(e.stderr || e.message).split("\n")[0] };
  }
}

/** 判定一段结果并汇报。单独抽出来:自证要拿它跑一遍假标签,证明整条路径都会红 */
function reportTags(report, pkg, live) {
  if (!live.ok) { report.info(`查不到 ${pkg} 在 npm 上的 dist-tags(${live.error})—— 没核对,不判红`); return true; }
  const v = tagsVerdict({ next: live.tags.next, latest: live.tags.latest });
  if (v.level === "error") { report.fail(v.message); return false; }
  if (v.level === "warn") { report.info(v.message); return true; }
  report.pass(v.message);
  return true;
}

/**
 * 标签时效门禁:预发布通道不得比正式通道旧。
 * 查不到 npm 时判「没核对」而不是判红(照 R-17 的先例:外部依赖不在时不能判红);
 * 通道还没建时也只警告 —— 第一次 release 之前整仓恒红,那是墙不是门(T-13)。
 *
 * @param readTags 读标签的方式(自测时注入假的)
 */
export function checkTags(report, readTags = readDistTags) {
  const pkg = readJSON(join(ROOT, "package.json"), {}).name;
  // 自证会红:用一对假标签(正式通道比预发布通道新)跑一遍**整条判定路径**,
  // 确认它真的给出 error 级结论。门禁自己不会红,就没有人知道它坏了
  // (check-report-fails-loud 的先例)。
  const fake = { pass: () => {}, fail: (m) => fake.fails.push(m), info: () => {}, fails: [] };
  const red = reportTags(fake, pkg, { ok: true, tags: { next: "0.0.1", latest: "9.9.9" } });
  if (red !== false || !fake.fails.length) {
    report.fail("标签门禁自证失败:喂 next=0.0.1/latest=9.9.9 竟没判红 —— 判定逻辑坏了");
    return false;
  }
  report.info("标签门自证会红(喂 next=0.0.1/latest=9.9.9 → 判红)");
  return reportTags(report, pkg, readTags(pkg));
}

/**
 * 发版时用的 publish 命令。**只落 next** —— latest 是给不想读文档的人的默认,
 * 必须指向最稳那条,而不是最新那条(03-CONTEXT D-01,拿 vue 的 latest=3.5.44
 * 而 rc 已到 3.6.0-rc.12 做例证)。
 *
 * npm publish 默认落 latest —— 于是「发个版」顺手把正式通道也带走了。
 * 2026-10-22 真发 0.4.1 时就是这样:latest 从 0.4.0 跳到了 0.4.1,
 * 而这条通道自己的收尾文案还写着「latest 未动」。**文案在撒谎,代码在照做。**
 *
 * 单独导出是为了让门禁能断言这条命令 —— 命令构造与调用点是同一处,
 * 不是「构造处一份、断言处另一份」的两处真相源。
 */
export function publishArgs() {
  return ["publish", "--access", "public", "--tag", "next"];
}

/**
 * 造命令组。log 工具由调用方注入 —— 本模块不自己决定怎么显示。
 *
 * exec / readTags 只给 promote 用:门禁要能断言「默认路径真的没碰 registry」,
 * 而不碰 registry 正是可判事实(有没有发出过 dist-tag add)。不注入就没法在
 * 隔离环境里证它 —— 只能拿真 registry 去试,那等于用公开标签做实验。
 */
export function makeReleaseFlow({ log, ok, bad, warn, head, C, health, exec = execFileSync, readTags = readDistTags }) {
  return {
    // 发版。顺序有讲究 —— 先发 npm,再从 npm 装回来,
    // 这样「装出去的那份」和「发出去的那份」是同一份,不会出现本地改了没发的情况。
    async release(args) {
      head("release —— 发布部署");
      const pkgPath = join(ROOT, "package.json");
      const pkg = readJSON(pkgPath, {});
      const bump = args.includes("--patch") ? "patch" : args.includes("--minor") ? "minor" : args.includes("--major") ? "major" : null;
      const explicit = args.find((a) => /^\d+\.\d+\.\d+/.test(a));
      // 认不出来的参数必须当场说。`release --bump patch` 曾被静默忽略,
      // 拿旧版本号去发布 —— 用户以为在升版本,实际发布的是上一次的版本(T-09 同族)。
      const known = new Set(["--patch", "--minor", "--major"]);
      const junk = args.filter((a) => !known.has(a) && !/^\d+\.\d+\.\d+/.test(a));
      if (junk.length) { bad("不认识的参数:" + junk.join(" ") + "\n      合法:--patch / --minor / --major / 显式版本号"); return 1; }
      if (!bump && !explicit) { bad("没说升哪个版本 —— 加 --patch / --minor / --major,或直接给版本号"); return 1; }

      // 1) 门禁必须全绿 —— 不绿就不许发
      log("  1/7 跑门禁");
      if ((await health()) !== 0) { bad("门禁没过,不发布"); return 1; }

      // 2) 版本
      let version = pkg.version;
      if (explicit) version = explicit.replace(/^v/, "");
      else if (bump) {
        const [ma, mi, pa] = version.split(".").map(Number);
        version = bump === "major" ? ma + 1 + ".0.0" : bump === "minor" ? ma + "." + (mi + 1) + ".0" : ma + "." + mi + "." + (pa + 1);
      }
      if (version !== pkg.version) {
        // 旧版本号要在改写前存下来 —— 改完再打日志会打成「0.7.11 → 0.7.11」,
        // 读的人以为没升版本(2026-11-19 真发布过一次,日志就是这么骗人的)。
        const prev = pkg.version;
        pkg.version = version;
        writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
        log("  2/7 版本 " + prev + " → " + version);
      } else log("  2/7 版本 " + version + "(未变)");

      // 3) 提交 + 打标签
      log("  3/7 提交与打标签");
      const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim();
      if (dirty) {
        try {
          execFileSync("git", ["add", "-A"], { cwd: ROOT, stdio: "pipe" });
          execFileSync("git", ["commit", "-m", "release: v" + version], { cwd: ROOT, stdio: "pipe" });
          log("      已提交改动");
        } catch (e) { bad("提交失败:" + String(e.stderr || e.message).split("\n")[0]); return 1; }
      } else log("      工作区干净");
      // 标签要打**附注标签**(annotated):`git push --follow-tags` 只推附注标签,
      // 轻量标签留在本地 —— 远端从 v0.2.0 起就没有任何版本标签,发版末尾给的
      // GitHub release 链接全是 404(实测:本地 v0.4.0…v0.4.3,远端只有
      // v0.1.0/v0.1.1/v0.2.0)。附注标签顺带带上发版说明。
      try { execFileSync("git", ["tag", "-a", "-f", "-m", "release v" + version, "v" + version], { cwd: ROOT, stdio: "pipe" }); log("      已打标签 v" + version); }
      catch { log("      标签 v" + version + " 已存在"); }

      // 4) 发 npm —— 只落 next。latest 是给不想读文档的人的默认,发版不许带走它。
      log("  4/7 发布到 npm(预发布通道 next)");
      try {
        const out = execFileSync("npm", publishArgs(), { cwd: ROOT, encoding: "utf8", stdio: "pipe", shell: process.platform === "win32" });
        log("      " + out.split("\n").filter((l) => l.includes("+")).join(" ").trim());
      } catch (e) {
        bad("npm publish 失败:\n" + String(e.stdout || "") + String(e.stderr || e.message));
        log("      常见原因:账号未开 2FA 且 token 没有 bypass 2FA 权限(见 README「发布」)");
        return 1;
      }

      // 5) 确认 next 真的钉上了 —— publish 已经带了 --tag next,这里是复核:
      //    要新功能的人装 next 就拿到,latest 一点不动(它是给不想读文档的人的默认)。
      log("  5/7 复核预发布通道 next");
      try {
        execFileSync("npm.cmd", ["dist-tag", "add", pkg.name + "@" + version, "next"], { encoding: "utf8", shell: true, stdio: "pipe" });
        ok("next → " + version + "(latest 未动)");
      } catch (e) {
        bad("钉 next 失败:" + String(e.stderr || e.message).split("\n")[0]);
        log("      版本已经发出去了,但 next 没钉上 —— 补一次:mmc promote " + version + " --channel next --execute");
        return 1;
      }

      // 6) 推 git
      log("  6/7 推送 GitHub");
      try {
        execFileSync("git", ["push", "origin", "main", "--follow-tags"], { cwd: ROOT, stdio: "pipe" });
        ok("已推送 main 与标签");
      } catch (e) { bad("git push 失败:" + String(e.stderr || e.message).split("\n")[0]); return 1; }
      // 标签**真的**到远端了吗 —— push 返回 0 不代表标签在远端:`--follow-tags` 只推附注标签,
      // 轻量标签会被静默留在本地。实测:远端从 v0.2.0 起一个版本标签都没有,
      // 每次发版末尾给的 GitHub release 链接全是 404,而发版当时报的是「已推送」。
      try {
        const remoteTags = execFileSync("git", ["ls-remote", "--tags", "origin"], { cwd: ROOT, encoding: "utf8", stdio: "pipe" });
        if (!remoteTags.includes("refs/tags/v" + version)) { bad(`标签 v${version} 不在远端 —— GitHub release 链接会 404`); return 1; }
        ok("标签 v" + version + " 已在远端");
      } catch (e) {
        warn("查不到远端标签(可能是网络问题,也可能标签没推上去):" + String(e.stderr || e.message).split("\n")[0]);
      }

      // 7) 从 npm 装回来 —— 必须是 registry 上那一份,不是仓库里那份
      //    npm publish 返回 ≠ 版本已可装:npm 有传播延迟,而且 staged publish 会留占位。
      //    拿仓库副本装回来并写上 npm 来源,是这条注释曾经描述、代码却没做的假绿(T-07)。
      log("  7/7 从 npm 装回本机");
      const spec = pkg.name + "@" + version;
      const sb = join(tmpdir(), "mmc-release-inst");
      // 判据是「能装」,不是「查得到」:npm 的 packument 与 tarball 传播不同步 ——
      // 2026-11-19 实测 metadata 十几分钟内可见、tarball 还在 404,而 publish
      // 那行早就报成功。用 npm view 判活会把「还没同步」误判成「没发出去」,
      // 于是一次成功的发布停在第 7 步,逼人手工补 —— 假红比慢更坏。
      // 轮询到能装为止(最长 12 分钟);装不上才是真的没发出去。
      let installed = false;
      let lastErr = "";
      for (let i = 0; i < 12; i++) {
        rmSync(sb, { recursive: true, force: true });
        try {
          execFileSync("npm.cmd", ["install", "--prefix", sb, "--no-audit", "--no-fund", "--prefer-online", spec], { encoding: "utf8", shell: true, stdio: "pipe", timeout: 180000 });
          installed = true;
          break;
        } catch (e) {
          lastErr = String(e.stderr || e.message || "").split("\n").find((l) => l.includes("npm error")) || "安装失败";
          if (i) log(`      registry 还没同步(第 ${i + 1} 次)…… 再等 60s`);
          else log("      registry 还没同步,等它生效(最长 12 分钟)");
          try { execFileSync(process.execPath, ["-e", "setTimeout(()=>{},60000)"], { stdio: "ignore" }); } catch {}
        }
      }
      if (!installed) {
        bad(`registry 上 ${spec} 装不上(轮询 12 分钟仍未见)—— 发出去的没生效,别信 publish 那行 "+name+version"`);
        log("      最后一次错误:" + lastErr);
        return 1;
      }
      try {
        execFileSync(process.execPath, [join(sb, "node_modules", pkg.name, "bin", "mm-gsd.mjs"), "install"], { encoding: "utf8", stdio: "pipe" });
        const mf = JSON.parse(readFileSync(join(HOME_SKILLS, MANIFEST_NAME), "utf8"));
        if (mf.source !== "npm:" + spec) { bad(`装回来的来源是 ${mf.source},不是 npm —— 装错了东西`); return 1; }
        ok(`本机 ~/.agents/skills/ 已更新到 ${version}(来源已核对:${mf.source})`);
      } catch (e) {
        bad("装回本机失败:" + String(e.stdout || "") + String(e.stderr || e.message).split("\n")[0]);
        // 不能建议 mmc sync —— sync 装仓库副本(source=repo:),4 行前的验收判据要求 source=npm:,
        // 照它做永远过不了。2026-12-03 v0.7.32 实测踩坑(I-030)。
        log("      npm 上已经有了,补装走 npm 通道(带版本号,不带 = latest 旧版):");
        log("        npm i -g " + pkg.name + "@" + version + " && npx " + pkg.name + " install --yes");
        log("      然后核对 ~/.agents/skills/.mm-gsd-install.json 的 source === npm:" + spec);
        return 1;
      } finally { rmSync(sb, { recursive: true, force: true }); }

      log("");
      ok("v" + version + " 发布完成");
      log("  预发布:   npx mm-gsd-core@next(" + version + ",已钉在 next 上)");
      log("  正式通道: npx mm-gsd-core —— 仍是上一条最稳版本;要让它跟上,显式跑一次");
      log("            mmc promote " + version + " --execute");
      log("  GitHub:   https://github.com/monsterbude123/mm-gsd-core/releases/tag/v" + version);
      log("");
      return 0;
    },

    // 晋级:把某个已发布版本钉到正式通道 latest。秒级 —— 不重新构建、不重跑发布链。
    //
    // **默认只演练**:改 npm 的标签是外部副作用(拍板权第 3 类),工具不该自己按下扳机 ——
    // 「批 promote」是人保留的动作(03-CONTEXT D-04)。真要改必须显式 --execute。
    // (曾经写成「带 --dry-run 才演练」,于是默认路径直接改公开的 registry ——
    //  探针在隔离环境里抓到:不带参数就真的发了 dist-tag add。计划里写的是默认演练。)
    async promote(args) {
      head("promote —— 把已发布版本晋级到正式通道(latest)");
      const version = args.find((a) => /^\d+\.\d+\.\d+/.test(a));
      const dryRun = args.includes("--dry-run");
      const really = (args.includes("--execute") || args.includes("--yes")) && !dryRun;
      const force = args.includes("--force");
      const channel = args.includes("--channel") ? "next" : "latest";
      const junk = args.filter((a) => !["--dry-run", "--execute", "--yes", "--force", "--channel"].includes(a) && !/^\d+\.\d+\.\d+/.test(a));
      if (junk.length) { bad("不认识的参数:" + junk.join(" ") + "\n      合法:<版本> [--execute] [--channel] [--dry-run] [--force]"); return 1; }
      // D-01(对抗审批实测):--dry-run 与 --execute 同传时,旧写法里 --dry-run 被白名单收下却
      // 从不读它 —— 于是「--execute --dry-run」照样真发 registry。演练旗标必须真生效:
      // 显式 --dry-run 时强制走演练,且与 --execute 同传是自相矛盾的指令(报错,不猜哪个赢)。
      if (dryRun && (args.includes("--execute") || args.includes("--yes"))) {
        bad("--dry-run 与 --execute 不能同传 —— 一个说演练一个说真跑,工具不替你猜;去掉 --execute 即演练");
        return 1;
      }
      if (!version) { bad("用法:mmc promote <版本> [--execute] [--channel]"); return 1; }
      const pkg = readJSON(join(ROOT, "package.json"), {});
      const spec = pkg.name + "@" + version;
      const cmd = `npm dist-tag add ${spec} ${channel}`;
      if (!really) {
        log(`  ${C.d}默认只演练,不碰 registry。真要晋级加 --execute:${C.x}`);
        log(`  ${cmd}`);
        log(`  晋级后自测:npm install ${spec} → node ~/.agents/skills/mm-gsd-loop/scripts/gsd-state-check.mjs --templates`);
        return 0;
      }
      // 真跑之前先看现在的标签:晋级不该让通道往回退。
      const live = readTags(pkg.name);
      if (live.ok && live.tags[channel] && compareVersions(version, live.tags[channel]) < 0) {
        bad(`${version} 比当前 ${channel}(${live.tags[channel]})旧 —— 晋级会让通道往回退`);
        return 1;
      }
      // D-02(对抗审批实测):读不到当前标签时,旧写法整条护栏短路(短路在 live.ok 为假时),
      // 于是「核对失败」静默变成「放行」—— 0.0.1 也能把 latest 往回退。核对失败不等于许可:
      // 真跑分支 fail-closed,除非显式 --force(人要的正是「核不到也发」时才写它)。
      if (!live.ok) {
        if (!force) {
          bad(`读不到 npm 当前标签(${live.error || "registry 不可达"})—— 核对「${channel} 不会往回退」失败,不发`);
          log(`    ${C.d}离线时可显式加 --force 跳过这道核对(那时通道可能往回退,自己判断)${C.x}`);
          return 1;
        }
        warn(`读不到 npm 当前标签(${live.error || "registry 不可达"})—— 按 --force 放行,${channel} 可能往回退`);
      }
      try {
        exec("npm.cmd", ["dist-tag", "add", spec, channel], { encoding: "utf8", shell: true, stdio: "pipe" });
        ok(`${spec} 已晋级到 ${channel}`);
      } catch (e) { bad("晋级失败:" + String(e.stderr || e.message).split("\n")[0]); return 1; }
      const after = readTags(pkg.name);
      if (after.ok) {
        const v = tagsVerdict({ next: after.tags.next, latest: after.tags.latest });
        log("  " + v.message);
      } else log("  " + C.d + "晋级后没核对到标签(查不到 registry):" + after.error + C.x);
      log(`\n  下一步:正式通道是给不想读文档的人的默认 —— 要新功能的人装 next(见 AGENTS.md 的回退路径)${C.x}\n`);
      return 0;
    },

  };
}
