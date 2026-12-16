# AI Nexus — 系统架构、数据库 ER、API 与运维说明

## 1. 总体架构与模块依赖

AI Nexus 采用**模块化单体（Modular Monolith）**全栈架构，基于 Next.js App Router + React 19 + TypeScript + Tailwind CSS + PostgreSQL + Drizzle ORM，避免初期过度微服务化：

- **展现层 (`src/app/**`, `src/components/**`)**：
  - 统一深浅色双主题（CSS 变量 + `localStorage` 防闪烁初始化脚本）
  - 10 大一级导航 + `⌘K` 全局检索 + 上下文感知 AI 学习助手抽屉 + CMS 后台
  - KaTeX 数学公式排版、React Flow 工作流画布、Monaco Editor 在线 IDE、Recharts 能力雷达与微调曲线
- **交互算法引擎层 (`src/lib/engines/**`)**：
  - `transformer-engine.ts`：教学微型 Transformer (`d_model=8`) 真实矩阵前向传播与核采样
  - `vector-engine.ts`：双语语义子空间哈希 Embedding、真实协方差幂迭代 PCA (2D/3D) 与 HNSW 分层贪心搜索
  - `rag-engine.ts`：13 阶段 RAG 流水线（5 种切片策略、BM25、Dense、RRF/Weighted、Rerank、引用校验、A/B 对比）
  - `workflow-engine.ts`：17 类节点 DAG 执行引擎、Checkpoint 人工审批暂停恢复与 LangGraph Python 代码生成
  - `finetune-engine.ts`：Full FT / LoRA / QLoRA 精确参数与显存分解 + 教学模拟 Loss/LR 曲线 + YAML 生成
  - `inference-engine.ts`：KV Cache 精确计算、MHA/GQA/MQA/MLA 对比、Continuous Batching、PagedAttention 与部署配置生成
  - `ml-engine.ts`：浏览器端真实 MLP 反向传播、K-Means 聚类与 SGD/Momentum/AdamW 优化器赛跑
- **服务与安全层 (`src/app/api/**`, `src/lib/auth.ts`, `src/lib/crypto.ts`)**：
  - 密码 `scrypt` 随机盐哈希 + 数据库持久化 `HttpOnly/SameSite=Lax` Session
  - RBAC（`admin` / `editor` / `learner`）与 `audit_logs` 审计追踪
  - 用户外部模型 API Key 经 `AES-256-GCM` 服务端加密存储，前端仅显示掩码
  - Zod 参数严格校验、Drizzle ORM 参数化查询防 SQL 注入、安全 URL 过滤防 XSS
  - 代码实验室使用浏览器端 **Pyodide WASM** / 客户端解析器隔离执行，**严禁在主服务器进程无隔离执行用户代码**

## 2. 数据库核心 ER 概览（共 40 张表，定义于 `src/db/schema.ts`）

```mermaid
erDiagram
  roles ||--o{ users : has
  users ||--o{ sessions : owns
  knowledge_domains ||--o{ knowledge_topics : contains
  knowledge_topics ||--o{ knowledge_nodes : contains
  knowledge_nodes ||--o{ knowledge_versions : versioned_by
  knowledge_nodes ||--o{ knowledge_sources : cites
  knowledge_nodes ||--o{ knowledge_chunks : indexed_as
  knowledge_nodes ||--o{ knowledge_relations : connects
  experiments ||--o{ experiment_runs : logs
  experiment_runs ||--o{ experiment_steps : contains
  workflows ||--o{ workflow_runs : executes
  learning_paths ||--o{ learning_path_nodes : maps
  users ||--o{ mastery_records : tracks
  users ||--o{ learning_records : records
  projects ||--o{ project_tasks : breaks_into
  users ||--o{ project_progress : updates
  question_bank ||--o{ assessment_records : graded_in
  users ||--o{ interview_sessions : takes
  users ||--o{ chat_sessions : chats
  chat_sessions ||--o{ chat_messages : contains
```

## 3. 核心 API 接口清单

| 模块 | 方法与路径 | 说明 |
|---|---|---|
| 健康检查 | `GET /api/health` | 校验 PostgreSQL 连通性 |
| 认证 | `POST /api/auth/register`, `login`, `logout`, `GET /me` | 注册、登录、注销与当前会话 |
| 首页 | `GET /api/dashboard` | 全景图、雷达、待复习、最近学习与统计 |
| 搜索 | `GET /api/search?q=` | 中英文、缩写扩展与语义全局检索 |
| 知识库/CMS | `GET/POST /api/knowledge`, `GET/PATCH/DELETE /api/knowledge/[slug]`, `POST .../rollback` | 知识查询、发布、版本快照与回滚 |
| 图谱 | `GET/POST /api/graph` | 节点、9 类关系边与学习路径映射 |
| 实验 | `GET/POST /api/experiments/runs` | 持久化实验参数、步骤与指标 |
| 工作流 | `GET/POST /api/workflows`, `POST /execute`, `POST /runs/[id]/approve` | 模板/保存、执行与人工审批恢复 |
| 代码实验室 | `GET /api/code/templates`, `GET/POST /api/code/executions` | 模板与客户端沙箱执行日志 |
| 选型/路线/项目 | `GET /api/compare`, `GET /api/paths`, `GET /api/projects`, `GET /api/projects/[slug]`, `POST /api/projects/progress` | 18 组选型、9 条路线、6 大项目与任务进度 |
| 面试/助手/个人 | `GET/POST /api/interview`, `GET/POST /api/assistant`, `GET/POST /api/profile`, `GET /api/admin/audit` | 测验/错题、RAG 助手、笔记/收藏/密钥与审计 |

## 4. 本地初始化与部署

```bash
# 1. 启动 PostgreSQL
docker compose up -d postgres

# 2. 推送 Drizzle Schema 并初始化种子数据（幂等）
npx drizzle-kit push --force
npx tsx src/db/seed.ts

# 3. 校验与构建
npx next typegen && npm exec tsc -- --noEmit && npm run build
npm run start
```

预置演示账号：
- 学习者：`demo@ainexus.dev` / `Demo1234!`
- 管理员（可访问 `/admin` CMS）：`admin@ainexus.dev` / `Admin123!`

## 5. 知识内容管理 SOP 与后续扩展计划

- **生产流程**：资料采集（官方文档/arXiv/GitHub）→ 结构化 7 章节编写 → 版本与事实核验 → 代码验证 → CMS 草稿审核 → 发布并自动增量重建 `knowledge_chunks`。
- **后续演进**：接入 `pgvector` 原生 HNSW 列 + 真实 `bge-m3` 服务；对接独立 Docker/gVisor Python 沙箱服务与 GPU 异步训练队列（LLaMA-Factory / Ray）。
