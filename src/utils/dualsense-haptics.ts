import { exec, log, resolve, writeFile } from "@utils";
import { Wine, getCorrectWineBinary } from "../wine";

/**
 * DualSense 音频触觉修复 + 设备注册表维护（macOS + Wine）
 *
 * 背景：DualSense 的震动不是 HID 报文，而是手柄额外枚举成的 4 声道音频设备的
 * 第 3/4 声道。Wwise（原神用的音频引擎）靠 PKEY_Device_ContainerId 把音频端点
 * 和 HID 手柄认成同一个物理设备，而 Wine 的 winecoreaudio 驱动从不写这个属性，
 * 于是游戏静默关闭震动。
 *
 * ContainerId 的算法与 winebus.sys/main.c 一致：SHA1(父设备字符串) 的前 16 字节；
 * macOS IOHID 后端的父设备字符串固定为 "/bus/iohid"。
 *
 * 注意：重活全部交给一个 shell 脚本，Neutralino 只拿一行结果。
 * 直接 `os.execCommand("reg query ... /s")` 会返回大段文本，Neutralino 解析原生
 * 调用返回包时会失败（NE_SR_UNBPARS），promise 永远不 resolve，启动流程卡死。
 */

const SCRIPT = String.raw`#!/bin/sh
set -u
export WINEPREFIX="$WINEPREFIX_DIR"
export WINEDEBUG=-all
BIN="$WINE_BIN"
RK='HKLM\Software\Microsoft\Windows\CurrentVersion\MMDevices\Audio\Render'
CID='{e06fec9a-6f35-a171-1aea-042ea77b613a}'
P1='{8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C},2'
P2='{1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E},3'
P3='{1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E},6'
LIST=/tmp/yaagl-haptics.list

"$BIN" reg query "$RK" /s 2>/dev/null | tr -d '\r' | awk '
  /^HKEY_/ { if (k ~ /Properties$/ && hit) print st "|" k; k=$0; hit=0; next }
  /DeviceState/ { st=$NF }
  tolower($0) ~ /dualsense|wireless controller/ { hit=1 }
  END { if (k ~ /Properties$/ && hit) print st "|" k }
' > "$LIST"

patched=0
removed=0
while IFS='|' read -r st pkey; do
  [ -z "$pkey" ] && continue
  dkey=$(printf '%s' "$pkey" | sed 's/\\Properties$//')
  if [ "$st" != "0x1" ]; then
    "$BIN" reg delete "$dkey" /f >/dev/null 2>&1 && removed=$((removed+1))
    continue
  fi
  "$BIN" reg add "$pkey" /v "$P1" /t REG_SZ /d "$CID" /f >/dev/null 2>&1
  "$BIN" reg add "$pkey" /v "$P2" /t REG_DWORD /d 0x33 /f >/dev/null 2>&1
  "$BIN" reg add "$pkey" /v "$P3" /t REG_DWORD /d 0xf /f >/dev/null 2>&1
  patched=$((patched+1))
done < "$LIST"
rm -f "$LIST"
echo "patched=$patched removed=$removed"
`;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([
    p,
    new Promise<undefined>(r => setTimeout(() => r(undefined), ms)),
  ]);
}

export async function applyDualSenseHaptics(wine: Wine) {
  const bin = await getCorrectWineBinary();
  const scriptPath = resolve("./yaagl-haptics.sh");
  await writeFile(scriptPath, SCRIPT);
  const { stdOut } = await exec(["sh", scriptPath], {
    WINE_BIN: bin,
    WINEPREFIX_DIR: wine.prefix,
  });
  await log(`DualSense haptics: ${stdOut.trim()}`);
}

/** 启动前补一次，启动后再补几次；任何异常/超时都不阻塞游戏启动 */
export async function ensureDualSenseHaptics(wine: Wine) {
  try {
    await withTimeout(applyDualSenseHaptics(wine), 20000);
  } catch (e) {
    await log(`DualSense haptics: skipped (${e})`);
  }

  for (const delay of [8000, 20000, 40000]) {
    setTimeout(() => {
      withTimeout(applyDualSenseHaptics(wine), 20000).catch(() => undefined);
    }, delay);
  }
}
