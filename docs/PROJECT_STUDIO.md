# 企业项目实战 V2

## 启动和升级

沿用项目原有 Next.js、PostgreSQL 和登录配置。安装锁定的依赖后，确认 DATABASE_URL 指向预期数据库。

- 已有六个项目和学习记录的数据库，执行 `npm run db:upgrade-projects`。命令在事务中锁定任务表并按项目补齐缺少的阶段，重复执行不会再插入同一阶段。无需清空数据或重新灌入种子。原任务 ID、状态、提交链接、笔记保持不变。新增任务会改变完成比例的分母。
- 空库沿用原有建表流程后执行 `npm run db:seed`。种子脚本已包含阶段补齐。
- 执行 `npm run dev`，打开 /projects。生产构建使用 `npm run build` 和 `npm run start`。
- 执行 `npm run test:projects` 检查六个项目的 Schema、关联引用、示例查询、任务阶段与故障练习。

## 数据与运行边界

项目编号关联教学配置，项目 ID 和任务 ID 关联个人进度。项目页使用 /projects/{slug}?view=architecture 等地址。视图名称见 src/lib/project-studio.ts 的 sections。已访问的工作区在同一项目内保持挂载。刷新会重置未保存草稿、画布布局、演练状态和内存数据库。最近学习时间来自任务记录更新时间。

- 系统架构来自项目分层数据，组件级教学路径和核心示例在 src/lib/project-examples.ts。路径中的层号、组件号、接口号从 0 开始，指向同一项目内的数组。调整项目排序后需同步检查这些引用。
- src/lib/project-schema.ts 把项目 ER 摘要展开为 SQLite 初始结构，按关系补全缺失表，向量和数组使用文本。浏览器 Worker 中的同一实例供数据库和代码区使用。切勿将练习数据当成正式业务库。
- src/lib/project-fixtures.ts 提供接口样例和故障计算。项目接口通过 /api/projects/mock 校验路径、方法和示例字段后返回固定响应。站内只读 GET 支持当前项目、/api/projects 和 /api/health。调试时只填测试令牌。
- 核心代码原文保留只读。可编辑的 JavaScript 教学版本在浏览器 Worker 中通过 QuickJS 运行，另有 SQL 业务查询。模拟启动、检查和故障演练不操作真实基础设施。
- 个人任务和笔记由 /api/projects/progress 写入登录用户的数据库记录。未登录时进度来自演示账号。面试文字与录音仅在当前浏览器的 IndexedDB 中按项目与账号分开保存，访客共用该浏览器的访客记录。录音需要安全上下文和麦克风权限，语音通过回听自评。文字建议采用关键词规则。

## 添加项目

在项目记录中配置完整 specJson、任务与技术栈。为新编号添加业务查询、职责和关联配置，补充教学 Schema、流程、代码、接口与故障样本。运行上述测试，确认外键、字段、节点索引和模块跳转一致。无需复制页面。
