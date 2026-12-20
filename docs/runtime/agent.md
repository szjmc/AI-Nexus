# AI Nexus 自托管 Agent

Agent 与 Demo 共享项目注册表和业务命令。真实模式在用户主机上执行命令和保存结果。网站仍提供页面、课程与登录。浏览器读取用户选择的文件，提取文本后才将业务输入直接发给选定 Agent。平台没有任意地址代理。

## 1. 在本机启动

准备 Node.js 24 和项目源码，推荐先使用合成数据。以下命令在项目根目录的 PowerShell 中执行。已有依赖时可省略安装。在新终端使用独立的临时令牌，将页面实际来源填到 RUNTIME_ORIGIN，来源不含末尾斜杠。示例适用于网站运行在 127.0.0.1 的 3100 端口。

~~~powershell
npm.cmd ci
$env:RUNTIME_ORIGIN = "http://127.0.0.1:3100"
$env:RUNTIME_TOKEN = [guid]::NewGuid().ToString("N")
$env:RUNTIME_TOKEN
npm.cmd run runtime:agent
~~~

只在自己的终端查看本次生成的凭证，勿将它写入源码或聊天记录。默认数据文件是当前系统用户主目录的 .ai-nexus-agent.sqlite。通过 RUNTIME_DB 可改为有写权限的独立路径。Agent 不读取网站的 DATABASE_URL。

1. 登录网站，在项目页点击「Demo · 本机」，或前往 /projects/runtime。
2. 新建环境，名称例如「开发机」，服务地址填写 http://127.0.0.1:8110 ，点击「保存环境」。
3. 输入终端生成的短期访问令牌，点击「测试连接」。查看 Agent 名称、已授权项目、存储和可选能力。
4. 点击「连接并切换」。进入产品体验，提交一次业务操作，在「数据与记录」查看实际运行记录。
5. 切回 Demo，确认刚才的 Real 数据没有出现在浏览器实验库中。再连接同一 Agent 身份，确认记录可读。短期令牌只保留在当前网页会话中。页面刷新后默认回到 Demo，需要再次提供凭证。

个人环境配置只保存名称、地址、默认选项与连接事件。删除环境配置不会删除远端数据。默认单用户主体为 owner，可通过 RUNTIME_SUBJECT 修改。默认令牌在进程启动后 1 小时过期，重启自托管服务时请生成新令牌。托管部署应使用下述明确过期时间的多主体模式。

## 2. 多主体与权限

生产参考部署将 RUNTIME_USERS 设置为以下形状的 JSON 数组。它优先于单用户参数。请为每个主体生成独立随机令牌。主体标识、项目编号共同决定数据边界。共享同一个 subject 的凭证有意访问同一份数据。网站账号与 Agent 主体是两套身份，由部署者逐一分配。禁止多人共享默认管理员令牌。

~~~powershell
$members = @(
  @{
    subject = "team-a"
    token = [guid]::NewGuid().ToString("N")
    expires = [DateTimeOffset]::UtcNow.AddMinutes(30).ToUnixTimeMilliseconds()
    projects = @("PRJ-01", "PRJ-02")
    write = $true
  },
  @{
    subject = "team-b"
    token = [guid]::NewGuid().ToString("N")
    expires = [DateTimeOffset]::UtcNow.AddMinutes(30).ToUnixTimeMilliseconds()
    projects = @("PRJ-01")
    write = $false
  }
)
$env:RUNTIME_USERS = ConvertTo-Json -InputObject $members -Depth 4 -Compress
npm.cmd run runtime:agent
~~~

将每个成员的 token 通过可信渠道单独交付。服务端按令牌匹配主体，令牌为 32 到 1024 个无空白 ASCII 可见字符，expires 为 Unix 毫秒时间戳。主体仅使用字母、数字、点、下划线和连字符。write 为 false 时只允许读取已授权项目和健康信息，不能提交任何命令。修改许可或撤销令牌后需重启 Agent。

