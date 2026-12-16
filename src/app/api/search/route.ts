import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  knowledgeNodes,
  knowledgeDomains,
  projects,
  techComparisons,
  codeTemplates,
  learningPaths,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  computeTextEmbedding,
  cosineSimilarity,
  expandQueryTerms,
} from "@/lib/search-utils";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();
    const limit = Math.min(30, Math.max(5, Number(searchParams.get("limit") || 16)));

    if (!q) {
      const featured = await db
        .select({
          slug: knowledgeNodes.slug,
          title: knowledgeNodes.title,
          enTitle: knowledgeNodes.enTitle,
          summary: knowledgeNodes.summary,
          difficulty: knowledgeNodes.difficulty,
          domainName: knowledgeDomains.name,
        })
        .from(knowledgeNodes)
        .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
        .where(eq(knowledgeNodes.isCore, true))
        .limit(8);

      return NextResponse.json({
        query: "",
        expandedTerms: [],
        results: featured.map((f) => ({
          type: "knowledge",
          title: f.title,
          subtitle: `${f.domainName} · ${f.enTitle}`,
          summary: f.summary,
          route: `/knowledge/${f.slug}`,
          badge: "核心",
          score: 1,
        })),
      });
    }

    const terms = expandQueryTerms(q);
    const qLower = q.toLowerCase();
    const qVec = computeTextEmbedding(terms.join(" "), 48, "nexus-kb-v1");

    const [nodes, prjs, cmps, tpls, paths] = await Promise.all([
      db
        .select({
          slug: knowledgeNodes.slug,
          title: knowledgeNodes.title,
          enTitle: knowledgeNodes.enTitle,
          aliases: knowledgeNodes.aliases,
          summary: knowledgeNodes.summary,
          tags: knowledgeNodes.tags,
          difficulty: knowledgeNodes.difficulty,
          hasLab: knowledgeNodes.hasLab,
          domainName: knowledgeDomains.name,
        })
        .from(knowledgeNodes)
        .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
        .where(eq(knowledgeNodes.status, "published")),
      db.select({ slug: projects.slug, title: projects.title, summary: projects.summary, code: projects.code, industry: projects.industry }).from(projects),
      db.select({ slug: techComparisons.slug, title: techComparisons.title, summary: techComparisons.summary, category: techComparisons.category }).from(techComparisons),
      db.select({ slug: codeTemplates.slug, title: codeTemplates.title, description: codeTemplates.description, language: codeTemplates.language }).from(codeTemplates),
      db.select({ slug: learningPaths.slug, title: learningPaths.title, description: learningPaths.description, targetRole: learningPaths.targetRole }).from(learningPaths),
    ]);

    const scoreText = (title: string, extra: string, body: string) => {
      const tL = title.toLowerCase();
      const eL = extra.toLowerCase();
      const bL = body.toLowerCase();
      let s = 0;
      if (tL === qLower || eL.split("|").some((x) => x.trim() === qLower)) s += 10;
      if (tL.includes(qLower)) s += 5;
      if (eL.includes(qLower)) s += 4;
      for (const term of terms) {
        if (term.length < 2) continue;
        if (tL.includes(term)) s += 2.2;
        else if (eL.includes(term)) s += 1.6;
        else if (bL.includes(term)) s += 0.9;
      }
      const sem = cosineSimilarity(qVec, computeTextEmbedding(`${title} ${extra} ${body.slice(0, 120)}`, 48, "nexus-kb-v1"));
      s += sem * 2.5;
      return { score: Number(s.toFixed(3)), sem };
    };

    const results: {
      type: string;
      title: string;
      subtitle: string;
      summary: string;
      route: string;
      badge: string;
      score: number;
    }[] = [];

    for (const n of nodes) {
      const extra = [n.enTitle, ...(n.aliases || []), ...(n.tags || []), n.domainName].join(" | ");
      const { score, sem } = scoreText(n.title, extra, n.summary);
      if (score >= 0.85 || sem >= 0.42) {
        results.push({
          type: "knowledge",
          title: n.title,
          subtitle: `${n.domainName}${n.enTitle ? ` · ${n.enTitle}` : ""}`,
          summary: n.summary,
          route: `/knowledge/${n.slug}`,
          badge: n.hasLab ? "含实验" : "知识点",
          score,
        });
      }
    }

    for (const p of prjs) {
      const { score } = scoreText(p.title, `${p.code} ${p.industry}`, p.summary);
      if (score >= 1.1) {
        results.push({
          type: "project",
          title: `${p.code} · ${p.title}`,
          subtitle: `企业实战项目 · ${p.industry}`,
          summary: p.summary,
          route: `/projects/${p.slug}`,
          badge: "项目实战",
          score: score * 0.95,
        });
      }
    }

    for (const c of cmps) {
      const { score } = scoreText(c.title, c.category, c.summary);
      if (score >= 1.1) {
        results.push({
          type: "compare",
          title: c.title,
          subtitle: `技术选型 · ${c.category}`,
          summary: c.summary,
          route: `/compare?slug=${c.slug}`,
          badge: "选型对比",
          score: score * 0.96,
        });
      }
    }

    for (const t of tpls) {
      const { score } = scoreText(t.title, t.language, t.description);
      if (score >= 1.2) {
        results.push({
          type: "code",
          title: t.title,
          subtitle: `代码实验室 · ${t.language.toUpperCase()}`,
          summary: t.description,
          route: `/code?template=${t.slug}`,
          badge: "代码模板",
          score: score * 0.88,
        });
      }
    }

    for (const lp of paths) {
      const { score } = scoreText(lp.title, lp.targetRole, lp.description);
      if (score >= 1.2) {
        results.push({
          type: "path",
          title: lp.title,
          subtitle: `学习路线 · ${lp.targetRole}`,
          summary: lp.description,
          route: `/paths?slug=${lp.slug}`,
          badge: "学习路线",
          score: score * 0.88,
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return NextResponse.json({
      query: q,
      expandedTerms: terms.slice(0, 8),
      results: results.slice(0, limit),
    });
  } catch (err) {
    console.error("[search]", err);
    return NextResponse.json({ error: "搜索服务异常" }, { status: 500 });
  }
}
