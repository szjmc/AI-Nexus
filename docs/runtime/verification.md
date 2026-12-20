# 双运行模式验收报告

验收环境为 Windows、Node.js 24.22.0、Next.js 16.4.6。网站使用独立的 PGlite 预览库。浏览器验收用本机 Edge、Chrome 和独立的 Playwright 上下文。Real 流程启动临时 Node Agent 和 SQLite，结束时关闭并清理。浏览器测试会在隔离的网站预览库中注册测试账号。未修改线上服务或用户已有数据库。

## 自动化检查

|检查|结果|范围|
|---|---|---|
|npm.cmd run test:runtime|64 通过|Core、六个业务模块、模板导入回滚、SQLite、权限、流式响应、数据库事务、接口、跨窗口身份事件和令牌回显拦截|
|npm.cmd run test:projects|6 通过|项目课程、关联、阶段进度、故障与 SQL 结构|
|npm.cmd run test:engines|43 通过|既有算法和执行引擎|
|npm.cmd run test:compare|15 通过|原理对比、技术选择、架构轨迹|
|以上四组联合运行|128 通过，0 失败，0 跳过|合计仅计一次，不含下方浏览器与服务专项测试|
|npm.cmd run typecheck、npm.cmd run lint、npm.cmd run build|通过|全仓类型、ESLint、Next 生产构建|
|生产服务器冒烟|通过|临时回环端口执行 next start。Chrome 运行 PRJ-01 Worker、问答、刷新回读，网关源码白名单读取成功，未知文件返回 404|

## 浏览器实测

|范围|已核对的结果|
|---|---|
|[知识库](screens/knowledge.png) · [评估](screens/evaluation.png)|Edge 在资源已加载后断网，上传含 572 元的新补贴 TXT，建立索引并答出金额。恢复联网刷新后回读。运行标注集并用 SQLite 查询评估事件。另做过 PDF、DOCX、TXT 解析专项验证。|
|[人才](screens/talent.png) · [智能问数](screens/analytics.png)|抽取 36 个月经历，生成岗位匹配结果，执行 SQLite 并返回行。改为面试官后无问数入口。|
|[工单](screens/ops.png) · [学习进度](screens/progress.png)|值班员创建、分派和发起重启，审批前写操作被拦截。主管批准后设备重启一次，再验收关闭。实操编号写入学习笔记，刷新后保留。清空与恢复通过。|
|[电商](screens/commerce.png)|将默认售价改为 1 美元，利润转负。恢复后为 6.86 美元，提交 156 件补货、审批入库、刷新后仍为已入库。Real 导入新的 CSV，重连后库存仍为 71。|
|[微调](screens/training.png)|QLoRA 教学任务逐轮完成，运行检索基线并刷新回读。Real 进行一轮教学演练，切换项目后回读任务与同版本指标。|
|[网关](screens/gateway.png) · [窄屏深色](screens/gateway-mobile.png)|注入故障后 local-a 失败，local-b 接替。限流和撤销分别记录 429 和 401，刷新回读最近三次请求。390 × 844 页面无整页横向溢出。|
|[流程](screens/workflow.png) · [架构](screens/architecture.png) · [命令](screens/debug.png)|Chrome 在六个项目分别点击四个流程环节，核对运行链路、无效 JSON 拒绝、写入模板、SQL 统计与刷新后的集合增量。另在 Chrome 运行 04 至 06 产品脚本。|
|[连接](screens/connection.png) · [Real](screens/real.png)|Edge 验证访客限制、地址校验、多个环境、跨标签保存、账号隔离和短期令牌未落入浏览器持久存储。六项目在自托管 Agent 中均完成业务操作。切换后 Demo 与 Real 数据独立，刷新回 Demo，重连后远端记录保留。另一标签页退出会移除旧会话及结果。|
|[源码](screens/source.png) · [运行监控](screens/monitor.png)|加载实现源码与执行记录。耗时表基于提交事件。输入错误字段被拒绝，会话显示失败信息，重新检查服务后清除临时错误。|

## 服务专项

