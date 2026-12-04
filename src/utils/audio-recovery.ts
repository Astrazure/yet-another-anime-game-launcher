import { exec, log, rawString } from "@utils";

/**
 * 游戏内音频切换的快速恢复。
 *
 * 背景：Wine 的 winecoreaudio 只在进程启动时枚举一次设备。耳机断连、切换输出
 * 设备之后，Wine 仍然抓着那个已经失效的设备号，游戏就会永久静音
 * （表现为游戏里没声音，但系统其它 App 正常）。
 *
 * 唯一不需要退出游戏的办法是把 macOS 的 CoreAudio 服务重启，让所有设备重新
 * 编号，Wine 才会重新识别。代价是音频会有一两秒中断，但不会丢游戏进度。
 */
export async function restartAudioService() {
  await log("audio recovery: restarting coreaudiod");
  await exec([
    "osascript",
    "-e",
    rawString(
      `do shell script "killall coreaudiod" with administrator privileges`
    ),
  ]);
  await log("audio recovery: coreaudiod restarted");
}
