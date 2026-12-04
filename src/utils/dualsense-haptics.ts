import { log } from "@utils";
import { Wine } from "../wine";

/**
 * DualSense 音频触觉修复 + 设备注册表维护（macOS + Wine）
 *
 * 背景：DualSense 的震动不是 HID 报文，而是手柄额外枚举成的 4 声道音频设备的
 * 第 3/4 声道。Wwise（原神用的音频引擎）靠 PKEY_Device_ContainerId 把音频端点
 * 和 HID 手柄认成同一个物理设备，而 Wine 的 winecoreaudio 驱动从不写这个属性，
 * 于是游戏静默关闭震动。
 *
 * Wine 的 MMDevice 属性存在注册表里、读取时现查（mmdevapi/devenum.c 的
 * MMDevPropStore_GetPropValue -> RegGetValueW），所以直接往端点属性键里补值即可。
 *
 * ContainerId 的算法与 winebus.sys/main.c 一致：SHA1(父设备字符串) 的前 16 字节；
 * macOS IOHID 后端的父设备字符串固定为 "/bus/iohid"。
 *
 * 另外：Wine 按 CoreAudio 设备名缓存 GUID，而 DualSense 的名字里带 USB location
 * （换口/重新枚举就会变），于是每换一次口就多一个「死端点」。这里顺手把
 * 不在线的同类端点清掉，避免注册表越堆越脏。
 */

const RENDER_KEY =
  "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\MMDevices\\Audio\\Render";

const PKEY_DEVICE_DESC = "{A45C254E-DF1C-4EFD-8020-67D146A850E0},2";
const PKEY_CONTAINER_ID = "{8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C},2";
const PKEY_PHYSICAL_SPEAKERS = "{1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E},3";
const PKEY_FULLRANGE_SPEAKERS = "{1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E},6";

const CONTAINER_ID = "{e06fec9a-6f35-a171-1aea-042ea77b613a}";
const QUAD_SPEAKERS = "0x33";
const FULLRANGE_MASK = "0xf";

const NAME_MATCHERS = ["dualsense", "wireless controller"];

type Endpoint = {
  propertiesKey: string;
  deviceKey: string;
  name: string;
  online: boolean;
  props: Record<string, string>;
};

function parseEndpoints(stdout: string): Endpoint[] {
  const result: Endpoint[] = [];
  const lines = stdout.split(/\r?\n/);
  let current = "";
  let props: Record<string, string> = {};
  let states: Record<string, string> = {};

  const flush = () => {
    if (!current.endsWith("\\Properties") || !Object.keys(props).length) return;
    const deviceKey = current.slice(0, -"\\Properties".length);
    const name = props[PKEY_DEVICE_DESC] || "";
    if (!NAME_MATCHERS.some(m => name.toLowerCase().includes(m))) return;
    result.push({
      propertiesKey: current,
      deviceKey,
      name,
      online: states[deviceKey] === undefined || states[deviceKey] === "0x1",
      props,
    });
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

async function reg(wine: Wine, ...args: string[]) {
  return await wine.exec("C:\\windows\\system32\\reg.exe", args);
}

/** 清掉不在线的同类端点（换 USB 口后留下的死键），返回清理数量 */
async function pruneStaleEndpoints(wine: Wine, endpoints: Endpoint[]) {
  let removed = 0;
  for (const ep of endpoints) {
    if (ep.online) continue;
    await reg(wine, "delete", ep.deviceKey, "/f");
    removed++;
    await log(`DualSense haptics: removed stale endpoint ${ep.deviceKey}`);
  }
  return removed;
}

async function patchEndpoint(wine: Wine, ep: Endpoint) {
  const already =
    ep.props[PKEY_CONTAINER_ID]?.toLowerCase() === CONTAINER_ID.toLowerCase() &&
    ep.props[PKEY_PHYSICAL_SPEAKERS]?.toLowerCase() ===
      QUAD_SPEAKERS.toLowerCase();
  if (already) return false;

  for (const [value, type, data] of [
    [PKEY_CONTAINER_ID, "REG_SZ", CONTAINER_ID],
    [PKEY_PHYSICAL_SPEAKERS, "REG_DWORD", QUAD_SPEAKERS],
    [PKEY_FULLRANGE_SPEAKERS, "REG_DWORD", FULLRANGE_MASK],
  ]) {
    await reg(wine, "add", ep.propertiesKey, "/v", value, "/t", type, "/d", data, "/f");
  }
  await log(`DualSense haptics: patched ${ep.name}`);
  return true;
}

export async function applyDualSenseHaptics(wine: Wine): Promise<boolean> {
  try {
    const { stdOut } = await reg(wine, "query", RENDER_KEY, "/s");
    const endpoints = parseEndpoints(stdOut);
    if (!endpoints.length) {
      await log("DualSense haptics: no DualSense audio endpoint found");
      return false;
    }

    await pruneStaleEndpoints(wine, endpoints);

    let patched = 0;
    for (const ep of endpoints) {
      if (!ep.online) continue;
      if (await patchEndpoint(wine, ep)) patched++;
    }
    return patched > 0 || endpoints.some(e => e.online);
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
