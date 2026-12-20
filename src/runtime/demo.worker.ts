import type { Work, Reply } from "./demo";
import { registry } from "./registry";
import { errorText } from "./core";
import { query, warmSql } from "./sql";
const send = (msg: Reply) => self.postMessage(msg);
self.onmessage = async ({
  data: { code, prev, command },
}: MessageEvent<Work>) => {
  try {
    const state = prev ?? registry.initial(code);
    if (!command) await warmSql();
    if (!command) {
      send({ value: state });
      return;
    }
    const value = await registry.dispatch(state, state.version, command, {
      query,
      signal: new AbortController().signal,
      emit: (chunk) => send({ chunk }),
    });
    send({ value });
  } catch (e) {
    send({ error: errorText(e) });
  }
};
