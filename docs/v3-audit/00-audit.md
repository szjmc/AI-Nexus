# AI Nexus V3.0 重构前置审计

> 审计日期：2026-12-23
> 分支：`arena/b51f033d-ai-nexus`（基于 `main` 提交 `882e566`）
> 审计范围：源码、路由、页面、组件、数据结构、业务逻辑、Mock/Real Runtime、API、模型注册中心、学习记录系统。
> 审计原则：保留已有真实可用的算法、计算器、业务逻辑、实验数据、项目源码与技术内容；优先重构交互层、教学层与模块组织方式，禁止未检查就新建重复系统。

---

## 1. 现有功能清单

| 模块 | 说明 | 真实度 |
| --- | --- | --- |
| 知识库 / 知识探索 | 知识点详情页（结构化内容：基础认知、原理公式、可视化、三层代码、工程实践、面试考核、关联来源），支持阅读进度、收藏、笔记、版本、来源引用 | 高（内容来自 DB + 结构化 JSON） |
| 知识图谱 | 全局图谱、按领域/专题查看、节点预览、阅读视图、关系高亮 | 高 |
| 原理实验室 | Transformer / RAG / 向量 / 机器学习 / 微调 / 推理 / 工作流 共 7 个实验室 | 高（含真实浏览器算法引擎） |
| 代码实验室 | Monaco 编辑器 + 隔离执行（QuickJS / sql.js），单元测试与日志 | 中高 |
| 技术选型 | 场景驱动决策工作台（decision-configurator + technology-decision-lab + comparison-matrix） | 高（规则 + 兼容矩阵） |
| 项目实战 | 项目工作室（产品体验 / 开发 / 故障演练 / 交付），Mock 业务系统（commerce/rag/ops/gateway/talent），真实源码与 SQL | 高 |
| 能力训练 / 面试 | 单题沉浸式训练、规则评分、面试追问树、本地学习日志 | 高 |
| 模型注册中心 | 模型目录、架构识别、参数量计算、版本、兼容性 | 高 |
| 职业学习路线 | 路线图谱、阶段、节点进度 | 中 |
| 学习中心 / 我的 | 学习记录、能力画像、项目档案、实验记录、笔记、收藏、错题、面试报告、设置 | 中高 |
| AI 学习助手 | RAG 检索 + 引用来源，多讲解深度与互动模式 | 高 |
| 运行环境管理 | Demo / Real Runtime，连接测试、健康探测 | 中 |
| 审计 / 管理 | 管理员审计面板 | 高 |

---

## 2. 页面与路由清单

**一级页面（app）**
- `/` 首页（营销式，待重构为学习工作台）
- `/knowledge` 知识库索引、`/knowledge/[slug]` 知识点详情、`/knowledge/domain/[slug]` 领域页
- `/graph` 知识图谱
- `/labs` 实验室索引 + `/labs/{transformer,rag,vector,ml,finetune,inference,workflow}`
- `/code` 代码实验室、`/compare` 技术选型 + `/compare/[slug]` 对比详情
- `/projects` 项目索引、`/projects/[slug]` 项目工作室、`/projects/runtime` 运行环境
- `/interview` 能力训练 / 模拟面试
- `/paths` 职业学习路线
- `/profile` 学习中心、`/profile/settings` 运行环境设置
- `/admin` 管理审计

**API 路由（app/api）**
- `auth/{login,logout,me,register}`、`assistant`、`dashboard`、`search`、`graph`、`health`
- `knowledge`、`knowledge/[slug]`（含 `rollback`）、`knowledge/evidence`、`knowledge/visualizations`
- `experiments/runs`、`mastery`、`paths`、`compare`、`interview`
- `code/{templates,executions}`、`projects`、`projects/[slug]`、`projects/{mock,progress,runtime-source,sql-worker}`
- `workflows`、`workflows/execute`、`workflows/runs/[id]`（含 `approve`）、`admin/audit`

**运行时代码（agent/、src/runtime/、src/lib/engines/）**
- 真实算法引擎：rag / transformer / vector / ml / finetune / inference / workflow / knowledge-preview / knowledge-graph
- 运行时存储与隔离执行：QuickJS、sql.js、Monaco worker

---

