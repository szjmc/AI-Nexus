import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Real } from "./real";

const address = "http://127.0.0.1:8110";
const token = 'ababa-0123456789-"quoted"\\access-key';
const snapshot = { code: "PRJ-01", version: 1, history: [], data: { n: 1 } };
const envelope = (value: unknown) => ({ runtime: 1, value });
const done = envelope(snapshot);
const signal = new AbortController().signal;

function events(...frames: unknown[]) {
  const source = frames
    .map((frame) => "data: " + JSON.stringify(frame) + "\r\n\r\n")
    .join("");
  const bytes = new TextEncoder().encode(source);
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        // Transport boundaries also split UTF-8, JSON escapes and SSE separators.
        for (let pos = 0; pos < bytes.length; pos += 7) {
          controller.enqueue(bytes.slice(pos, pos + 7));
        }
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

function client(t: TestContext, ...responses: Response[]) {
  t.mock.method(globalThis, "fetch", async () => {
    const next = responses.shift();
    assert.ok(next, "unexpected request");
    return next;
  });
  return new Real(address, token);
}

function blocked(error: unknown) {
  assert.ok(error instanceof Error);
  assert.ok(!error.message.includes(token));
  assert.match(error.message, /已拦截响应/);
  return true;
}

test("health and snapshots reject credentials in escaped JSON, keys, history and rows before use or export", async (t) => {
  const health = { name: "Agent", capabilities: ["SSE"] };
  const escaped = JSON.stringify(envelope({ ...health, name: token })).replace(
    "ababa-",
    "\\u0061baba-",
  );
  const api = client(
    t,
    new Response(escaped, { headers: { "Content-Type": "application/json" } }),
    Response.json(envelope({ ...health, capabilities: [token] })),
    Response.json(
      envelope({
        ...snapshot,
        data: { docs: [{ nested: { body: "Bearer " + token } }] },
      }),
    ),
    Response.json(envelope({ ...snapshot, data: { [token]: true } })),
    Response.json(
      envelope({
        ...snapshot,
        history: [{ id: "1", at: 1, type: "answer", ms: 1, notes: [token] }],
      }),
    ),
    Response.json(envelope({ ...snapshot, rows: [{ text: token }] })),
    Response.json(envelope(snapshot)),
  );
  await assert.rejects(api.health(signal), blocked);
  await assert.rejects(api.health(signal), blocked);
  for (let i = 0; i < 4; i++)
    await assert.rejects(api.read("PRJ-01", signal), blocked);
  assert.deepEqual(await api.read("PRJ-01", signal), snapshot);
});

test("SSE rejects an echoed token in any frame before forwarding its contents", async (t) => {
  const api = client(
    t,
    events({ chunk: token }, done),
    events({ chunk: "safe", extra: { header: token } }, done),
    events({ error: "authorization: " + token }),
    events(envelope({ ...snapshot, data: { answer: token } })),
    events({ chunk: token.slice(0, 7) }, { error: token.slice(7) }),
  );
  const output: string[] = [];
  const options = { signal, onChunk: (piece: string) => output.push(piece) };
  for (let i = 0; i < 5; i++) {
    await assert.rejects(
      api.execute("PRJ-01", 0, { type: "answer" }, options),
      blocked,
    );
  }
  assert.deepEqual(output, []);
});

test("a credential split across arbitrarily many SSE chunks never reaches a subscriber, even partially", async (t) => {
  const api = client(
    t,
    events(
      { chunk: "正在处理 " + token.slice(0, 5) },
      { chunk: "" },
      ...Array.from(token.slice(5), (chunk) => ({ chunk })),
      done,
    ),
    events(
      { chunk: "继续 " + token.slice(0, -1) },
      { chunk: token.slice(-1) + " end" },
      done,
    ),
  );
  const output: string[] = [];
  const run = () =>
    api.execute(
      "PRJ-01",
      0,
      { type: "answer" },
      { signal, onChunk: (piece) => output.push(piece) },
    );
  await assert.rejects(run(), blocked);
  assert.deepEqual(output, ["正在处理 "]);
  await assert.rejects(run(), blocked);
  assert.deepEqual(output, ["正在处理 ", "继续 "]);
});

test("safe overlapping prefixes are forwarded losslessly on success and discarded on truncated responses", async (t) => {
  const pieces = ["你好ababa", "ba", "ba", "!", "末尾aba"];
  const api = client(
    t,
    events(...pieces.map((chunk) => ({ chunk })), done),
    events({ chunk: "ababa" }),
  );
  const output: string[] = [];
  const run = () =>
    api.execute(
      "PRJ-01",
      0,
      { type: "answer" },
      { signal, onChunk: (piece) => output.push(piece) },
    );
  assert.deepEqual(await run(), snapshot);
  assert.equal(output.join(""), pieces.join(""));
  output.length = 0;
  await assert.rejects(run(), /Runtime v1/);
  assert.deepEqual(output, []);
});
