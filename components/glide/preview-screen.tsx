"use client";

import { useRouter } from "next/navigation";
import { RouteGlide } from "@/components/glide/route-glide";

export function PreviewScreen({
  routeId,
  autoplay,
  force2d,
}: {
  routeId: string;
  autoplay: boolean;
  force2d?: boolean;
}) {
  const router = useRouter();
  return (
    <RouteGlide
      routeId={routeId}
      autoplay={autoplay}
      force2d={force2d}
      onClose={autoplay ? undefined : () => router.push("/")}
    />
  );
}
