// bin 解析:自测要真跑「用户侧命令 mm-gsd …」(D-06),但 bin 在两种形态里位置不同。
//
// 形态 A(仓内开发):skills/mm-gsd-loop/references/ → 上溯三级到仓根 → bin/mm-gsd.mjs
// 形态 B(npm 装回):~/.agents/skills/mm-gsd-loop/references/ → 上溯三级到 ~/.agents/ → 没有 bin/
//                  npm 把 bin 装到全局 prefix/bin(mm-gsd 已在 PATH 上),仓内相对路径失效。
//
// 病:自测硬编码仓内相对路径 ⇒ 装回形态下 D-06 与 update 两组用例全红(7 项),
// 读起来像「装回版坏了」,实际是自测的路径假设不成立。装回形态恰恰是最该验的形态
// (用户拿到的那一份),所以这里必须两种形态都能找到 bin。
//
// 解析顺序:① 仓内相对路径(开发形态最直接) ② npm 全局 prefix/bin(装回形态) ③ PATH 上的 mm-gsd。
// 都找不到 → 返回 null,由调用方给出明确失败(而不是 execFileSync 报 ENOENT 那种天书)。
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** npm 全局 prefix(拿不到返回 null) */
function npmPrefix() {
  for (const args of [["config", "get", "prefix"], ["bin", "-g"]]) {
    for (const opts of [{ encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }, { encoding: "utf8", shell: true, stdio: ["ignore", "pipe", "ignore"] }]) {
      try {
        const out = execFileSync("npm", args, opts).trim();
        if (out && out !== "Unknown command" && !out.startsWith("npm ERR") && !out.includes("Unknown command")) return out;
      } catch { /* 换下一种方式 */ }
    }
  }
  return null;
}

/**
 * 找到可跑的 mm-gsd bin 路径。
 * @param {string} fromFile 调用方所在文件(用它的 import.meta.url 推仓内相对位置)
 * @returns {string|null}
 */
export function locateMmGsdBin(fromFile) {
  // ① 仓内:skills/mm-gsd-loop/references/x.mjs → ../../../bin/mm-gsd.mjs
  try {
    const local = fileURLToPath(new URL("../../../bin/mm-gsd.mjs", fromFile));
    if (existsSync(local)) return local;
  } catch { /* URL 推不出就换下一种 */ }
  // ①b 装回形态:skill 目录在 ~/.agents/skills/mm-gsd-loop/,包根在 npm 的
  // node_modules/mm-gsd-core/(npm 把包平铺,skills/ 与 bin/ 同级)。从 skill 目录上溯找到
  // 「含 skills/ 且含 bin/」的那个祖先 —— 那就是被测的这一份的包根。
  try {
    const here = fileURLToPath(new URL(".", fromFile)); // .../skills/mm-gsd-loop/references/
    let dir = here;
    for (let i = 0; i < 6; i++) {
      const cand = join(dir, "bin", "mm-gsd.mjs");
      const isPkgRoot = existsSync(join(dir, "skills")) && existsSync(join(dir, "package.json"));
      if (isPkgRoot && existsSync(cand)) return cand;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch { /* 推不出就换下一种 */ }
  // ② npm 全局 prefix/bin
  const prefix = npmPrefix();
  if (prefix) {
    // npm 在 Windows 上生成的是 .cmd/.ps1 —— **那是批处理/PS 脚本,node 不能直接执行它**
    // (execFileSync(node, ["x.cmd"]) 会失败)。所以这里只认「node 能直接跑的入口」:
    // prefix/node_modules/mm-gsd-core/bin/mm-gsd.mjs(npm 包里 bin/ 一定在,见 files 白名单)。
    // .cmd/.ps1 的内容解析放到 ③(PATH 分支),那里会把 shim 还原成真 .mjs。
    const mod = join(prefix, "node_modules", "mm-gsd-core", "bin", "mm-gsd.mjs");
    if (existsSync(mod)) return mod;
    const posix = join(prefix, "bin", "mm-gsd");
    if (existsSync(posix) && posix.endsWith(".mjs")) return posix;
  }
  // ③ PATH 上的 mm-gsd(可能是 shell shim,读内容找真入口)
  for (const whereCmd of [["where", ["mm-gsd"]], ["which", ["mm-gsd"]]]) {
    let which = [];
    try {
      which = execFileSync(whereCmd[0], whereCmd[1], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    } catch { /* 没有该命令就换下一种 */ }
    for (const p of which) {
      if (p.endsWith(".mjs") && existsSync(p)) return p;
      // shim 内容里写着真入口,两种形态:
      //  · npm 的 .cmd:"%_prog%" "%dp0%\node_modules\mm-gsd-core\bin\mm-gsd.mjs"(%dp0% = shim 目录)
      //  · Git Bash 的无扩展名 shim:$basedir/node_modules/mm-gsd-core/bin/mm-gsd.mjs($basedir = shim 目录)
      let body = "";
      for (const cmd of [["cmd", ["/c", "type", p]], ["cat", [p]]]) {
        try { body = execFileSync(cmd[0], cmd[1], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); break; } catch { /* 换下一种 */ }
      }
      if (!body) continue;
      const dir = p.slice(0, Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")));
      const expanded = body.replace(/%~dp0%|\$dp0|%dp0%/gi, dir).replace(/\$basedir|\$\{basedir\}/gi, dir);
      // 逐个候选验存在性 —— 变量没替换干净的候选会 existsSync 为假,不能直接返回
      const cands = [];
      const mAbs = expanded.match(/([A-Za-z]:[\\/][^\r\n"']*\\bin\\mm-gsd\.mjs)/);
      const mPosix = expanded.match(/([^\s"']*\/bin\/mm-gsd\.mjs)/);
      if (mAbs) cands.push(mAbs[1]);
      if (mPosix) cands.push(mPosix[1]);
      const rel = expanded.match(/node_modules[\\/]mm-gsd-core[\\/]bin[\\/]mm-gsd\.mjs/i);
      if (rel) cands.push(join(dir, "node_modules", "mm-gsd-core", "bin", "mm-gsd.mjs"));
      for (const c of cands) {
        if (c && existsSync(c)) return c;
        // Git Bash 视角的路径(/c/...)在 node 里不存在 → 转成 Windows 形态再试
        const win = c && c.startsWith("/") ? "C:" + c.replace(/\//g, "\\") : null;
        if (win && existsSync(win)) return win;
      }
    }
  }
  return null;
}