项目内切换角色用于学习业务权限。Agent 快照包含该主体整个项目的状态，拥有读取权限的主体能看到该项目中的所有教学身份与数据。涉及真实敏感资料时必须另外实施资源级授权、最小化响应及审计策略。

## 3. 数据库、接口与外部服务

|配置|处理方式|
|---|---|
|RUNTIME_DB|默认 SQLite 文件，使用 WAL 与事务。|
|RUNTIME_POSTGRES_URL|指定时使用独立 PostgreSQL 数据库。非本机需在 URL 中设置 sslmode=verify-full。连接参数支持 sslmode、sslrootcert、sslcert、sslkey、application_name，不接受重复参数或查询字符串覆盖主机。|
|RUNTIME_MYSQL_URL|独立 MySQL 库，格式 mysql://user:password@host:3306/database 。与 PostgreSQL 二选一。非本机必须用 DNS 域名并加 ?sslmode=verify-full。本机若需要缓存认证的首次完整握手，可用 ?serverPublicKey= 加经过 URL 编码的可信 public_key.pem 正文。不能填写文件路径或私钥。|
|RUNTIME_REDIS_URL|可选跨进程项目锁。本机 redis://127.0.0.1:6379/0 ，远程 rediss://user:password@host:6379/0 。使用独立命名空间与库。多实例共用主库与锁库，进程内并发上限仍独立生效。|
|RUNTIME_MILVUS_URL、RUNTIME_MILVUS_TOKEN、RUNTIME_MILVUS_COLLECTION|可选 Milvus REST 服务基地址、Bearer 凭证、专用临时集合名。见下方集合准备说明。|
|RUNTIME_FALLBACK_URL、RUNTIME_FALLBACK_MODEL、RUNTIME_FALLBACK_TOKEN|网关的备用推理入口，使用独立上游凭证。|
|RUNTIME_LLM_URL、RUNTIME_LLM_MODEL、RUNTIME_LLM_TOKEN|服务端 OpenAI 兼容 Chat Completions 入口，可接入 vLLM 或模型网关。URL 要含完整路径，如 /v1/chat/completions。|
|RUNTIME_TRAIN_URL、RUNTIME_TRAIN_TOKEN|用户部署的训练提交 API，响应形如 {"jobId":"train-42"} 。|
|RUNTIME_名称_HEALTH_URL、RUNTIME_名称_HEALTH_TOKEN|独立的 HTTP 就绪探针。将「名称」替换为 MYSQL、REDIS、MILVUS、MINIO、LANGFUSE、LLM 或 TRAIN。|

数据库与 Redis 使用各自的连接串，用户名和密码中的特殊字符需要 URL 编码。以下段落中的上游指模型、训练、向量检索和就绪探针的 HTTP 服务。所有上游地址只接受服务端部署配置。请求体不可动态覆盖地址。HTTP 明文仅接受 127.0.0.1，其他主机须使用 HTTPS。地址不能包含用户名、密码、查询串或片段。服务端发送 Bearer 令牌，拒绝重定向。为每个上游配置不同令牌，不要复用网站或 Agent 登录令牌。上游网络访问权应由部署者进一步限制到受信任的主机。

