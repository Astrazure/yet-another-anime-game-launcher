import { FormControl, FormLabel, Box, Button } from "@hope-ui/solid";
import { createSignal } from "solid-js";
import { Locale } from "@locale";
import { mkdirp, resolve, rmrf_dangerously } from "@utils";

type ClearState = "idle" | "done" | "failed";

/**
 * 清理 DXMT 的着色器缓存（dxmt-cache）。
 * 换显卡/系统大版本、或出现花屏材质错乱时值得清一次；清完首次进游戏会重新编译。
 */
export function createShaderCacheConfig({ locale }: { locale: Locale }) {
  const [state, setState] = createSignal<ClearState>("idle");

  async function clear() {
    try {
      await rmrf_dangerously(resolve("./dxmt-cache"));
      await mkdirp(resolve("./dxmt-cache"));
      setState("done");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }

  return [
    function UI() {
      const label = () => {
        switch (state()) {
          case "done":
            return locale.get("CACHE_CLEARED");
          case "failed":
            return locale.get("CACHE_CLEAR_FAILED");
          default:
            return locale.get("CLEAR_CACHE");
        }
      };
      return (
        <FormControl id="shaderCache">
          <FormLabel>{locale.get("SETTING_SHADER_CACHE")}</FormLabel>
          <Box>
            <Button
              size="sm"
              colorScheme={state() === "failed" ? "danger" : "neutral"}
              disabled={state() === "done"}
              onClick={() => clear()}
            >
              {label()}
            </Button>
          </Box>
        </FormControl>
      );
    },
  ] as const;
}
