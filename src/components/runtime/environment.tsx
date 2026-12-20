"use client";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useRef,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useApp } from "@/components/providers";
import { Demo } from "@/runtime/demo";
import { Real, endpoint } from "@/runtime/real";
import { vault } from "@/runtime/storage";
import { errorText, type Adapter, type Health } from "@/runtime/core";
import { Server, Monitor, Settings2 } from "lucide-react";

type Profile = { id: string; name: string; url: string };
type Settings = { profiles: Profile[]; favorite: string; events: string[] };
type Connection = { nonce?: string; profile?: Profile; adapter: Adapter };
type Context = Connection & {
  owner: string;
  disconnect: () => void;
  connect: (profile: Profile, adapter: Adapter) => void;
};
const Environment = createContext<Context | null>(null);
export function useEnvironment() {
  return useContext(Environment)!;
}
export function RuntimeRoot({ children }: { children: ReactNode }) {
  const { user } = useApp();
  const owner = user ? "user:" + user.id : "guest";
  return (
    <Session key={owner} owner={owner}>
      {children}
    </Session>
  );
}
function Session({ children, owner }: { children: ReactNode; owner: string }) {
  const demo = useMemo(() => new Demo(owner), [owner]);
  const [remote, set] = useState<Connection>();
  useEffect(() => () => demo.stop(), [demo]);
  return (
    <Environment.Provider
      value={{
        owner,
        ...(remote ?? { adapter: demo }),
        connect: (profile, adapter) =>
          set({ profile, adapter, nonce: crypto.randomUUID() }),
        disconnect: () => set(undefined),
      }}
    >
      {children}
    </Environment.Provider>
  );
}
export function Environments({ close }: { close?: () => void }) {
  const { user, authLoading, setAuthOpen } = useApp();
  const { profile, owner, connect, disconnect } = useEnvironment();
  const [settings, set] = useState<Settings>({
      profiles: [],
      favorite: "",
      events: [],
    }),
    [selected, pick] = useState(""),
    [name, label] = useState(""),
    [url, address] = useState("http://127.0.0.1:8110"),
    [token, enter] = useState(""),
    [problem, fail] = useState(""),
    [report, show] = useState<Health>(),
    [loading, wait] = useState(false),
    [notice, say] = useState("");
  const key = "profiles:" + owner;
  const checking = useRef<AbortController | null>(null);
  function select(p?: Profile) {
    pick(p?.id ?? "");
    label(p?.name ?? "");
    address(p?.url ?? "http://127.0.0.1:8110");
    enter("");
    fail("");
    show(undefined);
    say("");
  }
  useEffect(() => {
    let alive = true;
    if (user)
      vault<Settings>(key)
        .then((d) => {
          if (d && alive) {
            set(d);
            select(
              d.profiles.find((p) => p.id === (profile?.id || d.favorite)),
            );
          }
        })
        .catch((e) => fail(errorText(e)));
    return () => {
      alive = false;
      checking.current?.abort();
    };
  }, [key, user, profile?.id]);
  async function save(change: Partial<Settings>, event: string) {
    const next = await vault<Settings>(key, (stored) => {
      const live = stored ?? settings;
      const old = settings.profiles.find((x) => x.id === selected);
      const now = live.profiles.find((x) => x.id === selected);
      if (selected && (now?.url !== old?.url || now?.name !== old?.name))
        throw Error("其他窗口已修改此配置，请重新打开后再试");
      const replacement = change.profiles?.find(
        (x) =>
          !settings.profiles.some((y) => x.id === y.id) || x.id === selected,
      );
      const profiles = change.profiles
        ? [
            ...live.profiles.filter((x) => x.id !== selected),
            ...(replacement ? [replacement] : []),
          ]
        : live.profiles;
      if (new Set(profiles.map((x) => x.name)).size !== profiles.length)
        throw Error("环境名称重复");
      const preferred = change.profiles
        ? live.favorite
        : (change.favorite ?? live.favorite);
      return {
        profiles,
        favorite: profiles.some((x) => x.id === preferred) ? preferred : "",
        events: [
          new Date().toLocaleString() + " · " + event,
          ...live.events,
        ].slice(0, 40),
      };
    });
    if (next) set(next);
  }
  async function action(what: "save" | "delete" | "default" | "test" | "use") {
    if (!user) return;
    wait(true);
    fail("");
    say("");
    show(undefined);
    try {
      const current = settings.profiles.find((p) => p.id === selected);
      if (what === "delete") {
        if (!current || !confirm("删除环境配置？不会删除远端业务数据。"))
          return;
        await save(
          {
            profiles: settings.profiles.filter((p) => p.id !== selected),
            favorite: settings.favorite === selected ? "" : settings.favorite,
          },
          "删除 " + current.name,
        );
        if (selected === profile?.id) disconnect();
        select();
        return;
      }
      if (what === "default" && current) {
        await save({ favorite: selected }, "默认选择 " + current.name);
        say("已设为默认 Real 配置。新会话仍从 Demo 启动。");
        return;
      }
      const canonical = endpoint(url.trim());
      const p = {
        id: selected || crypto.randomUUID(),
        url: canonical,
        name: name.trim() || new URL(canonical).hostname,
      };
      if (what === "save") {
        if (
          settings.profiles.some(
            (other) => other.name === p.name && other.id !== p.id,
          )
        )
          throw Error("请为环境指定不同的名称");
        await save(
          { profiles: [...settings.profiles.filter((o) => o.id !== p.id), p] },
          (selected ? "修改 " : "新增 ") + p.name,
        );
        if (profile?.id === selected) disconnect();
        select(p);
        say("已保存环境名称与服务地址");
        return;
      }
      if (!current || current.url !== canonical || current.name !== p.name)
        throw Error("请先保存环境，然后输入该服务签发的凭证");
      if (!token.trim()) throw Error("请输入运行服务签发的短期访问令牌");
      const controller = (checking.current = new AbortController());
      const agent = new Real(current.url, token.trim());
      const health = await agent.health(controller.signal);
      controller.signal.throwIfAborted();
      await save(
        {},
        (what === "test" ? "连接验证通过 " : "切换到 ") + current.name,
      );
      controller.signal.throwIfAborted();
      show(health);
      if (what === "use") {
        connect(current, agent);
        enter("");
        close?.();
      }
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="stack">
      <div className="row justify-between">
        <h2>运行环境管理</h2>
        {close ? (
          <button className="action" onClick={close}>
            关闭
          </button>
        ) : (
          <Link className="brand" href="/projects">
            返回项目列表 →
          </Link>
        )}
      </div>
      <button
        className="choice row"
        aria-current={!profile}
        onClick={() => {
          checking.current?.abort();
          disconnect();
          enter("");
          close?.();
        }}
      >
        <Monitor size={18} /> Demo · 本机浏览器{" "}
        {!profile ? "／ 当前" : "／ 切回演示"}
        <small>数据保存在当前浏览器，刷新保留。</small>
      </button>
      <div>
        <h3>
          <Server size={17} className="inline" /> Real · 自托管服务{" "}
          {profile ? "／ 当前：" + profile.name : ""}
        </h3>
        <p>
          业务请求直连你信任的运行服务。平台不会代理请求。切换后两边的数据保持独立。
        </p>
      </div>
      {!user ? (
        <button
          className="action primary"
          disabled={authLoading}
          onClick={() => {
            close?.();
            setAuthOpen(true);
          }}
        >
          登录后管理真实环境
        </button>
      ) : (
        <>
          <fieldset disabled={loading} className="stack min-w-0">
            <div className="row">
              {settings.profiles.map((p) => (
                <button
                  className="action"
                  aria-pressed={p.id === selected}
                  key={p.id}
                  onClick={() => select(p)}
                >
                  {p.id === settings.favorite ? "★ " : ""}
                  {p.name}
                </button>
              ))}
              <button className="action" onClick={() => select()}>
                ＋ 新建环境
              </button>
            </div>
            <label className="field">
              环境名称
              <input
                value={name}
                maxLength={40}
                placeholder="本地开发"
                onChange={(e) => label(e.target.value)}
              />
            </label>
            <label className="field">
              API Endpoint
              <input
                value={url}
                maxLength={240}
                onChange={(e) => {
                  address(e.target.value);
                  enter("");
                  show(undefined);
                }}
              />
            </label>
            <small>
              使用公网 HTTPS 域名或本机 http://127.0.0.1:8110 。浏览器只连接业务
              API，数据库和模型密钥留在服务端。
            </small>
            <div className="row">
              <button className="action" onClick={() => action("save")}>
                保存环境
              </button>
              {selected && (
                <>
                  <button className="action" onClick={() => action("default")}>
                    设为默认
                  </button>
                  <button className="brand" onClick={() => action("delete")}>
                    删除配置
                  </button>
                </>
              )}
            </div>
            {selected && (
              <>
                <label className="field">
                  短期访问令牌
                  <input
                    type="password"
                    autoComplete="off"
                    value={token}
                    placeholder="仅本次会话有效，不写入存储"
                    onChange={(e) => {
                      enter(e.target.value);
                      show(undefined);
                    }}
                  />
                </label>
                <div className="row">
                  <button className="action" onClick={() => action("test")}>
                    测试连接
                  </button>
                  <button
                    className="action primary"
                    onClick={() => action("use")}
                  >
                    连接并切换
                  </button>
                </div>
              </>
            )}
          </fieldset>
          {loading && <p role="status">验证中…</p>}
          {notice && <p role="status">{notice}</p>}
          {problem && (
            <p role="alert" className="error">
              {problem}
            </p>
          )}
          {report && (
            <p role="status" className="success">
              {report.name} · 健康检查通过 ·{" "}
              {report.write === false
                ? "只读"
                : report.write
                  ? "可读写"
                  : "未报告读写权限"}{" "}
              ／ {report.capabilities.join(" · ")}
            </p>
          )}
          <details>
            <summary>配置与连接历史</summary>
            {settings.events.map((e, i) => (
              <div key={i}>{e}</div>
            ))}
          </details>
        </>
      )}
      <details>
        <summary>如何启动自托管服务？</summary>
        <p>
          在自己的主机安装 Node 24，在项目根目录执行 npm
          ci。下面的命令适用于本机 PowerShell，切勿把令牌发给其他人。
        </p>
        <pre className="terminal">
          {
            '$env:RUNTIME_TOKEN = [guid]::NewGuid().ToString("N")\n$env:RUNTIME_ORIGIN = "http://127.0.0.1:3100"\n$env:RUNTIME_DB = ".runtime.sqlite"\n$env:RUNTIME_TOKEN\nnpm run runtime:agent'
          }
        </pre>
        <p>
          其他站点需将来源改为实际页面源。数据库和模型凭证只在自托管主机设置。可使用
          SQLite、PostgreSQL 或 MySQL 存储项目，按需启用 Redis 锁、Milvus
          检索、模型网关和训练服务。MinIO 与 Langfuse 仅支持健康探针。部署步骤见
          docs/runtime/agent.md。
        </p>
      </details>
    </div>
  );
}
export function EnvironmentButton({ status }: { status: string }) {
  const { profile } = useEnvironment();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, toggle] = useState(false);
  return (
    <>
      <button
        className="envButton"
        onClick={() => {
          toggle(true);
          dialog.current?.showModal();
        }}
      >
        <Settings2 size={15} />
        <b>{profile ? "Real · " + profile.name : "Demo · 本机"}</b>{" "}
        <span>{status}</span>⌄
      </button>
      <dialog ref={dialog} className="rtDialog" onClose={() => toggle(false)}>
        {open && <Environments close={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}
