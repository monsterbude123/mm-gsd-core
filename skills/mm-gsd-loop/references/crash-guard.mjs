// 崩溃兜底(I-039,#48):门禁自己崩了必须以非零退出 + CRASHED 标记,不允许崩成静默。
// 为什么必须有:--quiet 模式下 Node 未处理异常的报错走 stderr,编排层只看退出码 —— 而
// --quiet + 崩溃在部分路径下退出 0(实测 #48),phase 就「崩着过了门」。
// installCrashGuard 把任何未捕获异常/unhandled rejection 转成 exit 1;err 与人读通道由
// 调用方注入(主脚本传入自己的 err/out 与 argv,模块不复制解析逻辑)。
// exit 1 会触发主脚本既有的 process.on("exit") 遥测钩子 —— 先改 runRec(errors)再退出,
// 遥测记的就是 CRASHED 行。
let installed = false;
export function installCrashGuard({ err, out, argv, tag = "check" }) {
  if (installed) return;
  installed = true;
  const brief = (e) => String(e?.stack ?? e).split("\n").slice(0, 3).join(" | ");
  const crash = (kind, e) => {
    err(`CRASHED(${kind}): ${brief(e)}`, "门禁自身故障 —— 别当成「验证通过」;带此行报修");
    if (!argv.includes("--json") && !argv.includes("--quiet")) {
      out(`  ✗ CRASHED(${kind}): ${brief(e)}`);
      out(`      → 门禁自身故障 —— 别当成「验证通过」;带此行报修`);
    }
    process.exit(1);
  };
  process.on("uncaughtException", (e) => crash("uncaught", e));
  process.on("unhandledRejection", (e) => crash("unhandled-rejection", e));
}
