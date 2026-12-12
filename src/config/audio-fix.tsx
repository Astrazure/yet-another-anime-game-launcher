import { FormControl, FormLabel, Box, Button, Text } from "@hope-ui/solid";
import { createSignal } from "solid-js";
import { Locale } from "@locale";
import { restartAudioService } from "../utils/audio-recovery";

type State = "idle" | "running" | "done" | "failed";

/**
 * 手动触发一次 CoreAudio 服务重启。
 * 放在设置里而不是只在「游戏运行中」状态显示，是为了随时能点、也能排查。
 */
export function createAudioFixConfig({ locale }: { locale: Locale }) {
  const [state, setState] = createSignal<State>("idle");

  async function run() {
    setState("running");
    try {
      await restartAudioService();
      setState("done");
    } catch {
      setState("failed");
    }
  }

  return [
    function UI() {
      const label = () => {
        switch (state()) {
          case "running":
            return locale.get("AUDIO_FIX_RUNNING");
          case "done":
            return locale.get("AUDIO_FIX_DONE");
          case "failed":
            return locale.get("AUDIO_FIX_FAILED");
          default:
            return locale.get("FIX_AUDIO");
        }
      };
      return (
        <FormControl id="audioFix">
          <FormLabel>{locale.get("SETTING_AUDIO_FIX")}</FormLabel>
          <Box>
            <Button
              size="sm"
              colorScheme={state() === "failed" ? "danger" : "neutral"}
              disabled={state() === "running"}
              onClick={() => run()}
            >
              {label()}
            </Button>
            <Text fontSize="$xs" mt="$2" color="$neutral11">
              {locale.get("SETTING_AUDIO_FIX_DESC")}
            </Text>
          </Box>
        </FormControl>
      );
    },
  ] as const;
}
