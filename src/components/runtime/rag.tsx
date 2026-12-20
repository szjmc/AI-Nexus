"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  BookOpen,
  FileText,
  MessagesSquare,
  Search,
  ShieldCheck,
  ChartNoAxesCombined,
  ArrowUpRight,
} from "lucide-react";
import { useRuntime } from "./context";
import {
  me,
  roleNames,
  visibleDocuments,
  visibleLibraries,
  visibleSamples,
  type RagState,
} from "@/runtime/rag";
import {
  defaultIndex,
  defaultSearch,
  type IndexOptions,
  type SearchOptions,
} from "@/runtime/search";
import "./rag.css";

const panels = [
  ["智能问答", MessagesSquare],
  ["文档管理", FileText],
  ["知识库管理", BookOpen],
  ["检索调试", Search],
  ["权限管理", ShieldCheck],
  ["RAG 评估", ChartNoAxesCombined],
] as const;
const pct = (x: number | null) =>
  x == null ? "无样本" : (x * 100).toFixed(1) + "%";
type Doc = RagState["documents"][number];
type Viewer = { doc: Doc; start: number; end: number };

function Input({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      {label}
      {children}
    </label>
  );
}

export function RagProduct() {
  const { data: s } = useRuntime<RagState>();
  return <Knowledge key={s.userId} />;
}
function Knowledge() {
  const {
    data: s,
    busy,
    run,
    stream,
    health,
    snapshot,
  } = useRuntime<RagState>();
  const user = me(s),
    libs = visibleLibraries(s),
    docs = visibleDocuments(s);
  const [page, go] = useState(0),
    [scope, select] = useState(0),
    [question, setQuestion] = useState("差旅报销期限是多少？"),
    [chatId, setChat] = useState<number | undefined>(s.lastChat),
    [context, carry] = useState(true),
    [model, setModel] = useState(false),
    [options, setOptions] = useState<SearchOptions>(defaultSearch),
    [viewer, show] = useState<Viewer>();
  const libraryId = libs.some((l) => l.id === scope) ? scope : 0;
  const items = docs.filter((d) => !libraryId || d.libraryId === libraryId);
  const chats = s.chats.filter((c) => c.owner === user.id);
  const chat = chats.find((c) => c.id === chatId);
  const canEdit = ["admin", "editor"].includes(user.role);
  const admin = user.role === "admin",
    review = admin || user.role === "reviewer";
  const result = s.result;
  function source(ref: string) {
    for (const d of docs) {
      const p = d.enabled && d.index.passages.find((p) => p.id === ref);
      if (p) return { doc: d, start: p.start, end: p.end };
    }
  }
  function inspect(ref: string) {
    const origin = source(ref);
    if (origin) show(origin);
  }
  function inspectButton(ref: string) {
    const where = source(ref);
    return where ? (
      <button key={ref} className="ragLink" onClick={() => inspect(ref)}>
        <FileText size={14} />
        {where.doc.name} · {ref}
        <ArrowUpRight size={14} />
      </button>
    ) : (
      <small key={ref}>来源版本已过期或无权访问</small>
    );
  }
  async function send(e: FormEvent) {
    e.preventDefault();
    const ok = await run(page === 3 ? "retrieve" : "ask", {
      question,
      options,
      libraryId: libraryId || undefined,
      chatId: page === 0 ? chat?.id : undefined,
      context,
      model: page === 0 && model,
    });
    if (ok && page === 0) {
      if (!chat) setChat(s.seq + 1);
      setQuestion("");
    }
  }
  const controls = (
    <div className="ragOptions">
      <Input label="检索方式">
        <select
          value={options.mode}
          onChange={(e) =>
            setOptions({
              ...options,
              mode: e.target.value as SearchOptions["mode"],
            })
          }
        >
          <option value="hybrid">混合 · RRF</option>
          <option value="dense">稠密向量</option>
          <option value="bm25">BM25</option>
        </select>
      </Input>
      <Input label="Top-K">
        <input
          type="number"
          min="1"
          max="20"
          value={options.topK}
          onChange={(e) => setOptions({ ...options, topK: +e.target.value })}
        />
      </Input>
      <Input label="分数阈值">
        <input
          type="number"
          min="0"
          max="1"
          step=".01"
          value={options.threshold}
          onChange={(e) =>
            setOptions({ ...options, threshold: +e.target.value })
          }
        />
      </Input>
      <label>
        <input
          type="checkbox"
          checked={options.rerank}
          onChange={(e) => setOptions({ ...options, rerank: e.target.checked })}
        />{" "}
        相关词重排
      </label>
    </div>
  );
  return (
    <div className="rtWorkspace ragApp">
      <aside className="box">
        <div className="ragInset">
          <strong>知识工作台</strong>
          <small>
            租户 {user.tenant} · {user.department}
          </small>
        </div>
        {panels.map(([name, Icon], n) => (
          <button
            key={name}
            className="choice"
            aria-current={n === page}
            onClick={() => go(n)}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
        <div className="ragInset">
          <Input label="体验身份">
            <select
              value={s.userId}
              disabled={busy}
              onChange={(e) => run("identity", { id: +e.target.value })}
            >
              {s.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.tenant !== 1 ? "外租户 · " : ""}
                  {u.name} · {roleNames[u.role]}
                </option>
              ))}
            </select>
          </Input>
          <small>
            角色切换用于练习检索权限，实验导出含整个项目数据。请勿导入敏感资料。
          </small>
        </div>
      </aside>
      <section className="stack">
        <div className="rtHeader">
          <h2>{panels[page][0]}</h2>
          {[0, 1, 3].includes(page) && (
            <select
              aria-label="检索知识库"
              value={libraryId}
              onChange={(e) => select(+e.target.value)}
            >
              <option value={0}>全部可见知识库</option>
              {libs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {(page === 0 || page === 3) && (
          <>
            {page === 0 && (
              <div className="row">
                <select
                  aria-label="历史会话"
                  className="grow"
                  disabled={busy}
                  value={chat?.id ?? 0}
                  onChange={(e) => setChat(+e.target.value)}
                >
                  <option value={0}>新会话</option>
                  {chats.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.id} {c.turns[0]?.question.slice(0, 28)}
                    </option>
                  ))}
                </select>
                <button
                  className="action"
                  disabled={busy}
                  onClick={() => {
                    setChat(0);
                    setQuestion("");
                  }}
                >
                  ＋ 新会话
                </button>
              </div>
            )}
            {page === 0 &&
              chat?.turns.map((turn) => {
                const permitted = turn.refs.every((ref) => source(ref));
                return (
                  <div key={turn.id} className="stack ragTurn">
                    <p className="ragQuestion">{turn.question}</p>
                    <div className="box pad stack">
                      <small>
                        {turn.model
                          ? "自托管模型输出 · 需复核"
                          : turn.refs.length
                            ? "证据摘录"
                            : "证据不足"}
                      </small>
                      <p className="ragText">
                        {permitted
                          ? turn.answer
                          : "来源已更新、暂停或授权已变更。请重新提问。"}
                      </p>
                      {turn.refs.map(inspectButton)}
                      <div className="row">
                        {[1, -1].map((rating) => (
                          <button
                            className="action"
                            disabled={busy}
                            key={rating}
                            aria-pressed={turn.rating === rating}
                            onClick={() =>
                              run("feedback", { id: turn.id, rating })
                            }
                          >
                            {rating === 1 ? "有帮助" : "待改进"}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            {page === 0 && busy && stream && (
              <p className="box pad ragText">{stream}</p>
            )}
            {page === 0 && !chat && (
              <div className="ragWelcome">
                <strong>用原文核对答案</strong>
                <p>
                  {items.length
                    ? "可从下面的问题开始，也可以检索知识库中已有的资料。"
                    : "当前范围内没有文档，请上传资料或切换权限。"}
                </p>
                <div className="row">
                  {[
                    "差旅报销期限",
                    "门禁卡在哪里领取",
                    "薪酬复核",
                    "未知星球编号",
                  ].map((q) => (
                    <button
                      className="action"
                      key={q}
                      onClick={() => setQuestion(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <button className="ragLink" onClick={() => go(1)}>
                  {canEdit ? "上传文档 →" : "查看可见文档 →"}
                </button>
              </div>
            )}
            <form className="box pad stack" onSubmit={send}>
              <textarea
                aria-label="问题"
                rows={3}
                maxLength={300}
                placeholder="输入问题，按 Ctrl + Enter 发送"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.ctrlKey &&
                    e.key === "Enter" &&
                    !busy &&
                    question.trim()
                  ) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <div className="row justify-between">
                {page === 0 && (
                  <label>
                    <input
                      type="checkbox"
                      checked={context}
                      onChange={(e) => carry(e.target.checked)}
                    />{" "}
                    追问时引用上个问题
                  </label>
                )}
                {page === 0 && health.capabilities.includes("llm") && (
                  <label>
                    <input
                      type="checkbox"
                      checked={model}
                      onChange={(e) => setModel(e.target.checked)}
                    />{" "}
                    将证据发送至自托管模型
                  </label>
                )}
                <button
                  className="action primary"
                  disabled={busy || !question.trim()}
                >
                  {page === 0 ? "发送问题" : "执行检索"}
                </button>
              </div>
              <details open={page === 3}>
                <summary>检索参数 · Top {options.topK}</summary>
                {controls}
              </details>
              <small>
                默认按证据句摘录并分段返回。向量来自 128
                维本地特征，重排使用关键词覆盖和短语匹配。
                {health.capabilities.includes("Milvus") &&
                  "稠密检索将把当前可见切片的向量发往自托管 Milvus。"}
              </small>
            </form>
            {page === 3 && result && (
              <div className="stack">
                <h3>上次检索 · {result.query}</h3>
                {!result.hits.length && <p>没有满足阈值的结果。</p>}
                {result.hits.map((h, i) => (
                  <div key={h.id} className="box pad stack">
                    <strong>
                      #{i + 1} · {h.score.toFixed(3)}
                    </strong>
                    {inspectButton(h.id)}
                    <p>{h.text}</p>
                    <small>
                      余弦 {h.cosine.toFixed(3)} ／ BM25 {h.bm25.toFixed(3)} ／
                      RRF {h.rrf.toFixed(5)} ／ 词覆盖 {pct(h.coverage)}
                      <br />
                      稠密名次 {h.denseRank || "未入选"} ／ BM25 名次{" "}
                      {h.sparseRank || "未入选"}
                    </small>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {page === 1 && (
          <Documents
            key={libraryId}
            scope={libraryId}
            docs={items}
            canEdit={canEdit}
            inspect={inspect}
          />
        )}
        {page === 2 && (
          <Libraries
            admin={admin}
            go={(id) => {
              select(id);
              go(1);
            }}
          />
        )}
        {page === 4 && <Permissions admin={admin} />}
        {page === 5 &&
          (review ? (
            <Evaluation options={options}>{controls}</Evaluation>
          ) : (
            <p>切换到管理员或评估员以管理标注和运行评估。</p>
          ))}
      </section>
      <aside className="stack">
        <div className="box pad stack">
          <h3>检索过程</h3>
          <div className="row">
            <span className="tag">{libs.length} 个可见库</span>
            <span className="tag">
              {docs.filter((d) => d.enabled).length} 份可检索文档
            </span>
          </div>
          {result ? (
            <>
              <strong>上次 · {result.query}</strong>
              <small>
                {result.options.mode} ／ Top {result.options.topK} ／{" "}
                {result.ms.toFixed(2)} ms
              </small>
              <div className="ragSteps">
                {[
                  ["授权后切片", result.total],
                  ["稠密候选", result.dense],
                  ["BM25 候选", result.sparse],
                  ["过滤并取 Top-K", result.hits.length],
                ].map(([t, v]) => (
                  <div key={t} className="rtHeader">
                    <span>{t}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              {result.hits.map((h) => (
                <div key={h.id}>
                  {inspectButton(h.id)}
                  <div className="bar">
                    <i style={{ width: 100 * h.score + "%" }} />
                  </div>
                  <small>
                    得分 {h.score.toFixed(3)} · RRF {h.rrf.toFixed(4)}
                  </small>
                </div>
              ))}
            </>
          ) : (
            <p>发起问答或调试检索后，查看逐个候选的分数和来源。</p>
          )}
        </div>
        <div className="box pad">
          <h3>最近执行</h3>
          <ol className="rtEvents">
            {snapshot.history.slice(0, 3).map((h) => (
              <li key={h.id}>
                <small>
                  {new Date(h.at).toLocaleTimeString()} · {h.ms} ms
                </small>
                {h.notes.map((t, i) => (
                  <p key={i}>{t}</p>
                ))}
              </li>
            ))}
          </ol>
          {!snapshot.history.length && <small>等待首次操作。</small>}
        </div>
      </aside>
      {viewer && <Original view={viewer} close={() => show(undefined)} />}
    </div>
  );
}

function Original({ view, close }: { view: Viewer; close: () => void }) {
  const { doc, start, end } = view,
    text = doc.index.text;
  const parent = doc.index.passages.find((p) => p.start === start)?.parent;
  const left = parent?.start ?? Math.max(0, start - 150),
    right = parent?.end ?? end + 150;
  return (
    <dialog
      className="rtDialog"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onClose={close}
    >
      <div className="rtHeader">
        <h3>{doc.name}</h3>
        <button className="action" onClick={close}>
          关闭
        </button>
      </div>
      <p className="my-4">
        {doc.index.key} · 清洗后正文 {start}–{end} ·{" "}
        {parent ? "父块上下文" : "相邻上下文"}
      </p>
      <p className="ragText">
        {text.slice(left, start)}
        <mark>{text.slice(start, end)}</mark>
        {text.slice(end, right)}
      </p>
    </dialog>
  );
}

function Documents({
  scope,
  docs,
  canEdit,
  inspect,
}: {
  scope: number;
  docs: Doc[];
  canEdit: boolean;
  inspect: (id: string) => void;
}) {
  const { data: s, run, busy, read } = useRuntime<RagState>();
  const libs = visibleLibraries(s);
  const [chosen, pick] = useState(0),
    [name, label] = useState(""),
    [text, write] = useState(""),
    [config, change] = useState<IndexOptions>(defaultIndex),
    [lib, setLib] = useState(scope || libs[0]?.id),
    [issue, warn] = useState("");
  const doc = docs.find((d) => d.id === chosen);
  const [filter, search] = useState("");
  return (
    <>
      {canEdit && libs.length > 0 ? (
        <div className="box pad stack">
          <div className="rtHeader">
            <h3>{doc ? "提交新版或重新解析" : "新增文档"}</h3>
            <select
              value={doc?.id ?? 0}
              aria-label="待更新文档"
              onChange={(e) => {
                const current = docs.find((d) => d.id === +e.target.value);
                pick(+e.target.value);
                label(current?.name ?? "");
                write("");
                change(current?.index.options ?? defaultIndex);
              }}
            >
              <option value={0}>新文档</option>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          {!doc && (
            <Input label="目标知识库">
              <select
                value={scope || lib}
                disabled={!!scope}
                onChange={(e) => setLib(+e.target.value)}
              >
                {libs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Input>
          )}
          <Input label="上传文件 · PDF、Word (.docx)、Markdown、TXT">
            <input
              type="file"
              aria-label="上传文件"
              accept=".pdf,.docx,.md,.markdown,.txt"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                write("");
                warn("");
                label("");
                try {
                  const content = await read(file);
                  write(content);
                  label(file.name);
                } catch (err) {
                  warn(String(err));
                }
              }}
            />
          </Input>
          {issue && <p role="alert">{issue}</p>}
          <Input label="文档名称">
            <input
              value={name}
              maxLength={220}
              placeholder="例如 采购手册"
              onChange={(e) => label(e.target.value)}
            />
          </Input>
          <Input label="已提取正文，也可直接粘贴">
            <textarea
              rows={3}
              value={text}
              onChange={(e) => write(e.target.value)}
            />
          </Input>
          <div className="ragOptions">
            <Input label="切片策略">
              <select
                value={config.strategy}
                onChange={(e) =>
                  change({
                    ...config,
                    strategy: e.target.value as IndexOptions["strategy"],
                  })
                }
              >
                <option value="fixed">固定长度</option>
                <option value="recursive">递归</option>
                <option value="parent_child">父子切片</option>
              </select>
            </Input>
            <Input label="长度">
              <input
                type="number"
                min={40}
                max={1200}
                value={config.size}
                onChange={(e) => change({ ...config, size: +e.target.value })}
              />
            </Input>
            <Input label="重叠">
              <input
                type="number"
                min={0}
                max={Math.floor(config.size / 2)}
                value={config.overlap}
                onChange={(e) =>
                  change({ ...config, overlap: +e.target.value })
                }
              />
            </Input>
          </div>
          <small>
            10 MiB 以内，清洗后上限 18 万字。扫描件请先
            OCR。重新解析会使用当前已发布正文，新增版本并保留旧文本。
          </small>
          <div className="row">
            <button
              className="action primary"
              disabled={busy || !name.trim() || !text.trim()}
              onClick={async () => {
                if (
                  await run("upload", {
                    id: doc?.id,
                    name,
                    text,
                    libraryId: doc?.libraryId ?? (scope || lib),
                    options: config,
                  })
                ) {
                  write("");
                  label("");
                  pick(0);
                }
              }}
            >
              {doc ? "提交新版本" : "上传并索引"}
            </button>
            {doc && (
              <button
                className="action"
                disabled={busy}
                onClick={() => run("reparse", { id: doc.id, options: config })}
              >
                重新解析
              </button>
            )}
          </div>
        </div>
      ) : (
        <p>仅管理员和编辑可以上传到可见知识库。</p>
      )}
      <h3>{docs.length} 份文档</h3>
      {docs.map((d) => (
        <div key={d.id} className="box pad stack">
          <div className="rtHeader">
            <strong>{d.name}</strong>
            <span className="tag">
              {d.enabled ? "已索引" : "已暂停"} · v{d.history.length + 1}
            </span>
          </div>
          <small>
            {libs.find((l) => l.id === d.libraryId)?.name} ·{" "}
            {d.index.text.length} 字符 · {d.index.options.size} /{" "}
            {d.index.options.overlap}
          </small>
          {canEdit && (
            <div className="row">
              <button
                className="action"
                onClick={(e) => {
                  pick(d.id);
                  change(d.index.options);
                  write("");
                  label(d.name);
                  e.currentTarget
                    .closest("section")
                    ?.querySelector<HTMLElement>(
                      "select[aria-label=待更新文档]",
                    )
                    ?.focus();
                }}
              >
                更新文档
              </button>
              <button
                className="action"
                disabled={busy}
                onClick={() => run("toggle", { id: d.id })}
              >
                {d.enabled ? "暂停检索" : "恢复检索"}
              </button>
              <button
                className="brand"
                disabled={busy}
                onClick={() => {
                  if (confirm("删除全部版本与索引？"))
                    run("remove", { id: d.id });
                }}
              >
                删除
              </button>
            </div>
          )}
          <details>
            <summary>查看切片 · {d.index.passages.length}</summary>
            <input
              className="my-2"
              value={filter}
              placeholder="筛选切片"
              onChange={(e) => search(e.target.value)}
            />
            <div className="ragScroll">
              {d.index.passages
                .filter((p) => p.text.includes(filter))
                .map((p) => (
                  <button
                    key={p.id}
                    disabled={!d.enabled}
                    className="choice"
                    onClick={() => inspect(p.id)}
                  >
                    <small>
                      {p.id} · {p.start}–{p.end}
                    </small>
                    {p.text}
                  </button>
                ))}
            </div>
          </details>
          {!!d.history.length && (
            <details>
              <summary>历史版本 · {d.history.length}</summary>
              {d.history.map((h) => (
                <div key={h.key} className="rule">
                  <b>
                    {h.key} · {h.name}
                  </b>
                  <p>{h.text.slice(0, 220)}</p>
                  {canEdit && (
                    <button
                      className="brand"
                      disabled={busy}
                      onClick={() =>
                        run("reparse", { id: d.id, version: h.key })
                      }
                    >
                      恢复为新版本
                    </button>
                  )}
                </div>
              ))}
            </details>
          )}
        </div>
      ))}
    </>
  );
}

function Libraries({
  admin,
  go,
}: {
  admin: boolean;
  go: (id: number) => void;
}) {
  const { data: s, run, busy } = useRuntime<RagState>();
  const [name, setName] = useState(""),
    [department, setDept] = useState("");
  const docs = visibleDocuments(s);
  return (
    <>
      {admin && (
        <form
          className="box stack pad"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run("library", { name, department })) {
              setName("");
              setDept("");
            }
          }}
        >
          <h3>新建知识库</h3>
          <div className="ragPair">
            <Input label="知识库名称">
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="采购制度"
              />
            </Input>
            <Input label="允许部门">
              <input
                maxLength={32}
                value={department}
                onChange={(e) => setDept(e.target.value)}
                placeholder="留空对本租户开放"
              />
            </Input>
          </div>
          <div>
            <button className="action primary" disabled={busy || !name.trim()}>
              创建知识库
            </button>
          </div>
        </form>
      )}
      {visibleLibraries(s).map((l) => {
        const entries = docs.filter((d) => d.libraryId === l.id);
        return (
          <div key={l.id} className="box pad">
            <div className="rtHeader">
              <h3>{l.name}</h3>
              <button className="action" onClick={() => go(l.id)}>
                进入文档 →
              </button>
            </div>
            <small>
              {l.department || "本租户"} · {entries.length} 份可见文档 ·{" "}
              {entries
                .filter((d) => d.enabled)
                .reduce((n, d) => n + d.index.passages.length, 0)}{" "}
              个可检索切片
            </small>
          </div>
        );
      })}
    </>
  );
}

function Permissions({ admin }: { admin: boolean }) {
  const { data: s, run, busy } = useRuntime<RagState>();
  const user = me(s),
    team = s.users.filter((m) => m.tenant === user.tenant);
  const [id, setId] = useState(0),
    [name, setName] = useState(""),
    [dept, setDept] = useState(""),
    [role, setRole] = useState<keyof typeof roleNames>("reader");
  function choose(id: number) {
    const member = team.find((m) => m.id === id);
    setId(id);
    setName(member?.name ?? "");
    setDept(member?.department ?? "");
    setRole(member?.role ?? "reader");
  }
  const resources = [
    ...visibleLibraries(s).map((l) => ({ ...l, target: "library" })),
    ...visibleDocuments(s).map((d) => ({ ...d, target: "document" })),
  ];
  const [idx, pick] = useState(0),
    [access, allow] = useState(resources[0]?.department ?? "");
  const current = resources[idx] ?? resources[0];
  return (
    <>
      <article className="box pad">
        <h3>检索权限规则</h3>
        <p>
          先按租户隔离，再分别检查库和文档的部门限制。管理员可查看本租户所有文档。暂停的文档不参与召回。
        </p>
        <p className="rule">
          编辑可上传和维护文档，评估员可维护金标并评测，读者可检索、提问和反馈。成员管理和授权仅限管理员。
        </p>
        <small>
          用左侧体验身份切换到研发部读者，检索“薪酬复核”，再比较财务部评估员的结果。
        </small>
      </article>
      {admin && current && (
        <form
          className="box pad stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run("access", {
              target: current.target,
              id: current.id,
              department: access,
            });
          }}
        >
          <h3>调整可见范围</h3>
          <Input label="知识库或文档">
            <select
              value={idx}
              onChange={(e) => {
                pick(+e.target.value);
                allow(resources[+e.target.value].department);
              }}
            >
              {resources.map((r, i) => (
                <option key={r.target + r.id} value={i}>
                  {r.target === "library" ? "库" : "文档"} · {r.name} /{" "}
                  {r.department || "本租户"}
                </option>
              ))}
            </select>
          </Input>
          <div className="row">
            <input
              className="grow"
              aria-label="允许访问的部门"
              maxLength={32}
              placeholder="留空取消部门限制"
              value={access}
              onChange={(e) => allow(e.target.value)}
            />
            <button
              disabled={busy || access.trim() === current.department}
              className="action primary"
            >
              保存授权
            </button>
          </div>
        </form>
      )}
      {admin && (
        <form
          className="box pad stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await run("member", {
                id: id || undefined,
                name,
                role,
                department: dept,
              })
            )
              choose(0);
          }}
        >
          <div className="rtHeader">
            <h3>成员与角色</h3>
            <select
              value={id}
              aria-label="编辑成员"
              onChange={(e) => choose(+e.target.value)}
            >
              <option value={0}>新增成员</option>
              {team
                .filter((m) => m.id !== user.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {roleNames[m.role]}
                  </option>
                ))}
            </select>
          </div>
          <div className="ragPair">
            <Input label="姓名">
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Input>
            <Input label="部门">
              <input
                required
                maxLength={32}
                value={dept}
                onChange={(e) => setDept(e.target.value)}
              />
            </Input>
          </div>
          <div className="row">
            <select
              className="grow"
              aria-label="成员角色"
              value={role}
              onChange={(e) =>
                setRole(e.target.value as keyof typeof roleNames)
              }
            >
              {Object.entries(roleNames).map(([r, label]) => (
                <option key={r} value={r}>
                  {label}
                </option>
              ))}
            </select>
            <button
              disabled={busy || !name.trim() || !dept.trim()}
              className="action primary"
            >
              {id ? "更新成员" : "添加成员"}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

const formulas = [
  ["recall", "Recall@K", "命中金标切片数 / 金标切片总数"],
  [
    "precision",
    "Precision@K",
    "命中金标切片数 / K。未返回的名额按未命中计算。",
  ],
  ["mrr", "MRR", "最先命中金标的名次取倒数，未命中计 0，最后对问题取均值。"],
  ["ndcg", "NDCG@K", "命中项累加 1/log₂(名次+1)，再除以理想排序所得的总和。"],
  [
    "faithfulness",
    "Faithfulness 代理",
    "有原文支持的摘录句数 / 摘录句数。无摘录时跳过，不衡量生成模型的忠实性。",
  ],
  [
    "relevancy",
    "Answer Relevancy 代理",
    "摘录与参考答案的关键词集合 F1，即 2 × 交集大小 / 两集合大小之和。",
  ],
  [
    "contextPrecision",
    "Context Precision",
    "按命中名次累加该位置的精确率，再除以 min(K, 金标数)。",
  ],
  [
    "contextRecall",
    "Context Recall",
    "在召回的切片中出现的标注事实数 / 标注事实总数。",
  ],
  ["ms", "检索延迟", "在运行端计时，取检索函数耗时的算术均值，单位为毫秒。"],
] as const;
function Evaluation({
  options,
  children,
}: {
  options: SearchOptions;
  children: ReactNode;
}) {
  const { data: s, run, busy } = useRuntime<RagState>();
  const docs = visibleDocuments(s).filter((d) => d.enabled),
    samples = visibleSamples(s);
  const reports = s.reports.filter((r) => r.userId === s.userId);
  const [choice, review] = useState(0),
    [docId, select] = useState(0),
    [pos, locate] = useState(0),
    [question, ask] = useState(""),
    [reference, answer] = useState(""),
    [fact, mark] = useState("");
  const doc = docs.find((d) => d.id === docId) ?? docs[0],
    passage = doc?.index.passages[pos];
  const report = reports.find((r) => r.at === choice) ?? reports[0];
  return (
    <>
      <div className="box pad stack">
        <div className="rtHeader">
          <h3>可用金标 · {samples.length} 条</h3>
          <button
            className="action primary"
            disabled={busy || !samples.length}
            onClick={async () => {
              if (await run("evaluate", { options })) review(0);
            }}
          >
            运行评估
          </button>
        </div>
        {children}
        <small>
          按当前身份过滤后测试全部可用标注。使用抽取式回答，不调用模型。页面显示已执行批次的逐题均值。
        </small>
        <details>
          <summary>查看标注问题与证据</summary>
          {samples.length ? (
            samples.map((x, i) => (
              <div className="rule" key={i}>
                <strong>{x.question}</strong>
                <p>{x.reference}</p>
                <small>
                  {x.relevant.join(" / ")} · 事实 {x.facts.join("、")}
                </small>
              </div>
            ))
          ) : (
            <p>没有可用标注，请先选择启用的切片建立金标。</p>
          )}
        </details>
      </div>
      {report && (
        <div className="box pad stack">
          <div className="rtHeader">
            <h3>实测结果</h3>
            <select
              aria-label="评估历史"
              value={report.at}
              onChange={(e) => review(+e.target.value)}
            >
              {reports.map((r, i) => (
                <option value={r.at} key={r.at}>
                  {i === 0 ? "最近 · " : ""}
                  {new Date(r.at).toLocaleString()} · K={r.k}
                </option>
              ))}
            </select>
          </div>
          <small>
            {report.rows.length} 条样本 · {report.options.mode ?? "hybrid"} · K=
            {report.k} · 阈值{" "}
            {report.options.threshold ?? defaultSearch.threshold} ·{" "}
            {(report.options.rerank ?? defaultSearch.rerank)
              ? "重排开启"
              : "不重排"}
          </small>
          <div className="ragMetrics">
            {formulas.map(([key, title, rule]) => (
              <details key={key}>
                <summary>
                  {title}
                  <b>
                    {key === "ms"
                      ? report.means[key]?.toFixed(2) + " ms"
                      : pct(report.means[key])}
                  </b>
                </summary>
                <p>{rule}</p>
              </details>
            ))}
          </div>
          <small>
            点击指标查看计算公式。“无样本”表示当前批次没有可用分母。
          </small>
          {report.rows.map((row, i) => (
            <details key={i}>
              <summary>
                {row.question} ·{" "}
                {row.ranks.length
                  ? "命中第 " + row.ranks.join("、") + " 位"
                  : "未命中"}
              </summary>
              <p>{row.answer}</p>
              <small>
                返回 {row.ids.join(" → ") || "空"} · {row.metrics.ms.toFixed(2)}{" "}
                ms
              </small>
            </details>
          ))}
        </div>
      )}
      {doc && passage && (
        <form
          className="box pad stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await run("golden", {
                passageId: passage.id,
                question,
                fact,
                reference,
              })
            ) {
              ask("");
              mark("");
              answer("");
            }
          }}
        >
          <h3>添加标注问题</h3>
          <div className="ragPair">
            <Input label="来源文档">
              <select
                value={doc.id}
                onChange={(e) => {
                  select(+e.target.value);
                  locate(0);
                  mark("");
                }}
              >
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Input>
            <Input label="对应切片">
              <select
                value={pos}
                onChange={(e) => {
                  locate(+e.target.value);
                  mark("");
                }}
              >
                {doc.index.passages.map((p, i) => (
                  <option key={p.id} value={i}>
                    {p.id}
                  </option>
                ))}
              </select>
            </Input>
          </div>
          <p className="ragText ragScroll">{passage.text}</p>
          <Input label="评估问题">
            <input
              required
              maxLength={300}
              value={question}
              onChange={(e) => ask(e.target.value)}
            />
          </Input>
          <Input label="关键事实">
            <input
              required
              maxLength={240}
              placeholder="从上方原文逐字摘录"
              value={fact}
              onChange={(e) => mark(e.target.value)}
            />
          </Input>
          <Input label="参考答案">
            <textarea
              required
              maxLength={1000}
              rows={2}
              value={reference}
              onChange={(e) => answer(e.target.value)}
            />
          </Input>
          <div>
            <button disabled={busy} className="action">
              保存金标
            </button>
          </div>
        </form>
      )}
    </>
  );
}
