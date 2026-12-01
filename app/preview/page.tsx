import { PreviewScreen } from "@/components/glide/preview-screen";

export const metadata = { title: "Preview" };

export default async function PreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ route?: string | string[]; autoplay?: string | string[]; fallback?: string | string[] }>;
}) {
  const query = await searchParams;
  const route = Array.isArray(query.route) ? query.route[0] : query.route;
  const autoplay = (Array.isArray(query.autoplay) ? query.autoplay[0] : query.autoplay) === "1";
  const force2d = (Array.isArray(query.fallback) ? query.fallback[0] : query.fallback) === "1";
  return <PreviewScreen routeId={route ?? ""} autoplay={autoplay} force2d={force2d} />;
}
