"use client";

import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";

export function PostcardActions({ shareUrl }: { shareUrl: string }) {
  const [toast, setToast] = useState<string | null>(null);

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "The Long Way", url: shareUrl, text: "My scenic ride in Ann Arbor." });
        return;
      }
    } catch {
      // Fall through to copy.
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setToast("Link copied");
      window.setTimeout(() => setToast(null), 1800);
    } catch {
      setToast("Copy failed");
      window.setTimeout(() => setToast(null), 1800);
    }
  }

  return (
    <div className="mt-6 space-y-3">
      <Button data-testid="share" size="lg" className="w-full" onClick={() => void share()}>
        Share
      </Button>
      <ButtonLink href="/ride?new=1" variant="secondary" size="lg" className="w-full" data-testid="book-again">
        Book again
      </ButtonLink>
      {toast ? (
        <p className="text-center text-[13px] text-muted" role="status">
          {toast}
        </p>
      ) : null}
    </div>
  );
}