- PRJ-01 勾选使用自托管模型后，向主服务发送 model、stream=true 和含证据的 user 消息。支持 text/event-stream 逐帧读取 choices[0].delta.content，以 data: [DONE] 结束。也兼容返回 application/json 的 choices[0].message.content。只有前一种能体现模型端实时生成。连接中断时不提交部分回答。默认抽取式回答仍使用切片原文。
- PRJ-06 在「模型与路由」中注册副本。健康能力 model:primary 指向 RUNTIME_LLM，model:fallback 指向 RUNTIME_FALLBACK。发送请求时选择「自有推理服务」。上游收到 model、stream=false、max_tokens 和 user 消息。优先使用 usage.prompt_tokens 和 usage.completion_tokens，缺失时页面明确标注估算。主备都失败不会转向本地回显。网关状态码在业务回执中展示，Agent HTTP 状态反映请求传输和授权。
- 训练接口接收 JSON 字段 objective、config、train、validation。样本包含清洗后的问题和答案，偏好数据还包含对照回答。Agent 按主体、项目版本与输入生成 Idempotency-Key。上游应实现相同键的去重，以应对断线重试。收到任务编号只表示已受理。撤销本地请求不能保证撤销已提交的 GPU 作业。
- 问答与训练上游超时 45 秒，网关单次调用上限 15 秒。JSON 或 SSE 响应上限 256 KiB。健康探针以 GET 发起，超时 2.5 秒，按 HTTP 状态反馈是否可用。仅配置探针不会启用对应业务。MinIO 和 Langfuse 当前只提供就绪检查。健康信息中的模型、训练与向量能力表示已配置。是否真正能处理业务请求需要执行对应操作验证。
- Redis 使用 SET NX PX 持有 75 秒租约，释放时比对持有者。主体与项目经摘要处理作为锁键，存储层仍要检查版本。锁服务失联不会悄悄改成本机锁。健康检查执行 PING。未配置 Redis 时使用进程内互斥与数据库版本校验。
- MySQL 采用 InnoDB 和 utf8mb4_bin。先创建专用空库，检查单包上限足以承载 12 MiB 的快照，配置该库上的建表、读写权限。SQLite 为未指定数据库连接串时的默认存储。数据库切换前先做单独备份和恢复验证。
- 独立数据库首次启动需要建表权限。nexus_snapshot 以 subject、project 为复合主键，version 为递增版本，body 为 JSON 文本。nexus_events 保存 at、subject、project、operation、status，按 at 建索引。写入与成功审计在同一事务完成。失败请求另记状态。审计不存请求正文或授权头。应定期归档审计表。
- SQLite 备份可停服务后复制数据库及同名 WAL 和 SHM 文件。PostgreSQL 备份请使用独立账号执行 pg_dump，先在隔离库恢复并核对主体、项目版本和事件，再切换连接。更换数据库配置不会自动搬迁旧数据。

### Milvus 临时集合

在 Milvus 实例的默认数据库中预建并加载专用集合。默认名 nexus_runtime，主键 id 为 VARCHAR，最大长度至少 64，禁用自动 ID。scope 为 VARCHAR，最大长度至少 36。vector 为 128 维 FLOAT_VECTOR，使用 COSINE 度量和 FLAT 索引，集合一致性设为 Strong。建议为专用集合配置短期 TTL 清理异常退出时的残留行。缺少可用集合或权限时应先停用 RUNTIME_MILVUS_URL。

