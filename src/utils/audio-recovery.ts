import { exec, log, rawString } from "@utils";

/**
 * 重启 macOS 的 CoreAudio 服务。
 *
 * 为什么有用：Wine 把设备名固定映射到注册表里的 GUID，并在启动时记住设备 ID。
 * 耳机断连/切换输出设备后，那个 ID 失效但 Wine 不肯换 → 游戏永久静音。
 * coreaudiod 重启会让所有设备重新枚举、重新编号，Wine 下一次操作失败后
 * 会按设备名重建 AudioUnit，从而重新连上（2026-11-22 实测恢复，设备 id 110→111）。
 *
 * 注意：必须真正执行成功才有效。osascript 需要管理员授权，密码框被取消
 * （游戏窗口抢焦点时很常见）会返回 -128，此时什么都没发生——所以要把
 * 失败原因写进日志，否则界面只会"闪一下"。
 */
export async function restartAudioService() {
  await log("audio recovery: restarting coreaudiod");
  try {
    const { stdOut, stdErr } = await exec([
      "osascript",
      "-e",
      rawString(
        `do shell script "killall coreaudiod" with administrator privileges`
      ),
    ]);
    await log(
      `audio recovery: coreaudiod restarted (stdout=${stdOut.trim()} stderr=${stdErr.trim()})`
    );
  } catch (e: unknown) {
    await log(`audio recovery: FAILED (${e})`);
    throw e;
  }
}
