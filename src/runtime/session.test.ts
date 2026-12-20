import assert from "node:assert/strict";
import { test } from "node:test";
import { listenForSessionChanges } from "../components/providers";

test(
  "identity invalidation reaches another tab without sending a user or a credential",
  { timeout: 3000 },
  async () => {
    const received = Promise.withResolvers<void>();
    const payload = Promise.withResolvers<unknown>();
    const observer = new BroadcastChannel("ai-nexus-auth-change");
    observer.onmessage = (event) => payload.resolve(event.data);
    let echoes = 0;
    const sender = listenForSessionChanges(() => {
      echoes++;
    });
    const peer = listenForSessionChanges(() => received.resolve());
    try {
      sender.notify();
      await received.promise;
      assert.equal(await payload.promise, "refresh");
      assert.equal(echoes, 0);
    } finally {
      sender.close();
      peer.close();
      observer.close();
    }
  },
);
