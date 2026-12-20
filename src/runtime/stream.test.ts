import { test } from "node:test";
import assert from "node:assert/strict";
import { integrations } from "../../agent/integrations";
import { Registry, type Services, type Snapshot } from "./core";
import { rag, type RagState } from "./rag";

const token = "model-private-897";
const api = integrations({
  RUNTIME_LLM_URL: "https://example.invalid/v1/chat/completions",
  RUNTIME_LLM_TOKEN: token,
  RUNTIME_LLM_MODEL: "demo",
});
const delta = (content: string) =>
  "data: " +
  JSON.stringify({ choices: [{ index: 0, delta: { content } }] }) +
  "\n\n";
const done = "data: [DONE]\n\n";
const sse = (body: BodyInit) =>
  new Response(body, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8" },
  });
const bytes = (s: string) => new TextEncoder().encode(s);

function setup(signal = AbortSignal.timeout(5000)) {
  const registry = new Registry().register("PRJ-01", rag);
  const services = api(signal, "test:PRJ-01:0");
  const initial = registry.initial("PRJ-01") as Snapshot<RagState>;
  const chunks: string[] = [];
  const first = Promise.withResolvers<string>();
  const emit = (text: string) => {
    chunks.push(text);
    first.resolve(text);
  };
  const ask = async (generate: Services["generate"] = services.generate) => {
    const next = (await registry.dispatch(
      initial,
      0,
      { type: "ask", input: { question: "差旅报销期限", model: true } },
      {
        signal,
        generate,
        emit,
        query: async () => [],
      },
    )) as Snapshot<RagState>;
    return next.data.chats[0].turns[0].answer;
  };
  return { ask, services, chunks, first: first.promise, initial };
}

test("RAG delivers the first SSE delta before completion and preserves split UTF-8, CRLF and whitespace exactly once", async (t) => {
  const { ask, first, chunks, initial } = setup();
  let sink!: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      sink = c;
    },
    cancel() {
      closed = true;
    },
  });
  let sent: RequestInit | undefined;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      sent = init;
      return sse(body);
    },
  );
  const reply = ask();
  const firstPart =
    ': ping\r\n\r\ndata: {"choices":[{"index":0,"delta":{"role":"assistant"}}]}\r\n\r\n' +
    'data: {"choices":\r\ndata: [{"delta":{"content":"期限"}}]}\r\n\r\n';
  for (const byte of bytes(firstPart)) sink.enqueue(Uint8Array.of(byte));
  assert.equal(
    await Promise.race([first, reply.then(() => "committed early")]),
    "期限",
  );
  assert.equal(initial.data.chats.length, 0);
  assert.equal(JSON.parse(String(sent?.body)).stream, true);
  assert.equal(sent?.redirect, "error");
  assert.equal(
    new Headers(sent?.headers).get("authorization"),
    "Bearer " + token,
  );
  sink.enqueue(
    bytes(
      delta("为30天") +
        delta(" [1]\n") +
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{}}\n\n' +
        done,
    ),
  );
  assert.equal(await reply, "期限为30天 [1]\n");
  assert.deepEqual(chunks, ["期限", "为30天", " [1]\n"]);
  assert.ok(closed);
});

test("JSON fallback is delivered once, non-stream callers and gateway usage remain unchanged", async (t) => {
  const calls: unknown[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)).stream);
      return Response.json({
        choices: [{ message: { content: " 期限为30天 [1] " } }],
        usage: { prompt_tokens: 30, completion_tokens: 10 },
      });
    },
  );
  const { ask, chunks, services } = setup();
  const answer = await ask();
  assert.deepEqual(chunks, [answer]);
  assert.equal(answer, "期限为30天 [1]");
  assert.equal(await services.generate!("示例"), answer);
  assert.deepEqual(await services.infer!("primary", "示例", 10), {
    text: answer,
    input: 30,
    output: 10,
  });
  assert.deepEqual(calls, [true, false, false]);
});

