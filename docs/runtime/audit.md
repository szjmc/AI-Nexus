# 双运行模式改造前审计（Phase 1）

1. 平台为 Next App Router 单体，AppProviders 注入账号/主题，项目页按 slug 取数据，Studio + Evidence + SqlSession 三种上下文。自托管 Python 为独立教学样例。
2. 目录核查共 151 个 src 文件。app 含首页、知识、图谱、选型、代码、labs、projects、profile、admin 和 API；components/projects 有工作区、地图、工具、训练和 Worker；db 有 schema、seed 与补充任务；lib/engines 有算法；reference/rag 与 public/studio 分别存放源工程与导出包。
3. Next 16.4、React 19、TS strict、Tailwind 4、Drizzle PG、sql.js、QuickJS、React Flow、Monaco、Zod、PDF.js 和 Mammoth。Node 24.22 可用 node:sqlite，Python 3.10 已安装，Docker 不可用。
4. 本机 /api/projects 核实六个项目共 49 任务。projects.specJson 提供课程，project_tasks 与 project_progress 用 userId+taskId 持久化。SQL Worker 可执行真实 SQL，JS 在隔离 VM 内执行。labs/rag 有切块、检索，PRJ-01 有按用户授权的会话实验以及本机 FastAPI 演示。
5. 原项目架构、源码、目标指标、Compose 和面试参考均属课程。部署启动是状态机。02–06 缺持久产品工作区。
6. mock 路由及夹具、Evidence 组件本地会话、固定 8100 联调、SQL 内存库和 labs 各自管理运行状态。旧回答按字符排序，上传只接收文本。旧 API Token 入口不受全局登录与环境控制。
7. 重构项目入口、状态、执行路径、凭证和任务证据。保留平台导航、项目课程、Python 样例与独立 SQL/算法实验，明确边界。避免 React 面板隐藏后残留上一环境。
8. 统一以项目命令、版本快照、事件、执行服务为边界，注册表选择业务模块。Demo 由浏览器 Worker 执行，IndexedDB 事务提交。Real 由浏览器直连自托管 Agent，复用纯业务模块，凭证只进内存，服务端按主体隔离。平台无任意 URL 代理。
9. 先独立验证 Core，再做浏览器持久化和离线计算、服务端接入、PRJ-01 双模式验证、抽取公共服务，随后按项目顺序接入 02–06。运行数据不写旧课程表。应用自身离线与已加载后的离线操作分别验收。
10. 风险包含大文件、配额、跨标签覆盖、取消后迟到结果、导入污染、令牌泄漏、跨来源、明文内网、错误身份切换、开发模式资源延迟加载、示例与真实推理混淆。通过限额、版本校验、白名单、超时、重置边界、隔离测试和来源标签逐项处理。