## 3. 可复用组件清单

`src/components/ui.tsx` 已是较完整的设计系统基础：
`Badge`、`Button`、`Input`、`SearchBox`、`Tabs`、`Breadcrumb`、`Alert`、`Progress`、`EmptyState`、`LoadingState`、`CardSection`。

其他高复用组件：
- `assistant-drawer`、`auth-modal`、`global-search`（全局搜索 + ⌘K）
- `knowledge/*`：portal / directory / graph-explorer / graph-workbench / quick-lab / micro-diagram / domain-visual
- `compare/*`：decision-configurator / technology-decision-lab / comparison-matrix / comparison-detail / compare-studio
- `projects/*`：context / preview / practice / engineering / training / maps / tools / evidence-tools / sql / runtime.worker
- `runtime/*`：product / commerce / rag / ops / gateway / console / design / environment / talent / tuning / shared
- `models/model-picker`、`local-monaco-editor`、`math-text`、`code-block`、`node-inline-visualizer`

---

## 4. 重复功能清单（需收敛）

1. **"卡片网格 + 标签" 列表模式**在首页、知识库、实验室、项目、路线多处重复，缺少主次与渐进披露。→ 统一为「章节式目录 + 渐进披露」与「工作流驱动」两种模板。
2. **图谱渲染**：`knowledge-graph-explorer`、`knowledge-graph-workbench`、`knowledge-graph-reading-view`、`knowledge-graph-directory` 四套图谱组件并存。→ 收敛为「探索态 / 阅读态」两种模式，共享节点与关系数据层。
3. **对比/选型矩阵**：`comparison-matrix` 与 `comparison-detail` 与 `compare-studio` 功能重叠。→ 选型作为工程空间的二级能力，复用 decision-lab。
4. **产品 Mock 运行时**：`runtime/commerce`、`runtime/rag`、`runtime/ops`、`runtime/gateway`、`runtime/talent` 各自实现产品壳。→ 抽象为统一的「企业产品体验空间」运行时（状态机 + 角色 + 业务流）。
5. **空/加载态**：各页自行实现 spinner 与空态。→ 统一复用 `ui.tsx` 的 `EmptyState` / `LoadingState`，并补齐 §26 全部状态。

---

## 5. 空壳功能清单（需标记或补全）

- `knowledge-graph-directory` 偏展示，缺少「从节点进入课程/实验」的强闭环（部分已通过 labRoute 打通）。
- `profile/settings` 的 Real Runtime 连接测试依赖用户自有服务，平台不代理（符合 §23），需在 UI 明确标记"待用户配置"。
- 部分实验室「工程模式」参数默认全量展示，对初学者不友好（需按 §9 默认引导模式）。
- `/admin` 仅审计视图，无内容成熟度（草稿/待审核/已验证/已过时）流转 UI（§28 治理待补）。

---

## 6. 用户学习流程问题

1. 首页是营销式罗列，登录后没有"继续上次学习 / 今日计划 / 下一步动作"的明确引导（§6）。
2. 知识 → 实验 → 代码 → 项目 → 面试之间缺少统一 Content Graph 跳转入口，用户需手动回退导航（§24）。
3. 缺少"学习目标 → 计划 → 执行 → 验证 → 复盘"的显性闭环（§02 学习闭环）。
4. 学习记录以"点击事件"为主，掌握度与"可验证证据"的映射在部分页面不够显性（§21）。
5. AI 助手虽有上下文，但页面未显式声明"当前页/知识点/实验参数"能力边界（§22）。

---

## 7. 页面信息密度问题

- 首页一次性堆叠大量统计、领域全景、图谱、热门、路线，违背 §4.2 渐进披露。
- 实验室"工程模式"默认全量参数，初学者淹没（§9）。
- 知识详情 TOC 固定 7 节，部分轻量知识点无需全量展开。

---

## 8. 数据与功能真实性问题

- 算法与计算：绝大部分轻量实验使用浏览器真实计算（`src/lib/engines/*`），真实度高；训练/推理/大规模检索交由用户 Real Runtime（符合 §10/§23）。
- 风险点：面试评分目前以规则树为主（标注为"规则模式"），须明确区分"规则评分"与"真实 LLM 评价"，不得冒充（§18）。
- 技术选型推荐基于已验证规则 + 兼容矩阵，属"可解释推荐"，非虚构（§15）。

