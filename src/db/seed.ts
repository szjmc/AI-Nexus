import "dotenv/config";
import { addProjectStages } from "./project-stages";
import { db } from "./index";
import {
  roles,
  permissions,
  rolePermissions,
  users,
  knowledgeDomains,
  knowledgeTopics,
  knowledgeNodes,
  knowledgeRelations,
  knowledgeVersions,
  knowledgeSources,
  knowledgeChunks,
  experiments,
  experimentVersions,
  codeTemplates,
  workflows,
  learningPaths,
  learningPathNodes,
  projects,
  projectTasks,
  techComparisons,
  questionBank,
  masteryRecords,
  learningRecords,
  bookmarks,
  notes,
  projectProgress,
  auditLogs,
} from "./schema";
import { eq, sql } from "drizzle-orm";
import { hashPassword } from "../lib/crypto";
import { computeTextEmbedding } from "../lib/search-utils";
import { DOMAINS_SEED } from "./seed-data/domains";
import { NODES_PART_1 } from "./seed-data/nodes-part1";
import { NODES_PART_2 } from "./seed-data/nodes-part2";
import { NODES_PART_3 } from "./seed-data/nodes-part3";
import { RELATIONS_SEED } from "./seed-data/relations";
import { ALL_COMPARISONS } from "./seed-data/comparisons";
import { PROJECTS_SEED } from "./seed-data/projects";
import {
  LEARNING_PATHS_SEED,
  CODE_TEMPLATES_SEED,
  WORKFLOW_TEMPLATES_SEED,
  EXPERIMENTS_SEED,
} from "./seed-data/extras";

