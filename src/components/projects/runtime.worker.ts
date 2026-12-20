import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import {
  newQuickJSWASMModuleFromVariant,
  shouldInterruptAfterDeadline,
} from "quickjs-emscripten-core";

self.onmessage = async ({ data }: { data: string }) => {
  try {
    const vm = await newQuickJSWASMModuleFromVariant(variant);
    const value = vm.evalCode(data, {
      memoryLimitBytes: 12 * 1024 * 1024,
      maxStackSizeBytes: 512 * 1024,
      shouldInterrupt: shouldInterruptAfterDeadline(Date.now() + 1500),
    });
    self.postMessage({
      text: (JSON.stringify(value, null, 2) ?? String(value)).slice(0, 50000),
    });
  } catch (e) {
    const error = e as Error;
    self.postMessage({
      error: [error.message ?? String(e), error.stack]
        .filter(Boolean)
        .join("\n"),
    });
  }
};
