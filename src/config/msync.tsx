import { FormControl, FormLabel, Box, Checkbox } from "@hope-ui/solid";
import { createEffect, createSignal } from "solid-js";
import { Locale } from "@locale";
import { assertValueDefined, getKey, setKey } from "@utils";
import { Config, NOOP } from "./config-def";

declare module "./config-def" {
  interface Config {
    msync: boolean;
  }
}

export async function createMsyncConfig({
  locale,
  config,
}: {
  config: Partial<Config>;
  locale: Locale;
}) {
  try {
    config.msync = (await getKey("config_msync")) != "false";
  } catch {
    config.msync = true; // default: msync（Mach 端口同步，比 esync 少一层开销）
  }

  const [value, setValue] = createSignal(config.msync);

  async function onSave(apply: boolean) {
    assertValueDefined(config.msync);
    if (!apply) {
      setValue(config.msync);
      return NOOP;
    }
    if (config.msync == value()) return NOOP;
    config.msync = value();
    await setKey("config_msync", config.msync ? "true" : "false");
    return NOOP;
  }

  createEffect(() => {
    value();
    onSave(true);
  });

  return [
    function UI() {
      return (
        <FormControl id="msync">
          <FormLabel>{locale.get("SETTING_MSYNC")}</FormLabel>
          <Box>
            <Checkbox
              checked={value()}
              size="md"
              onChange={() => setValue(x => !x)}
            >
              {locale.get("SETTING_ENABLED")}
            </Checkbox>
          </Box>
        </FormControl>
      );
    },
  ] as const;
}
