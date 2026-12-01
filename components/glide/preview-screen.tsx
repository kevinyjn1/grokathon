"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";

const RoutePreview = dynamic(() => import("@/components/route-preview").then((mod) => mod.RoutePreview), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 bg-canvas" data-route-preview data-preview-mode="fallback" data-preview-chrome="hidden" data-preview-progress="0">
      <p className="px-4 py-8 text-sm font-semibold text-muted" role="status" data-preview-status>
        Loading the preview.
      </p>
    </div>
  ),
});

export function PreviewScreen({ routeId, autoplay }: { routeId: string; autoplay: boolean }) {
  const router = useRouter();
  return <RoutePreview routeId={routeId} recording={autoplay} onClose={autoplay ? undefined : () => router.push("/")} />;
}