---

## 9. 模块关联问题（Content Graph）

现有 `RELATION_META`（prerequisite / next / component / evolution / alternative / comparison / framework / application / dependency）已覆盖 §24 的关联关系类型。缺口：
- 缺少稳定的全局 ID 关联层将 Knowledge / Course / Experiment / CodeLab / Model / Technology / Project / Requirement / Task / Assessment / InterviewQuestion / LearningPath 统一串联。
- 知识页 → 实验/代码/项目 已有 `labRoute`，但反向（项目任务 → 关联知识课程）仅在部分页面存在。
- 掌握度（`masteryRecords`）与学习证据（`learningRecords` / `LearningJournal`）尚未形成统一 `LearningEvidence` 视图（§21）。

---

## 10. 重构优先级

| 优先级 | 任务 | 对应验收 |
| --- | --- | --- |
| P0 | 信息架构：6 大学习空间 + 二级功能 + 旧路由重定向 | §5 |
| P0 | 学习首页改造为学习者工作台（登录前价值 + 登录后下一步行动） | §6 / 验收 1,2,15 |
| P1 | 统一设计系统（阅读宽度、主次、状态体系、组件规范） | §25 / §26 |
| P1 | AI 导师上下文感知（页面级能力 + 快捷动作） | §22 / 验收 11 |
| P1 | Content Graph 双向跳转（知识↔实验↔代码↔项目↔面试） | §24 / 验收 13,14 |
| P2 | 实验室三模式（引导/自由/工程）默认引导，参数渐进披露 | §9 / 验收 5 |
| P2 | 能力训练统一入口（沉浸式单题，非长列表） | §17 / 验收 10 |
| P2 | 学习证据统一模型 + 掌握度可解释 | §21 / 验收 12 |
| P3 | 工程实战四工作空间贯通（产品/开发/故障/交付） | §12-15 / 验收 7,8,9 |
| P3 | 内容成熟度治理 + 空壳标记 | §28 |

---

## 11. 数据迁移方案

1. **路由迁移**：旧的 7 个一级入口中，`/knowledge`、`/labs`、`/projects`、`/profile` 保留为 4 个学习空间；新增 `/`（工作台）、`/train`（能力训练）。`/graph`、`/compare`、`/code`、`/interview`、`/paths` 作为对应空间的**二级功能**保留，并在 `next.config.ts` 增加 `redirects()` 兼容任何未来调整；现有深链接全部保留，不删除页面。
2. **数据结构迁移**：`masteryRecords` 已含 6 级掌握度（未学习→能够独立讲解），与 §21 一致，无需改 schema；新增统一 `LearningEvidence` 视图层（聚合 `learningRecords` + `experimentRuns` + `assessmentRecords` + `LearningJournal`），不破坏现有表。
3. **内容成熟度**：在 `knowledgeNodes.status` 基础上增加成熟度标签（草稿/待审核/已验证/已过时/待更新），由 `isOutdated` / `techVersion` 派生展示，无需立即改表。
4. **本地优先**：现有 IndexedDB / `LearningJournal` 学习记录与登录用户按需同步机制保留（§23 Demo Runtime）。
5. **零破坏性**：所有改动以"新增/增强"为主，旧页面与功能不删除、不静默失效；完成一次完整学习闭环（知识→实验→代码→项目→面试→记录）作为迁移验收。

---

## 12. 本阶段交付（Phase 1 + Phase 2 起点）

- `docs/v3-audit/00-audit.md`：本审计。
- `src/components/top-nav.tsx` + `next.config.ts`：6 大学习空间导航 + 二级功能 + 旧路由兼容。
- `src/app/page.tsx`：学习者工作台（登录前价值主张 / 登录后下一步行动），基于真实 `/api/dashboard`。
- `src/components/assistant-drawer.tsx`：页面级上下文感知快捷动作（§22）。
- `src/app/train/page.tsx`：能力训练统一入口（沉浸式单题，链接既有训练与面试）。
- 设计令牌补充（`globals.css`）：阅读宽度、主次层级、状态体系。
