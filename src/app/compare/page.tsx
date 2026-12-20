import { CompareStudio } from "@/components/compare/compare-studio";

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; slug?: string | string[] }>;
}) {
  const params = await searchParams;
  const requestedSlug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  return <CompareStudio query={params.q} initialSlug={requestedSlug ?? ""} />;
}