仅在 PRJ-01 稠密或混合检索、评估时调用。Agent 先过滤租户、部门、知识库和启用状态，再将授权切片向量按 128 条分批[写入](https://milvus.io/api-reference/restful/v2.5.x/v2/Vector%20%28v2%29/Insert.md)。每次使用随机范围标识，不发送文档名、原文和账号。按本次范围执行[向量检索](https://milvus.io/api-reference/restful/v2.5.x/v2/Vector%20%28v2%29/Search.md)，只接受本批允许的标识。完成或出错都尝试[清理本次临时记录](https://milvus.io/api-reference/restful/v2.5.x/v2/Vector%20%28v2%29/Delete.md)。检索中显示的耗时含每次向量查询、词法和排序，临时写入和清理计入业务总耗时。该接入适合教学小数据，原始向量仍在主库快照中。尚未对接真实 Milvus 集群。

## 4. HTTP 协议 v1

浏览器使用 Origin、Authorization Bearer 及目标服务 Host。服务严格核对 Host 和单一允许的 Origin，禁用凭据型跨站 Cookie 请求。脚本调试时也需设置 Origin。服务端不接受任意转发目标。健康检查只报告真实存储、授权项目、已配置的模型能力与探针状态。

|方法与路径|用途|
|---|---|
|GET /v1/health|返回 {"runtime":1,"value":{"name":"AI Nexus Agent","write":true,"capabilities":[...]}}。|
|GET /v1/projects/PRJ-01|按当前主体读取该项目快照，字段有 code、version、data、history，可选 rows。尚无记录时读取初始状态，版本为 0。|
|POST /v1/projects/PRJ-01|Content-Type 为 application/json，提交 version 和 command。路径项目编号支持 PRJ-01 到 PRJ-06，受授权范围限制。|

提交问题示例。实际使用最近读取到的 version。

~~~json
{"version":0,"command":{"type":"ask","input":{"question":"差旅报销期限"}}}
~~~

响应为 text/event-stream。每帧以 data 加冒号和空格开头，用两个换行结束。可选片段形如 {"chunk":"文本"}。事务提交成功后才发送 {"runtime":1,"value":快照}。若收到 {"error":"说明"}、网络中断或缺少最终帧，不要把片段当作已保存的回答。先重新读取最新快照和上游作业记录，再判断是否重试。

|通用命令|作用|
|---|---|
|$history|input 示例为 {"sql":"SELECT type, COUNT(*) AS n FROM records GROUP BY type"}。在隔离 SQLite WASM 表 records 上只读查询当前版本的近期记录。可选字段 id、at、type、ms，结果放在快照 rows 中。本次执行也会形成新运行记录，因此需要写权限。|
|$clear|清空本项目的业务数据，保留必要的初始身份及基础配置。|
|$reset|恢复项目初始教学数据。|

清空与恢复都会重置近期历史，仅保留此次操作，版本继续增长，独立审计表不受影响。快照限制 12 MiB，历史上限 100 条，客户端只接受该项目匹配的正常响应，单次查询上限 200 行。同一主体的同一项目一次处理一条提交，Agent 实例最多并行处理 8 条提交。服务端目标超时 60 秒，浏览器读取超时 10 秒、执行超时 65 秒。同步 CPU 计算可能推迟超时检测。

|状态|处理|
|---|---|
|400、413|检查 JSON、输入和容量。|
|401、403|核对令牌有效期、来源、Host、授权项目和写权限。|
|409、429|有版本冲突或并行任务，刷新后再提交。|
|503、504|检查 Agent、数据库与受信任上游服务。已开始 SSE 时错误通过事件传递。|

## 5. Docker 与云端

在仓库根目录配置上文环境变量后执行以下命令。Compose 将容器端口映射到宿主回环地址。容器内的 127.0.0.1 仅指容器本身，外部依赖需配置可达的受信任服务地址。

~~~powershell
docker compose -f agent/compose.yaml config --quiet
docker compose -f agent/compose.yaml up -d --build
docker compose -f agent/compose.yaml logs --tail 30 runtime
~~~

默认 SQLite 持久卷挂载在 /state。保留持久卷。Docker 配置使用非 root 账号。运行于云端时，将 RUNTIME_PUBLIC_URL 设为用户自己的 https:// 域名源，RUNTIME_ORIGIN 设为网站实际 HTTPS 源。通过同机 TLS 反向代理访问回环端口，转发时保留完整 Host（含非标准端口）和 Origin，放行 OPTIONS、GET、POST。为 SSE 关闭代理缓冲并配置足够读取超时。不要向局域网公开未认证的数据库或自托管进程。云端代理还应配置请求速率与上传上限。

## 6. 检查与边界

在项目根目录执行以下命令。测试使用系统分配的临时端口、临时 SQLite、独立 PGlite 实例和本地 HTTP 测试服务，不需要接入已有业务数据库。

~~~powershell
node_modules/.bin/tsx.cmd --test src/runtime/real.test.ts
~~~

已验证令牌过期、来源、写权限、主体隔离、冲突拒绝、SSE 流式片段、SQL 历史、重置、独立数据库事务和上游请求格式。PGlite 测试验证 PostgreSQL 协议与 SQL 兼容性。本机没有 Docker，也未连接外部 PostgreSQL、真实 Milvus、实际 LLM 或训练集群。MySQL、Redis 与上游协议的独立验证结果见[测试报告](verification.md)。部署前应在自己的隔离环境确认 TLS、存储备份和上游能力。
