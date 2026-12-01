import { FlythroughPage } from "@/components/drive-flythrough/flythrough-page";

export const metadata = { title: "Drive" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ routeId: string }>;
  searchParams: Promise<{ capture?: string | string[] }>;
}) {
  const { routeId } = await params;
  const query = await searchParams;
  const captureRaw = Array.isArray(query.capture) ? query.capture[0] : query.capture;
  return <FlythroughPage routeId={routeId} capture={captureRaw === "1"} />;
}
