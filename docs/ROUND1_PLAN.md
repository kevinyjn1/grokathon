# Round 1 plan (max 40 lines)

## Rider questions → answers
- Home: Is this Ann Arbor? → Full-bleed Street View of Huron River Dr. One CTA.
- Booking: Where am I / where to / which road? → From+To place list, 2–3 option cards, mood chips, Confirm.
- Ride: Who’s coming / what’s next / can I change? → Status line, numbered stops, Ask Grok, More nature → driver banner.
- Play: Can I see the road? → walkthrough MP4 if present, else RouteGlide.
- Postcard: What did I ride? → Real photo, route name, Share + Book again.

## Driver questions → answers
- What is my next job? → Map + one card: Union → North Campus · Scenic +N. Accept.
- Am I there? → Arrived. Rider wants a change? → Banner Take it / Keep route. Done? → Finish ride.
- One app only: /drive redirects to /driver.

## File plan
- `app/globals.css`, `components/ui/button.tsx` — Tesla tokens; white primary; amber accent only for route/selected/dot.
- `lib/campus-places.ts`, `lib/ride-label.ts`, `lib/route-options.ts` — places, labels, Google+curated merge.
- `app/api/streetview/route.ts`, `app/api/routes/options/route.ts`, `scripts/cache-hero.mjs` — SV proxy+cache; options; hero fetch.
- `app/page.tsx` — cinematic home. Delete illustration use.
- `components/booking/*`, `app/ride/page.tsx` — map-first booking when `?new=1`.
- `components/ride/*` (replace customer-thread surface) — in-ride sheet, mood, play, postcard link.
- `app/drive/page.tsx` → redirect `/driver`. Rebuild `components/driver/*`.
- `app/postcard/[id]/page.tsx`, `ops`, `robotaxi` — photo/share; compact rows; numbered fleet dots.
- `components/agentation-toolbar.tsx`, `.cursor/mcp.json`, `public/walkthrough/.gitkeep`.
- `scripts/shoot.mjs` → `sim/round-1/agent-shots/`. Fix `the The` in `lib/interpret.ts`.