test("credential checks cover split deltas and JSON escapes without leaking prefixes", async (t) => {
  let response: Response;
  t.mock.method(globalThis, "fetch", async () => response);
  for (const [body, expected] of [
    [
      sse(delta("答案 model-") + delta("private-") + delta("897") + done),
      "答案 ",
    ],
    [sse(delta("model-private-897").replace("897", "\\u003897") + done), ""],
    [
      new Response(
        '{"choices":[{"message":{"content":"model-private-\\u003897"}}]}',
        { headers: { "Content-Type": "application/json" } },
      ),
      "",
    ],
  ] as const) {
    response = body;
    const { ask, chunks } = setup();
    await assert.rejects(ask(), /上游服务|推理返回/);
    assert.equal(chunks.join(""), expected);
  }
  response = sse(delta("合法内容 model-") + done);
  const { ask, chunks } = setup();
  assert.equal(await ask(), "合法内容 model-");
  assert.equal(chunks.join(""), "合法内容 model-");
});

test("truncation, provider errors, invalid UTF-8 and both response limits abort before commit", async (t) => {
  let response: Response;
  t.mock.method(globalThis, "fetch", async () => response);
  for (const bad of [
    sse(delta("未完成")),
    sse(
      delta("未完成") +
        'data: {"error":{"message":"private details"}}\n\n' +
        done,
    ),
    sse(
      delta("未完成") +
        'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n' +
        done,
    ),
    sse(delta("未完成") + "event: error\ndata: private details\n\n" + done),
    sse("data: not-json\n\n" + done),
    sse(new Uint8Array([0xff])),
    sse(done),
    sse(":" + "x".repeat(256 * 1024) + "\n\n" + delta("超限") + done),
    sse(delta("x".repeat(16001)) + done),
    new Response("private details", { status: 401 }),
  ]) {
    response = bad;
    const { ask, initial, chunks } = setup();
    await assert.rejects(ask(), /^Error: 上游服务请求失败/);
    assert.equal(initial.data.chats.length, 0);
    assert.ok(["", "未完成"].includes(chunks.join("")));
  }
});

test("aborting a stalled read cancels the upstream and does not replay output", async (t) => {
  const cancel = new AbortController();
  const { ask, first, chunks, initial } = setup(cancel.signal);
  let stopped = false;
  t.mock.method(globalThis, "fetch", async () =>
    sse(
      new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytes(delta("半句")));
        },
        cancel() {
          stopped = true;
        },
      }),
    ),
  );
  const reply = ask();
  assert.equal(await Promise.race([first, reply]), "半句");
  cancel.abort();
  await assert.rejects(reply, { name: "AbortError" });
  assert.ok(stopped);
  assert.deepEqual(chunks, ["半句"]);
  assert.equal(initial.data.chats.length, 0);
});

test("the 45-second deadline covers stalled streams and delivery errors propagate unchanged", async (t) => {
  const { ask, first, services } = setup();
  const deadline = new AbortController();
  t.mock.method(AbortSignal, "timeout", (ms: number) => {
    assert.equal(ms, 45000);
    return deadline.signal;
  });
  let cancellations = 0;
  t.mock.method(globalThis, "fetch", async () =>
    sse(
      new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytes(delta("开头")));
        },
        cancel() {
          cancellations++;
        },
      }),
    ),
  );
  const denied = new Error("访问令牌已过期");
  await assert.rejects(
    services.generate!("示例", () => {
      throw denied;
    }),
    (e) => e === denied,
  );
  const reply = ask();
  assert.equal(await Promise.race([first, reply]), "开头");
  deadline.abort();
  await assert.rejects(reply, /上游服务请求失败/);
  assert.equal(cancellations, 2);
});

test("RAG forwards only the missing suffix and rejects conflicting model results", async () => {
  const { ask, chunks } = setup();
  assert.equal(
    await ask(async (_prompt, send) => {
      send?.("期限");
      return "期限为30天";
    }),
    "期限为30天",
  );
  assert.equal(chunks.join(""), "期限为30天");
  await assert.rejects(
    ask(async (_prompt, send) => {
      send?.("错误");
      return "答案";
    }),
    /不一致/,
  );
});