export async function runSeed(force = false) {
  const existingNodes = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(knowledgeNodes);

  if (!force && (existingNodes[0]?.count ?? 0) >= 60) {
    console.log(`[seed] Already seeded (${existingNodes[0].count} knowledge nodes). Skipping.`);
    return;
  }

  console.log("[seed] Starting AI Nexus database seeding...");

  // 1. Roles & Permissions
  const roleDefs = [
    { code: "admin", name: "系统管理员", description: "拥有全平台知识管理、审核、用户与审计权限" },
    { code: "editor", name: "知识编辑", description: "可新增、编辑、发布知识点与维护关系图谱" },
    { code: "learner", name: "学习者", description: "可使用知识库、实验室、面试训练与个人学习中心" },
  ];
  for (const r of roleDefs) {
    await db.insert(roles).values(r).onConflictDoNothing({ target: roles.code });
  }
  const allRoles = await db.select().from(roles);
  const roleMap = new Map(allRoles.map((r) => [r.code, r.id]));

  const permDefs = [
    { code: "knowledge:write", name: "编辑知识点", module: "knowledge" },
    { code: "knowledge:publish", name: "发布/回滚知识点", module: "knowledge" },
    { code: "knowledge:delete", name: "删除知识点", module: "knowledge" },
    { code: "audit:read", name: "查看审计日志", module: "governance" },
    { code: "workflow:run", name: "运行工作流", module: "labs" },
  ];
  for (const p of permDefs) {
    await db.insert(permissions).values(p).onConflictDoNothing({ target: permissions.code });
  }
  const allPerms = await db.select().from(permissions);
  for (const p of allPerms) {
    const adminId = roleMap.get("admin");
    if (adminId) {
      await db.insert(rolePermissions).values({ roleId: adminId, permissionId: p.id }).onConflictDoNothing();
    }
    const editorId = roleMap.get("editor");
    if (editorId && p.module === "knowledge") {
      await db.insert(rolePermissions).values({ roleId: editorId, permissionId: p.id }).onConflictDoNothing();
    }
  }

  // 2. Seed Admin & Demo Learner accounts
  await db
    .insert(users)
    .values([
      {
        email: "admin@ainexus.dev",
        username: "admin",
        displayName: "林架构 (Admin)",
        passwordHash: hashPassword("Admin123!"),
        roleId: roleMap.get("admin")!,
        avatarColor: "#1d4ed8",
        bio: "AI Nexus 平台架构师与知识库维护者",
        targetRole: "AI 系统架构师",
        dailyGoalMinutes: 60,
      },
      {
        email: "demo@ainexus.dev",
        username: "demo_learner",
        displayName: "陈工程师 (Demo)",
        passwordHash: hashPassword("Demo1234!"),
        roleId: roleMap.get("learner")!,
        avatarColor: "#059669",
        bio: "正在冲刺 AI 应用开发与大模型算法核心架构",
        targetRole: "AI 应用开发工程师",
        dailyGoalMinutes: 45,
      },
    ])
    .onConflictDoNothing({ target: users.email });

  const adminUser = (await db.select().from(users).where(eq(users.email, "admin@ainexus.dev")))[0];
  const demoUser = (await db.select().from(users).where(eq(users.email, "demo@ainexus.dev")))[0];

  // 3. Knowledge Domains & Topics
  for (const d of DOMAINS_SEED) {
    await db
      .insert(knowledgeDomains)
      .values({
        slug: d.slug,
        code: d.code,
        name: d.name,
        enName: d.enName,
        description: d.description,
        sortOrder: d.sortOrder,
        icon: d.icon,
        color: d.color,
      })
      .onConflictDoNothing({ target: knowledgeDomains.slug });
  }
  const allDomains = await db.select().from(knowledgeDomains);
  const domainMap = new Map(allDomains.map((d) => [d.slug, d.id]));

  for (const d of DOMAINS_SEED) {
    const domainId = domainMap.get(d.slug)!;
    for (let i = 0; i < d.topics.length; i++) {
      const t = d.topics[i];
      await db
        .insert(knowledgeTopics)
        .values({
          domainId,
          slug: t.slug,
          name: t.name,
          enName: t.enName,
          description: t.description,
          sortOrder: i + 1,
        })
        .onConflictDoNothing({ target: knowledgeTopics.slug });
    }
  }
  const allTopics = await db.select().from(knowledgeTopics);
  const topicMap = new Map(allTopics.map((t) => [t.slug, t.id]));

  // 4. Knowledge Nodes, Versions, Sources & RAG Chunks
  const ALL_NODES = [...NODES_PART_1, ...NODES_PART_2, ...NODES_PART_3];
  console.log(`[seed] Upserting ${ALL_NODES.length} knowledge nodes...`);

  for (const n of ALL_NODES) {
    const domainId = domainMap.get(n.domainSlug);
    const topicId = topicMap.get(n.topicSlug);
    if (!domainId || !topicId) {
      console.warn(`[seed] Missing domain/topic for node ${n.slug}: ${n.domainSlug}/${n.topicSlug}`);
      continue;
    }

    const existing = await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.slug, n.slug)).limit(1);
    let nodeId: number;
    if (existing.length > 0) {
      nodeId = existing[0].id;
    } else {
      const [inserted] = await db
        .insert(knowledgeNodes)
        .values({
          domainId,
          topicId,
          slug: n.slug,
          title: n.title,
          enTitle: n.enTitle,
          aliases: n.aliases,
          summary: n.summary,
          difficulty: n.difficulty,
          estimatedMinutes: n.estimatedMinutes,
          status: "published",
          techVersion: n.techVersion,
          isCore: Boolean(n.isCore),
          hasLab: Boolean(n.hasLab),
          labRoute: n.labRoute ?? null,
          contentJson: n.content,
          markdownBody: n.markdownBody ?? "",
          tags: n.tags,
          viewCount: 120 + (n.slug.length * 37) % 880,
          currentVersion: 1,
          authorId: adminUser?.id ?? null,
        })
        .returning({ id: knowledgeNodes.id });
      nodeId = inserted.id;

      // Initial version snapshot
      await db
        .insert(knowledgeVersions)
        .values({
          nodeId,
          versionNumber: 1,
          changeSummary: "初始发布：完整 7 章节结构化内容、公式、三层代码与面试追问",
          title: n.title,
          summary: n.summary,
          contentJson: n.content,
          markdownBody: n.markdownBody ?? "",
          techVersion: n.techVersion,
          status: "published",
          editorId: adminUser?.id ?? null,
        })
        .onConflictDoNothing();

      // Official sources
      for (const s of n.sources) {
        await db.insert(knowledgeSources).values({
          nodeId,
          title: s.title,
          url: s.url,
          sourceType: s.sourceType,
          publishedDate: s.publishedDate,
          notes: s.notes ?? "",
        });
      }

      // Auto-index knowledge chunks for RAG-grounded AI Assistant
      const chunkTexts = [
        { section: "基础认知", text: `${n.title} (${n.enTitle})。${n.summary} ${n.content.basics.what} 为什么出现：${n.content.basics.whyCreated} 解决的问题：${n.content.basics.problemSolved}` },
        { section: "底层原理与公式", text: `${n.title} 原理：${n.content.principle.architecture} ${n.content.principle.mechanism} 复杂度：${n.content.principle.complexity.time} / ${n.content.principle.complexity.space}。${n.content.principle.formulas.map((f) => `${f.label}: ${f.example}`).join(" ")}` },
        { section: "工程实践与选型", text: `${n.title} 适用场景：${n.content.practice.suitable.join("；")} 不适用：${n.content.practice.unsuitable.join("；")} 选型依据：${n.content.practice.selectionCriteria}` },
      ];
      for (let ci = 0; ci < chunkTexts.length; ci++) {
        const ct = chunkTexts[ci];
        await db.insert(knowledgeChunks).values({
          nodeId,
          chunkIndex: ci,
          sectionTitle: ct.section,
          content: ct.text,
          tokenCount: Math.ceil(ct.text.length * 0.8),
          keywords: [...n.tags, ...n.aliases.slice(0, 4)],
          embeddingJson: computeTextEmbedding(`${n.title} ${n.enTitle} ${n.aliases.join(" ")} ${ct.text}`, 48, "nexus-kb-v1"),
        });
      }
    }
  }

  const dbNodes = await db.select().from(knowledgeNodes);
  const nodeMap = new Map(dbNodes.map((n) => [n.slug, n.id]));

  // 5. Knowledge Relations
  for (const [srcSlug, tgtSlug, relType, desc] of RELATIONS_SEED) {
    const srcId = nodeMap.get(srcSlug);
    const tgtId = nodeMap.get(tgtSlug);
    if (!srcId || !tgtId || srcId === tgtId) continue;
    await db
      .insert(knowledgeRelations)
      .values({ sourceNodeId: srcId, targetNodeId: tgtId, relationType: relType, description: desc, weight: 1.0 })
      .onConflictDoNothing();
  }

  // 6. Experiments & Versions
  for (const exp of EXPERIMENTS_SEED) {
    const [row] = await db
      .insert(experiments)
      .values({ slug: exp.slug, name: exp.name, category: exp.category, description: exp.description })
      .onConflictDoNothing({ target: experiments.slug })
      .returning({ id: experiments.id });
    if (row) {
      await db.insert(experimentVersions).values({
        experimentId: row.id,
        version: "1.0.0",
        changelog: "初始上线版本",
      });
    }
  }

  // 7. Code Templates
  for (const tpl of CODE_TEMPLATES_SEED) {
    await db
      .insert(codeTemplates)
      .values({
        slug: tpl.slug,
        title: tpl.title,
        language: tpl.language,
        category: tpl.category,
        difficulty: tpl.difficulty,
        description: tpl.description,
        guideMarkdown: tpl.guideMarkdown,
        filesJson: tpl.filesJson,
        starterCode: tpl.starterCode,
        testCode: tpl.testCode,
        expectedOutput: tpl.expectedOutput,
        nodeSlug: tpl.nodeSlug,
        sortOrder: tpl.sortOrder,
      })
      .onConflictDoNothing({ target: codeTemplates.slug });
  }

  // 8. Workflow Templates
  for (const wf of WORKFLOW_TEMPLATES_SEED) {
    await db
      .insert(workflows)
      .values({
        userId: adminUser?.id ?? null,
        slug: wf.slug,
        name: wf.name,
        category: wf.category,
        description: wf.description,
        isTemplate: true,
        nodesJson: wf.nodesJson,
        edgesJson: wf.edgesJson,
      })
      .onConflictDoNothing({ target: workflows.slug });
  }

  // 9. Learning Paths
  for (const lp of LEARNING_PATHS_SEED) {
    const existing = await db.select().from(learningPaths).where(eq(learningPaths.slug, lp.slug)).limit(1);
    if (existing.length > 0) continue;
    const [inserted] = await db
      .insert(learningPaths)
      .values({
        slug: lp.slug,
        title: lp.title,
        targetRole: lp.targetRole,
        difficulty: lp.difficulty,
        estimatedHours: lp.estimatedHours,
        description: lp.description,
        outcomesJson: lp.outcomesJson,
        sortOrder: lp.sortOrder,
      })
      .returning({ id: learningPaths.id });

    let nodeOrder = 1;
    for (let si = 0; si < lp.stages.length; si++) {
      const st = lp.stages[si];
      for (const nSlug of st.nodes) {
        const nid = nodeMap.get(nSlug);
        if (!nid) continue;
        await db.insert(learningPathNodes).values({
          pathId: inserted.id,
          nodeId: nid,
          stageName: st.stage,
          stageOrder: si + 1,
          nodeOrder: nodeOrder++,
          isRequired: true,
          milestoneNote: `完成 ${st.stage} 核心知识点与关联实验`,
        });
      }
    }
  }

  // 10. Projects & Tasks
  for (const prj of PROJECTS_SEED) {
    const existing = await db.select().from(projects).where(eq(projects.slug, prj.slug)).limit(1);
    if (existing.length > 0) continue;
    const [inserted] = await db
      .insert(projects)
      .values({
        slug: prj.slug,
        code: prj.code,
        title: prj.title,
        industry: prj.industry,
        difficulty: prj.difficulty,
        estimatedHours: prj.estimatedHours,
        summary: prj.summary,
        stackJson: prj.stackJson,
        specJson: prj.specJson,
        metricsDisclaimer: prj.metricsDisclaimer,
        sortOrder: prj.sortOrder,
      })
      .returning({ id: projects.id });

    for (const t of prj.tasks) {
      await db.insert(projectTasks).values({
        projectId: inserted.id,
        phase: t.phase,
        phaseOrder: t.phaseOrder,
        taskOrder: t.taskOrder,
        title: t.title,
        description: t.description,
        deliverable: t.deliverable,
        acceptanceCriteria: t.acceptanceCriteria,
        estimatedHours: t.estimatedHours,
      });
    }
  }

  await addProjectStages();

  // 11. Tech Comparisons
  for (const cmp of ALL_COMPARISONS) {
    await db
      .insert(techComparisons)
      .values(cmp)
      .onConflictDoNothing({ target: techComparisons.slug });
  }

  // 12. Question Bank (Choice quizzes + Open interview questions from flagship nodes)
  const existingQ = await db.select({ count: sql<number>`count(*)::int` }).from(questionBank);
  if ((existingQ[0]?.count ?? 0) < 20) {
    const choiceQuestions = [
      {
        slug: "self-attention", domain: "dl", diff: "beginner", dim: "what",
        prompt: "在 Scaled Dot-Product Attention 中，将 QK^T 除以 √d_k 的主要目的是什么？",
        options: ["A. 减少矩阵乘法计算量 FLOPs", "B. 防止 d_k 较大时点积方差过大导致 Softmax 进入梯度饱和区", "C. 实现绝对位置编码", "D. 将输出张量维度从 d_k 缩小到 1"],
        correct: "B",
        standard: "假设 q, k 各分量独立、均值 0 方差 1，则点积方差为 d_k。除以 √d_k 可将方差拉回 1，避免 Softmax 趋近 one-hot 导致梯度消失。",
      },
      {
        slug: "kv-cache", domain: "llm", diff: "intermediate", dim: "what",
        prompt: "在自回归 LLM 推理的 KV Cache 机制中，以下哪项描述是正确的？",
        options: ["A. 需要同时缓存历史 Token 的 Q、K、V 三个矩阵", "B. Decode 阶段是典型的算力密集型（Compute-bound）", "C. 只需缓存历史 Token 的 K 和 V，无需缓存 Q；Decode 主要是显存带宽受限型", "D. 开启 KV Cache 可显著降低 GPU 显存占用"],
        correct: "C",
        standard: "生成第 t 个 Token 时只需要最新 q_t 查询历史 k_1..k_t 与 v_1..v_t，因此不缓存 Q；KV Cache 是以显存换算力。",
      },
      {
        slug: "mha-mqa-gqa-mla", domain: "llm", diff: "intermediate", dim: "why",
        prompt: "Llama-3.1-8B 有 32 个 Q 头和 8 个 KV 头（GQA），相比同规模标准 MHA，其 KV Cache 显存直接节省了多少？",
        options: ["A. 25%", "B. 50%", "C. 75%", "D. 90%"],
        correct: "C",
        standard: "KV 头数从 32 降至 8（变为 1/4），因此 KV Cache 显存直接节省 75%。",
      },
      {
        slug: "lora-qlora", domain: "training", diff: "intermediate", dim: "why",
        prompt: "LoRA 微调中，旁路低秩矩阵 B 和 A 的标准初始化方式是什么？",
        options: ["A. A 和 B 全部初始化为 0", "B. A 高斯随机初始化，B 全零初始化", "C. A 和 B 全部高斯随机初始化", "D. A 单位矩阵，B 全 1"],
        correct: "B",
        standard: "B=0 保证训练起点 ΔW = BA = 0 不破坏原模型能力；A 随机初始化保证首步对 B 的梯度非零，避免对称破缺失败。",
      },
      {
        slug: "vram-estimation", domain: "training", diff: "intermediate", dim: "what",
        prompt: "使用 BF16 混合精度 + FP32 AdamW 进行 7B 模型全量微调时，仅权重+梯度+优化器状态的静态显存约占多少字节/参数？",
        options: ["A. 2 字节/参数（~14GB）", "B. 4 字节/参数（~28GB）", "C. 8 字节/参数（~56GB）", "D. 16 字节/参数（~112GB）"],
        correct: "D",
        standard: "2B (BF16 权重) + 2B (BF16 梯度) + 4B (FP32 主权重) + 4B (动量 m) + 4B (方差 v) = 16 bytes/param。",
      },
      {
        slug: "hybrid-retrieval-rrf", domain: "rag", diff: "beginner", dim: "why",
        prompt: "在混合检索中，使用 RRF（倒数排名融合）合并 Dense 与 BM25 结果的最大优势是什么？",
        options: ["A. 能够自动生成引用编号", "B. 不受两路检索器原始分数尺度与分布差异的影响，无需复杂归一化调参", "C. 可以替代 Embedding 模型", "D. 将时间复杂度降为 O(1)"],
        correct: "B",
        standard: "BM25 分数无上界，Cosine 在 [-1, 1]；RRF 仅依赖排名 rank：Σ w/(k+rank)，天然免疫量纲差异。",
      },
      {
        slug: "ragas-evaluation", domain: "rag", diff: "intermediate", dim: "how",
        prompt: "多租户企业知识库 RAG 的文档权限过滤（ACL / tenant_id）应该放在哪一步？",
        options: ["A. 检索全部文档喂给 LLM 后，在 Prompt 中嘱咐“不要泄露无权内容”", "B. 在前端收到回答后用正则隐藏", "C. 在向量与 BM25 检索阶段通过 Metadata Pre-filtering / RLS 强制过滤", "D. 仅对管理员开启过滤"],
        correct: "C",
        standard: "必须在存储检索阶段前置过滤（Pre-filtering / RLS），防止无权切片进入 LLM 上下文被提示词注入套出。",
      },
      {
        slug: "mcp-protocol", domain: "mcp", diff: "beginner", dim: "what",
        prompt: "关于 MCP（Model Context Protocol）与 Function Calling 的关系，下列说法最准确的是？",
        options: ["A. MCP 彻底取代了 LLM 的 Function Calling 能力", "B. Function Calling 让模型表达调用意图，MCP 标准化了宿主与外部工具服务之间的发现与通信协议，两者协同", "C. MCP 只能运行在本地 stdio", "D. MCP 是专门用于训练 LoRA 的协议"],
        correct: "B",
        standard: "Function Calling 位于模型与宿主之间，MCP 位于宿主/Client 与外部 Server 之间，将 M×N 集成降为 M+N。",
      },
      {
        slug: "agent-skills-md", domain: "mcp", diff: "intermediate", dim: "what",
        prompt: "Agent Skills 中“渐进式披露（Progressive Disclosure）”的核心目的是什么？",
        options: ["A. 加密用户的密码", "B. 启动时仅加载各 Skill 的简短元数据，命中任务时再按需加载 SKILL.md 与附属脚本，节省上下文并减少噪音", "C. 强行把所有 SOP 全塞进 System Prompt", "D. 自动把 Python 转成 C++"],
        correct: "B",
        standard: "L1 元数据 → L2 SKILL.md → L3 脚本/参考资料，避免上下文腐烂（Context Rot）。",
      },
      {
        slug: "nl2sql-architecture", domain: "nl2sql", diff: "intermediate", dim: "how",
        prompt: "生产级 NL2SQL 防御误删库与越权查询的正确纵深做法是？",
        options: ["A. 仅在 System Prompt 中写“请勿输出 DROP”", "B. AST 白名单仅放行 SELECT + 物理只读数据库账号 + 脱敏视图/RLS + 查询超时与 LIMIT", "C. 给 Agent 分配超级管理员账号方便排错", "D. 用前端隐藏删除按钮"],
        correct: "B",
        standard: "Prompt 可被注入绕过，必须依靠 AST 解析 + 物理只读账号 + RLS/视图 + 超时限流多层防线。",
      },
      {
        slug: "rlhf-dpo-grpo", domain: "training", diff: "advanced", dim: "what",
        prompt: "相比传统 PPO，GRPO（DeepSeekMath / DeepSeek-R1）能够大幅节省显存的关键改进是什么？",
        options: ["A. 取消了 Actor 策略模型", "B. 对同一 Prompt 采样一组回答并用组内相对奖励均值/标准差计算优势，省去了 Critic 价值模型", "C. 不计算任何奖励分数", "D. 只支持 batch=1"],
        correct: "B",
        standard: "GRPO 用组内统计基线替代与 Actor 同规模的独立可训练 Critic 模型，显著降低显存与训练成本。",
      },
      {
        slug: "flashattention", domain: "inference", diff: "advanced", dim: "why",
        prompt: "FlashAttention 为什么既大幅节省显存又显著加速，同时还不损失数学精度？",
        options: ["A. 随机丢弃了 90% 的历史 Token", "B. 利用 Tiling 与 Online Softmax 在片上 SRAM 分块计算，避免把 L×L 注意力矩阵读写回慢速 HBM", "C. 把 Attention 换成了单层 MLP", "D. 只使用 INT2 量化"],
        correct: "B",
        standard: "FlashAttention 是 IO 感知的精确注意力算法，通过消除 HBM 读写瓶颈与反向重计算将显存降至 O(L)。",
      },
      {
        slug: "pagedattention-continuous-batching", domain: "inference", diff: "intermediate", dim: "what",
        prompt: "vLLM 的 PagedAttention 借鉴了操作系统的哪种经典机制来消除 KV Cache 显存碎片？",
        options: ["A. 进程信号量", "B. 虚拟内存分页（Virtual Memory & Paging）", "C. 死锁银行家算法", "D. 磁盘 RAID 0"],
        correct: "B",
        standard: "将 KV Cache 拆为固定大小逻辑块，通过 Block Table 映射到非连续物理块，内部碎片率降至 <4%。",
      },
      {
        slug: "adam-adamw", domain: "math", diff: "beginner", dim: "what",
        prompt: "AdamW 相比原始 Adam 的核心改进是？",
        options: ["A. 去除了动量项", "B. 将权重衰减（Weight Decay）从梯度中解耦，避免被自适应二阶矩 √v 错误缩放", "C. 强制学习率等于 1", "D. 不需要反向传播"],
        correct: "B",
        standard: "AdamW 直接对参数乘以 (1 - ηλ)，恢复了真正的权重衰减正则效果。",
      },
      {
        slug: "roc-auc-f1", domain: "ml", diff: "beginner", dim: "when",
        prompt: "在欺诈检测等正负样本极度不平衡（1:10000）的二分类任务中，为什么通常更应关注 PR-AUC 而非仅看 Accuracy 或 ROC-AUC？",
        options: ["A. Accuracy 会被大量真负例（TN）虚高掩盖，PR-AUC 不含 TN 对假阳性变化更敏感", "B. PR-AUC 计算速度永远是 O(1)", "C. ROC-AUC 无法用于二分类", "D. Accuracy 永远等于 0"],
        correct: "A",
        standard: "全预测负类 Accuracy 高达 99.99%；PR 曲线聚焦 Precision 与 Recall，能灵敏反映稀疏正类下的误报率。",
      },
      {
        slug: "structured-output-prompt", domain: "prompt", diff: "beginner", dim: "how",
        prompt: "在使用 JSON 结构化输出让 LLM 做分类或打分时，为什么推荐把 `evidence` 字段排在 `score/label` 字段之前？",
        options: ["A. JSON 语法强制要求", "B. LLM 自回归从左到右生成，先输出事实依据再预测最终标签能避免“先拍脑袋再强行圆谎”", "C. 为了增加 Token 费用", "D. 没有区别"],
        correct: "B",
        standard: "依据前置为后续条件概率 `P(label | evidence, input)` 提供了显式上下文支撑。",
      },
      {
        slug: "agent-loop-react", domain: "agent", diff: "intermediate", dim: "why",
        prompt: "如果一个串行 Agent 每步决策准确率为 95%，在没有任何校验与纠错的情况下连续执行 10 步，端到端全对的概率约为？",
        options: ["A. 95%", "B. 85%", "C. 59.9%", "D. 5%"],
        correct: "C",
        standard: "0.95^10 ≈ 0.5987（59.9%），这解释了为何工程上必须缩短 Agent 步数、用 Workflow 固化确定性环节并加校验。",
      },
      {
        slug: "moe", domain: "llm", diff: "intermediate", dim: "what",
        prompt: "关于 MoE（混合专家）大模型的显存与算力特征，以下哪项正确？",
        options: ["A. 仅需把被激活专家的权重加载到 GPU 显存", "B. 省算力（FLOPs 按激活参数计），但显存仍需常驻全部总参数权重", "C. 既不省算力也不省显存", "D. 推理完全不需要 KV Cache"],
        correct: "B",
        standard: "不同 Token 可能路由到任意专家，因此 GPU 显存必须装下全量专家权重。",
      },
    ];

    for (const q of choiceQuestions) {
      await db.insert(questionBank).values({
        nodeId: nodeMap.get(q.slug) ?? null,
        domainSlug: q.domain,
        dimension: q.dim,
        questionType: "choice",
        difficulty: q.diff,
        prompt: q.prompt,
        optionsJson: q.options,
        correctAnswer: q.correct,
        standardAnswer: q.standard,
        commonMistakes: ["凭直觉忽略定量公式或极端边界情况"],
        scoringRubric: ["选对正确选项并能口头复述背后的数学/工程根因"],
        followUpsJson: [],
        tags: [q.domain, q.slug],
      });
    }

    // Also mirror 1-2 flagship open interview questions from each core node into question_bank
    const coreNodes = ALL_NODES.filter((n) => n.isCore);
    for (const cn of coreNodes) {
      const nid = nodeMap.get(cn.slug) ?? null;
      for (const iv of cn.content.interview.slice(0, 2)) {
        await db.insert(questionBank).values({
          nodeId: nid,
          domainSlug: cn.domainSlug,
          dimension: iv.dimension,
          questionType: "open",
          difficulty: cn.difficulty,
          prompt: iv.question,
          optionsJson: [],
          correctAnswer: "",
          standardAnswer: iv.standardAnswer,
          projectExample: iv.projectExample,
          commonMistakes: iv.commonMistakes,
          scoringRubric: iv.scoringRubric,
          followUpsJson: iv.followUps,
          tags: [cn.title, iv.dimensionLabel],
        });
      }
    }
  }

  // 13. Pre-populate realistic Demo Learner data so dashboard & profile feel alive immediately
  if (demoUser) {
    const demoMastery: [string, string, number, boolean, boolean, number][] = [
      ["transformer", "production", 92, true, true, -2],
      ["self-attention", "teachable", 96, true, true, -1],
      ["tokenizer-bpe", "understood", 82, true, true, 0],
      ["embedding", "implementable", 88, true, true, 1],
      ["kv-cache", "understood", 76, true, false, -3],
      ["mha-mqa-gqa-mla", "aware", 60, false, false, -1],
      ["rope-position-encoding", "understood", 79, false, true, 2],
      ["hybrid-retrieval-rrf", "production", 91, true, true, 3],
      ["document-parsing-chunking", "implementable", 85, false, true, -1],
      ["cross-encoder-reranker", "understood", 78, true, true, 4],
      ["agent-loop-react", "understood", 74, true, false, -2],
      ["mcp-protocol", "aware", 64, true, false, 0],
      ["agent-skills-md", "aware", 58, false, false, 1],
      ["lora-qlora", "implementable", 84, true, true, 2],
      ["vram-estimation", "understood", 80, true, false, -1],
      ["pagedattention-continuous-batching", "aware", 55, false, false, 0],
      ["cosine-similarity", "teachable", 95, true, true, 6],
      ["adam-adamw", "understood", 81, true, false, 3],
      ["structured-output-prompt", "production", 90, true, false, 5],
      ["roc-auc-f1", "understood", 77, true, false, 4],
    ];

    for (let i = 0; i < demoMastery.length; i++) {
      const [slug, level, score, quizPassed, labCompleted, dayOffset] = demoMastery[i];
      const nid = nodeMap.get(slug);
      if (!nid) continue;
      const nextReview = new Date(Date.now() + dayOffset * 24 * 60 * 60 * 1000);
      await db
        .insert(masteryRecords)
        .values({
          userId: demoUser.id,
          nodeId: nid,
          level,
          score,
          quizPassed,
          labCompleted,
          taskCompleted: level === "production" || level === "teachable",
          reviewCount: Math.max(1, i % 4),
          nextReviewAt: nextReview,
        })
        .onConflictDoNothing();

      await db
        .insert(learningRecords)
        .values({
          userId: demoUser.id,
          nodeId: nid,
          action: labCompleted ? "lab" : "read",
          durationSeconds: 900 + i * 240,
          progressPercent: level === "teachable" || level === "production" ? 100 : level === "implementable" ? 85 : 65,
          lastSection: "practice",
          updatedAt: new Date(Date.now() - i * 4 * 3600 * 1000),
        })
        .onConflictDoNothing();
    }

    const demoBookmarks = [
      { targetType: "node", targetId: "transformer", title: "Transformer 架构全景", route: "/knowledge/transformer" },
      { targetType: "node", targetId: "mha-mqa-gqa-mla", title: "MHA / MQA / GQA / MLA 注意力演进", route: "/knowledge/mha-mqa-gqa-mla" },
      { targetType: "node", targetId: "mcp-protocol", title: "MCP 模型上下文协议全景", route: "/knowledge/mcp-protocol" },
      { targetType: "lab", targetId: "rag", title: "RAG 全链路实验室", route: "/labs/rag" },
    ];
    for (const bm of demoBookmarks) {
      await db.insert(bookmarks).values({ userId: demoUser.id, ...bm }).onConflictDoNothing();
    }

    const existingNotes = await db.select().from(notes).where(eq(notes.userId, demoUser.id)).limit(1);
    if (existingNotes.length === 0) {
      await db.insert(notes).values([
        {
          userId: demoUser.id,
          nodeId: nodeMap.get("kv-cache") ?? null,
          title: "KV Cache 面试速记",
          content: "1. 只缓存 K 和 V，不缓存 Q。\n2. 2 × layers × n_kv × d_head × seq_len × batch × bytes。\n3. Prefill 是 Compute-bound（决定 TTFT），Decode 是 Memory-bandwidth-bound（决定 TPOT）。\n4. Prefix Caching 必须把动态时间戳放到 User 消息末尾，别破坏 System 前缀。",
        },
        {
          userId: demoUser.id,
          nodeId: nodeMap.get("mcp-protocol") ?? null,
          title: "MCP vs Skills vs A2A 一句话区分",
          content: "- MCP：Agent ↔ Tools/Data（垂直，给手脚）\n- Skills (SKILL.md)：渐进式披露的 SOP 与模板（给工艺手册）\n- A2A：Agent ↔ Agent（水平，跨团队异步任务委派）",
        },
      ]);
    }

    // Mark first 2 tasks of PRJ-01 as done for Demo user
    const prj1 = (await db.select().from(projects).where(eq(projects.slug, "enterprise-knowledge-rag")))[0];
    if (prj1) {
      const tks = await db.select().from(projectTasks).where(eq(projectTasks.projectId, prj1.id));
      for (const tk of tks.slice(0, 2)) {
        await db
          .insert(projectProgress)
          .values({
            userId: demoUser.id,
            projectId: prj1.id,
            taskId: tk.id,
            status: "done",
            notes: "已完成 DDL 迁移脚本与基础解析管线验证。",
          })
          .onConflictDoNothing();
      }
      if (tks[2]) {
        await db
          .insert(projectProgress)
          .values({
            userId: demoUser.id,
            projectId: prj1.id,
            taskId: tks[2].id,
            status: "in_progress",
            notes: "正在 RAG 实验室调优 RRF k=60 与 Reranker 阈值。",
          })
          .onConflictDoNothing();
      }
    }
  }

  await db.insert(auditLogs).values({
    userId: adminUser?.id ?? null,
    action: "seed:complete",
    resourceType: "system",
    resourceId: "ai-nexus",
    detailJson: { nodesCount: dbNodes.length, relations: RELATIONS_SEED.length, comparisons: ALL_COMPARISONS.length },
  });

  console.log(`[seed] Done! Total knowledge nodes in DB: ${dbNodes.length}`);
}

if (require.main === module) {
  runSeed(process.argv.includes("--force"))
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[seed] Error:", err);
      process.exit(1);
    });
}
