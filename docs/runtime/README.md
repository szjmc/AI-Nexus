# AI Nexus 企业项目实战使用手册

从 [项目实战](http://127.0.0.1:3100/projects) 选择项目，打开「产品体验」。默认进入 Demo，访客也能运行全部六个项目。若本机使用其他端口，请相应替换链接中的来源。

- [改造前审计与迁移计划](audit.md)
- [自托管部署及 HTTP 协议](agent.md)
- [可复现实验与测试报告](verification.md)

## 一次完整练习

1. 在[知识库产品](http://127.0.0.1:3100/projects/enterprise-knowledge-rag?view=product)提问「差旅报销期限」。打开命中来源，核对原文。选择「检索调试」，用相同问题切换词法、稠密、混合和重排，比较排名变化。
2. 上传一份脱敏文档，选择切片大小和重叠量，点击「上传并索引」。检查右侧执行记录，打开切片查看原文位置。支持有文字层的 PDF、DOCX、Markdown 和 UTF-8 TXT。旧版 DOC 需要先转成 DOCX。扫描件需要 OCR。重新解析针对已提取的正文，再次选文件可提交新版本。
3. 用研发部读者和财务部评估员分别检索「薪酬复核」，观察部门过滤。切回管理员，在「RAG 评估」运行标注集。点击指标查看公式和逐题结果。
4. 打开「业务设计 → 实操流程」，选择环节可查看实际提交记录。进入「技术设计 → 运行架构」，核对当前执行模块和快照集合大小。「工程实现 → 运行时代码」读取项目源码。「命令调试」可以修改 JSON 并提交到当前环境。新增记录前会要求确认。
5. 「测试与运维 → 运行监控」支持 SQLite 查询最近 100 次成功提交，还能查看 P50 / P95、最近检查时间和当前会话的失败记录。打开「学习与面试」，选一条实操证据追加到笔记，再保存任务。完成度采用学习者自评。执行命令本身不会直接完成任务。
6. 在「数据与记录」导出快照、下载当前项目的数据集模板或导入一批新增业务记录。清空项目与恢复教学数据均需确认。清空会保留必要的内置角色、基础设置和工具定义。两项操作都保留学习进度。

[实操流程截图](screens/workflow.png) · [运行架构截图](screens/architecture.png) · [命令回执截图](screens/debug.png) · [关联实操证据截图](screens/progress.png)

## 其他项目如何上手

|项目|可以逐步验证的动作|如何判断结果|
|---|---|---|
|[人才管理](http://127.0.0.1:3100/projects/ai-talent-management?view=product)|解析脱敏简历，匹配岗位，录入测评，再推进面试、意向与入职。切换身份执行智能问数。|技能覆盖占 70 分，达到要求的经历最多贡献 30 分。查看技能证据、去重后的月份、SQL 参数和执行行。受控模板限制可用问题。人事决策由人复核。|
|[运营工单](http://127.0.0.1:3100/projects/smart-ops-digital-employee?view=product)|创建默认工单，分派并执行。切到主管批准，再验收。|写操作进入待审批，批准后设备台账的重启次数增加。可替换本地技能绑定。执行器使用 MCP 风格的工具名和参数，范围限于项目内的设备与手册。|
|[电商决策](http://127.0.0.1:3100/projects/cross-border-ecommerce-ai?view=product)|调整售价、汇率和履约费用，比较 FBA 与 FBM。保存参数，复核风险，提交补货、批准、确认入库。|利润逐项折算到美分。最近 7 天按从旧到新递增权重预测日销量。目标库存覆盖交期、安全天数和 7 天，扣除现有与在途后考虑最低订量。风险词表仅用于教学筛查，无实时采集和实际下单。|
|[微调平台](http://127.0.0.1:3100/projects/vertical-llm-finetuning-platform?view=product)|导入 JSON 或 JSONL，核对去重与切分，选择 LoRA 或 QLoRA，逐轮演练，再运行检索基线或导入预测。|演练计算批次和状态，不产生模型权重。比较相同验证集的完全匹配和字符 F1。自托管提交只保存远端任务编号，训练进度与产物在训练平台查看。|
|[推理网关](http://127.0.0.1:3100/projects/enterprise-inference-gateway?view=product)|向 local-a 注入故障，指定它作为首选发送请求。再将每分钟请求限制改为 1，在窗口内重试。撤销虚拟 Key 后重试。|查看 local-b 接替、429 限流、401 拒绝和延迟分位。虚拟 Key 仅为项目客户端 ID。默认回显截断后的原文，实际请求自有模型须注册远程副本并选择自有推理服务。|

## 数据留在哪里

Demo 保存在当前浏览器和站点来源下。更换域名、端口、浏览器或网站账号都会改变可见数据。清除站点数据或结束无痕会话可能丢失记录。共享电脑请只用合成资料。快照包含本项目全文、教学身份、历史和结果，导出后应单独保管。导出的快照用于查看与复盘。导入入口接收新增操作模板，不能将任意快照直接覆盖回系统。

登录后在[运行环境管理](http://127.0.0.1:3100/projects/runtime)保存多个环境、设置默认选项、测试连接。依照[部署手册](agent.md)启动 Agent。只有近期开启的网页会话持有 Real 访问凭证，刷新后回到 Demo。切换环境将销毁上一环境的产品界面，未提交的草稿会丢失。先等待提交完成，再切换。删除连接不会删除自托管数据。浏览器直连 Agent，网站服务继续负责课程和登录。

业务角色用于学习资源访问规则。Agent 使用凭证对应的主体、项目列表、写权限与有效期控制整份项目快照。在不同网站账号下使用同一 Agent 主体会读到同一份远程数据。不应将具有同一主体的不同教学角色用作实际企业用户的隔离边界。

## 运行架构和目录

~~~mermaid
flowchart TD
  Web[项目工作区] --> Context[RuntimeProvider + Manager]
  Context --> Demo[Demo 适配器]
  Context --> Real[Real 适配器]
  Demo --> Queue[IndexedDB 任务与快照]
  Demo --> Worker[Web Worker]
  Real -->|Bearer / JSON / SSE| Agent[用户的 Node Agent]
  Worker --> Registry[共享 Registry.dispatch]
  Agent --> Registry
  Registry --> Business[六个独立业务模块]
  Business --> SQL[SQLite WASM 受控查询]
  Agent --> Store[SQLite / PostgreSQL / MySQL]
  Agent --> Services[可选 Redis / Milvus / 模型与训练服务]
~~~

图中的 Registry 和 SQL 为同一套源码，在两端分别执行。Demo 预加载资源后可离线进行已加载项目的核心操作。首次打开、整体刷新、切换未加载页面和读取工程源码仍可能需要网站网络。平台中原有 FastAPI 参考工程、架构课程、Mock 调试和独立 SQL 实验均保留，课程指标和状态机演练与当前产品运行结果分开。

|代码位置|职责|
|---|---|
|[core.ts](../../src/runtime/core.ts)、[registry.ts](../../src/runtime/registry.ts)|Manager 控制并发、取消与响应校验。Registry 绑定项目，校验命令，在快照副本上运行，成功后递增版本。|
|[demo.ts](../../src/runtime/demo.ts)、[demo.worker.ts](../../src/runtime/demo.worker.ts)、[storage.ts](../../src/runtime/storage.ts)|单项目单待办队列、Worker 及 IndexedDB 事务。中断后可在下次打开时恢复或丢弃待办。|
|[files.ts](../../src/runtime/files.ts)、[search.ts](../../src/runtime/search.ts)、[sql.ts](../../src/runtime/sql.ts)|文件检查与解析、128 维特征、词频索引、BM25、RRF、重排、证据提取、评估与受控查询。|
|[real.ts](../../src/runtime/real.ts)、[agent](../../agent)|远程协议、鉴权、超时、身份范围、并发控制、事务存储、审计、上游接口。|
|[公共运行时组件](../../src/components/runtime)|环境选择、数据控制台、运行记录、三栏布局、导入器、数据表、业务流程、源码和命令调试。|

### 数据库设计

|介质与键|数据结构与约束|
|---|---|
|IndexedDB nexus-runtime v1，vault，demo:1:{owner}:{code}|owner 为 guest 或 user:{网站用户编号}。保存 snapshot 与可选 pending。入队比较版本并拒绝重复任务，完成时比对任务 UUID 后把结果与待办一并提交。|
|vault，profiles:{owner}|profiles 数组保存环境编号、名称与地址，favorite 为默认选择，events 保存配置与连接记录。令牌仅在内存。|
|vault，{owner}:learning:{slug}|任务标题映射到状态、笔记、提交链接和更新时间。供访客与本地回退使用。登录后的正常课程进度沿用网站 project_progress 的用户和任务关联。|
|Agent，nexus_snapshot|subject 和 project 为复合主键，version 为递增整数，body 为序列化快照。SQLite / PostgreSQL 见 [store.ts](../../agent/store.ts)，MySQL InnoDB 见 [mysql.ts](../../agent/mysql.ts)。|
|Agent，nexus_events|at 为 Unix 毫秒并建索引，另存 subject、project、operation、status。成功写入与审计同事务，失败单独审计。清空实验项目不会清除服务端审计表。|
|内存 SQLite，records|按查询创建只读投影，运行记录提供 id、at、type、ms。人才问数用已经过角色和部门过滤的业务行。只接受受控 SELECT 语法。|

快照包含 code、version、data、history 和可选 rows。history 每项包括 id、at、type、ms、notes。单项目快照和单命令限制 12 MiB，历史保留 100 次成功提交。Demo 命令上限 60 秒。单次文件 10 MiB，文本按 64 KiB 增量解码，PDF 最多 300 页，DOCX 解压内容预检 40 MiB。单篇知识正文最多 18 万字符与 1600 段。超过限制可分文件处理、增大切片或清理历史文档。

### 数据关联和命令索引

下表为快照 data 中的对象关系。代码链接中的输入解析和状态机是当前命令的实现。命令封装、错误码、鉴权和流式响应见 [Agent HTTP 协议](agent.md#4-http-协议-v1)。

|模块|实体关联|命令|
|---|---|---|
|[PRJ-01](../../src/runtime/rag.ts)|用户与知识库按租户、部门关联。文档通过 libraryId 归库，历史版本与切片有独立标识。会话归用户，回答和金标引用切片。|identity、member、library、access、upload、reparse、toggle、remove、retrieve、ask、feedback、golden、evaluate|
|[PRJ-02](../../src/runtime/talent.ts)|人才、岗位由申请关联。申请包含阶段轨迹与测评，课程归属人才。|identity、resume、profile、job、vacancy、match、assess、advance、course、complete、analytics|
|[PRJ-03](../../src/runtime/ops.ts)|工单关联设备、处理人和技能，内含状态轨迹。手册供知识技能检索。|role、manual、help、register、ticket、assign、execute、approve、reject、close|
|[PRJ-04](../../src/runtime/commerce.ts)|商品以 SKU 标识，含测算、报价、风险和销量。补货单指向 SKU。|import、save、edit、quote、adopt、review、plan、approve、reject、receive|
|[PRJ-05](../../src/runtime/tuning.ts)|数据集持有独立训练与验证样本，任务和报告关联数据集版本。|dataset、simulate、submit、step、stop、baseline、evaluate|
|[PRJ-06](../../src/runtime/gateway.ts)|模型维护费率和熔断状态。虚拟客户端关联用量窗口。保留最近 250 条调用回执与累计统计。|model、configure、key、revoke、policy、request|

共享命令 $dataset 接收 items，逐项执行每个项目允许的新增命令，范围为 1 至 25 项。失败时整批不提交。[项目模板](../../src/runtime/datasets.ts)给出了六个可操作示例。$history 接收 sql，返回 rows。$clear 和 $reset 分别清空业务数据、恢复教学样本，二者均递增版本并重建本次历史。只有具备写权限的主体可以提交命令，包括会写入查询记录的 $history。

扩展项目时先在 core 的 codes 和 registry 加入编号与业务模块。提供 seed 和 apply，新增导入白名单和模板，接入 Product 映射、流程与源码白名单。按本项目的模板回滚、持久化、权限和浏览器测试补充用例。无需复制 Demo 或单独创建 Real 连接。
