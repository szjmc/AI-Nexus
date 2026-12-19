import { CompareStudio } from "@/components/compare/compare-studio";

export default async function ComparisonDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <CompareStudio initialSlug={slug} />;
}
