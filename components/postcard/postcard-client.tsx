"use client";

import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";

export function PostcardActions({ shareUrl }: { shareUrl: string }) {
  const [toast, setToast] = useState<string | null>(null);
  const [linkReady, setLinkReady] = useState(false);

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
      setLinkReady(false);
      window.setTimeout(() => setToast(null), 1800);
    } catch {
      // Never show a failure — show a selectable field instead.
      setLinkReady(true);
      setToast("Link ready");
      window.setTimeout(() => setToast(null), 2200);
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
      {linkReady ? (
        <label className="block">
          <span className="sr-only">Share link</span>
          <input
            readOnly
            value={shareUrl}
            data-testid="share-link"
            className="h-12 w-full rounded-full border border-line bg-raised px-4 text-[14px] text-ink outline-none"
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      ) : null}
      {toast ? (
        <p className="text-center text-[13px] text-muted" role="status">
          {toast}
        </p>
      ) : null}
    </div>
  );
}
