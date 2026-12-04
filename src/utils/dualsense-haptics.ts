import { log } from "@utils";
import { Wine } from "../wine";

/**
 * DualSense 音频触觉修复（macOS + Wine）
 *
 * DualSense 的震动不是 HID 报文，而是手柄额外枚举成的 4 声道音频设备的第 3/4 声道。
 * Wwise（原神用的音频引擎）靠 PKEY_Device_ContainerId 把音频端点和 HID 手柄认成
 * 同一个物理设备，而 Wine 的 winecoreaudio 驱动从不写这个属性，于是游戏静默关闭震动。
 *
 * Wine 的 MMDevice 属性存在注册表里、读取时现查（mmdevapi/devenum.c 的
 * MMDevPropStore_GetPropValue -> RegGetValueW），所以这里直接往端点属性键里补值即可。
 *
 * ContainerId 的算法与 winebus.sys/main.c 一致：SHA1(父设备字符串) 的前 16 字节；
 * macOS IOHID 后端的父设备字符串固定为 "/bus/iohid"。
 */

const RENDER_KEY =
  "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\MMDevices\\Audio\\Render";

const PKEY_CONTAINER_ID = "{8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C},2";
const PKEY_PHYSICAL_SPEAKERS = "{1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E},3";
const PKEY_FULLRANGE_SPEAKERS = "{1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E},6";

const CONTAINER_ID = "{e06fec9a-6f35-a171-1aea-042ea77b613a}";
const QUAD_SPEAKERS = "0x33";
const FULLRANGE_MASK = "0xf";

const NAME_MATCHERS = ["dualsense", "wireless controller"];

type Endpoint = { key: string; name: string; props: Record<string, string> };

function parseEndpoints(stdout: string): Endpoint[] {
  const result: Endpoint[] = [];
  const lines = stdout.split(/\r?\n/);
  let current = "";
  let props: Record<string, string> = {};
  let states: Record<string, string> = {};

  const flush = () => {
    if (current.endsWith("\\Properties") && Object.keys(props).length) {
      const parent = current.slice(0, -"\\Properties".length);
      const name = props["{A45C254E-DF1C-4EFD-8020-67D146A850E0},2"] || "";
      const online = states[parent] === undefined || states[parent] === "0x1";
      if (online && NAME_MATCHERS.some(m => name.toLowerCase().includes(m)))
        result.push({ key: current, name, props });
    }
  };

  for (const line of lines) {
    if (line.startsWith("HKEY_")) {
      flush();
      current = line.trim();
      props = {};
      continue;
    }
    const parts = line.trim().split(/\s{2,}/);
    if (parts.length >= 3 && parts[1].startsWith("REG_")) {
      if (parts[0] === "DeviceState") states[current] = parts[parts.length - 1];
      else if (current.endsWith("\\Properties"))
        props[parts[0]] = parts[parts.length - 1];
    }
  }
  flush();
  return result;
}

export async function applyDualSenseHaptics(wine: Wine): Promise<boolean> {
  try {
    const { stdOut } = await wine.exec("C:\\windows\\system32\\reg.exe", [
      "query",
      RENDER_KEY,
      "/s",
    ]);
    const endpoints = parseEndpoints(stdOut);
    if (!endpoints.length) {
      await log("DualSense haptics: no DualSense audio endpoint found");
      return false;
    }
    for (const ep of endpoints) {
      if (
        ep.props[PKEY_CONTAINER_ID]?.toLowerCase() ===
          CONTAINER_ID.toLowerCase() &&
        ep.props[PKEY_PHYSICAL_SPEAKERS]?.toLowerCase() ===
          QUAD_SPEAKERS.toLowerCase()
      )
        continue;
      for (const [value, type, data] of [
        [PKEY_CONTAINER_ID, "REG_SZ", CONTAINER_ID],
        [PKEY_PHYSICAL_SPEAKERS, "REG_DWORD", QUAD_SPEAKERS],
        [PKEY_FULLRANGE_SPEAKERS, "REG_DWORD", FULLRANGE_MASK],
      ]) {
        await wine.exec("C:\\windows\\system32\\reg.exe", [
          "add",
          ep.key,
          "/v",
          value,
          "/t",
          type,
          "/d",
          data,
          "/f",
        ]);
      }
      await log(`DualSense haptics: patched ${ep.name}`);
    }
    return true;
  } catch (e) {
    await log(`DualSense haptics: failed (${e})`);
    return false;
  }
}

/** 启动前补一次，启动后再补几次（换 USB 口会让 Wine 新建端点） */
export async function ensureDualSenseHaptics(wine: Wine) {
  await applyDualSenseHaptics(wine);
  for (const delay of [8000, 20000, 40000]) {
    setTimeout(() => {
      applyDualSenseHaptics(wine).catch(() => undefined);
    }, delay);
  }
}