- SQLite 文件重开、PGlite PostgreSQL 协议、事务、身份隔离、重复版本拒绝和审计通过。
- Windows MySQL 8.0.36 在临时独立实例连续运行两次。并发首写和更新只成功一项，拒绝乱序版本，主体区分大小写，重连回读成功。强制审计失败后业务写入一起回滚。
- Windows Redis 3.0.504 在临时回环端口运行。验证认证、库号隔离、双客户端互斥、75 秒租期、旧任务不能释放新锁以及连接关闭后的操作拒绝。
- Milvus 适配器用本机 HTTP 协议测试服务验证授权向量范围、检索、评估、越界标识拒绝和临时行清理。未访问真实集群。配置及协议参考见[部署手册](agent.md#milvus-临时集合)。
- 模型、训练和健康探针使用本机受控 HTTP 服务。覆盖 SSE 增量、JSON 回退、超时、取消、响应上限、令牌回显、训练受理编号、主备切换与用量计费。主路返回 503 后备用服务返回 8 个输入、6 个输出 Token，按每千 Token 2 元计算为 0.028 元。此处只验证接口与算术，未产生真实模型账单。

## 本机性能与评估样本

运行 [runtime-benchmark.ts](../../scripts/runtime-benchmark.ts)，使用一份固定生成的 48,353 字符正文，生成 415 个切片，序列化索引 1,272,497 字节。该次建索引 95.21 ms。两种问题交替，预热 5 次后测量 50 次混合检索，P50 为 1.95 ms，P95 为 3.84 ms。数据只包含本机 Node 进程内算法时间，不含浏览器、文件解析、数据库提交、网络和模型。不同机器和输入会改变结果。

独立执行 PRJ-01 自带的两条金标问题，默认混合检索、重排和 K = 3。该次均值为 Recall 1.000、Precision 0.333、MRR 1.000、NDCG 1.000、原文支持率 1.000、参考答案关键词 F1 0.602、Context Precision 1.000、Context Recall 1.000，检索均值 0.191 ms。每题只有一个参考切片，Precision 的分母固定为 3。原文支持率统计摘录句是否包含在对应切片中，关键词 F1 计算参考答案与摘录关键词重合度。这两个代理指标无法判断真实生成模型的事实正确率。小样本仅用于回归。

## 复现

在仓库根目录使用 PowerShell。首次安装项目依赖用 npm.cmd ci。以下脚本不会使用网站现有数据库。MySQL 和 Redis 专项需要本机安装对应程序，并在 PATH 中能找到 mysqld.exe、redis-server.exe。

~~~powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test:runtime
npm.cmd run test:projects
npm.cmd run test:engines
npm.cmd run test:compare
node --import tsx scripts/runtime-benchmark.ts
node --import tsx scripts/runtime-mysql.ts
node --import tsx scripts/runtime-redis.ts
~~~

网站验收仅对一次性预览库执行。在独立终端启动空白预览数据库，选用全新数据目录。下列示例假设 55439 和 3100 未占用。db:seed 用于空白测试库，已有业务库请勿执行。

~~~powershell
node_modules/.bin/pglite-server.cmd --db=.tmp-check/new-preview --host=127.0.0.1 --port=55439 --max-connections=20
~~~

第二个终端连接该空白测试库并启动网站。仓库 drizzle.config.json 指向另一个端口，所以在建表命令中显式指定测试 URL，避免修改已有库。生产构建可在同样的 DATABASE_URL 下运行 npm.cmd run build。

~~~powershell
$env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55439/postgres"
node_modules/.bin/drizzle-kit.cmd push --dialect=postgresql --schema=./src/db/schema.ts --url="$env:DATABASE_URL"
npm.cmd run db:seed
node_modules/.bin/next.cmd dev -H 127.0.0.1 -p 3100
~~~

第三个终端执行浏览器脚本。真实模式测试会创建两名预览用户并独占本机 8110。测试截图默认不覆盖，确需更新时再设置 NEXUS_TEST_SCREENSHOTS 为 1。

~~~powershell
npm.cmd install --prefix .tmp-check --no-save playwright-core@1.66.1
$env:NODE_PATH=(Resolve-Path .tmp-check/node_modules).Path
$env:NEXUS_TEST_REGISTRATION="1"
node scripts/runtime-browser.cjs
node scripts/runtime-products.cjs
node scripts/runtime-design.cjs
~~~

## 尚未验证

未在 Docker、远程 TLS 数据库或真实 Milvus、外部大模型、GPU 训练集群运行。MinIO 与 Langfuse 只提供就绪探针。未验证离线冷启动、Firefox、Safari、真实移动设备或高并发长时间压测。Edge 与 Chrome 均为 Chromium 系浏览器。结果不代表生产 SLA。
