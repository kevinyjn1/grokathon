# The Long Way: Master Plan (source of truth)

Grokathon (AIET x SpaceXSI). **Due tonight, Tue Dec 1 2026.** Team: Kevin Na, Dennis Wang, plus Grok Bot agents.
Written 1:31 AM ET, Dec 1. This file is the single source of truth. Every agent reads it before work. If a brief and this file disagree, this file wins. Kevin changes it, agents do not.

## 0. Locked decisions (Kevin, t66u)

| # | Decision |
|---|---|
| D1 | App first. It is a Grokathon: build what the app needs. |
| D2 | Tesla Robotaxi is the "future" layer, in product and in design. Tesla brand is included. |
| D3 | Video is 2 minutes. |
| D4 | The 5 routes in `/workspace/longway/scenic/routes.json` are approved and locked. No other scenic routes. |
| D5 | Google Maps street glide (photorealistic 3D + Street View on the real route polylines) is **not done** and is **top priority**. |
| D6 | All design follows `/workspace/longway/design/tesla-design-brief.md` (P1–P8, sections 5–9). |
| D7 | No xAI API calls in the prototype. Grok in the app is scripted and deterministic (`XAI_CONCIERGE` off). |
| D8 | No merges without Kevin's OK. |

### Workflow (from the hackathon video, AoxK3JpxbRc)

1. **Think backward** from the winning moment (section 1). Cut all work that does not serve it or a judging criterion.
2. **Interview first, then master plan.** This file is the plan. Agents do not re-plan.
3. **Independent tasks, one agent each, own git worktree and branch** (`git worktree add ../lw-T<n> -b lw/T<n>-<slug>`). No two tasks edit the same file (see file ownership in section 4).
4. **Skills on every task** (each brief names which it uses):
   - **betterUI**: audit every screen against the Tesla brief section 8 checklist, then fix.
   - **animate**: motion polish (brief section 5.5): pin drop + "ding", route redraw, card slide. Max one motion per state change.
   - **agentation**: Kevin marks up the running app; each note goes to the owning agent as one fix.
   - **STE** (ASD-STE100 Standard Technical English): all app copy and all agent reports. Short sentences (max 20 words for instructions), active voice, one meaning per word, approved verbs.
5. **Copy real examples.** Design agents get real Tesla app screens (vehicle home, controls under the car, Robotaxi app ride screens) as the visual target, not a text description.
6. **Live demo, not faked.** The video shows the real app running on localhost on Kevin's Mac. No mocked screens, no edited-in UI.
7. **Verify by screenshot.** No task is done until its acceptance screenshots are captured at 390x844 (mobile) and checked by a person or the lead agent. Maps: line must sit on the asphalt.

---

## 1. The winning 20-second moment (think backward)

> Mid-ride on the way to North Campus, the rider taps **"More nature."**
> **Ding, ding, ding:** Barton Pond, the wooded bluffs and Barton Nature Area pins drop (the River Road `sights` in routes.json) onto the live map.
> The gold line redraws off the direct route and onto **Huron River Drive** (The River Road, +17 min).
> Grok says one calm line: "Huron River Drive. River on your left, bluffs on your right."
> **Split screen:** the driver phone shows one card: "Turn right on Huron River Dr." The driver taps **Take it**.
> The view **glides** down the real Huron River Drive in photorealistic 3D, then drops into Street View at Barton Pond.
> Last beat: the same card appears in **Robotaxi mode**. No driver. The car says "Taking the river road" and turns itself.

Why it wins: it shows Grok iteration (functionality, Grok usage), two linked interfaces (architecture), real roads in real 3D (feasibility, UI/UX), and a credible future (Robotaxi) in 20 seconds. Every task below must make this moment work first.

---

## 2. Two-minute video storyboard

All shots are screen recordings of the live app (localhost on the Mac) unless noted. B-roll is in `/workspace/media/broll` (Kevin's South Main footage). Narration by Kevin or Dennis (open question 1).

| Time | Shot | On screen | Voice-over (STE) | Criterion |
|---|---|---|---|---|
| 0:00–0:08 | Hook | B-roll: South Main holiday lights at night, cut to app home | "Every ride on campus takes the fastest road. Sometimes you want the long way." | UI/UX (story) |
| 0:08–0:20 | Rider home, returning rider | "Welcome back. Back to the Arb, or somewhere new?" Rider types "ross building" | "Grok remembers you. It knows your last ride." | Grok usage (memory) |
| 0:20–0:32 | Plan | Grok asks one thing, shows 2 route cards on the map (Hill Street Historic for Ross). Rider changes to North Campus, taps **Start this ride** | "Grok picks real scenic roads that locals recommend." | Functionality, Feasibility |
| 0:32–0:40 | Workflow 1 fires | Small inset: Grok Bot intake workflow run log (webhook received, signature OK, ride filed) | "A webhook starts Grok Bot workflow one. It files the ride." | Grok usage, Architecture |
| 0:40–0:60 | **Winning moment** | Section 1, split screen rider + driver | "Tap more nature. Grok changes the route. The driver gets one card." | Grok usage, Functionality, UI/UX |
| 1:00–1:12 | Workflow 2 fires | Inset: dispatch workflow log ("Take this way" pushed to driver, X-Agent-Key callback 200) | "Workflow two sends the new route to the driver." | Architecture, Grok usage |
| 1:12–1:25 | Street glide | 3D glide on Huron River Dr, Street View at Barton Pond | "This is the real road, in 3D, before you ride it." | Feasibility, UI/UX |
| 1:25–1:35 | Tonight-aware | Main Street Lights card shows "Closed Fri Dec 4 for Midnight Madness. Using the river road." | "Grok checks tonight. If a road closes, it picks another." | Functionality |
| 1:35–1:42 | Postcard | Ride ends, postcard: one photo, route name, one line | "Every ride ends with a postcard." | Completeness |
| 1:42–1:54 | **Robotaxi mode** | Toggle on driver console. Console becomes fleet + rider co-pilot. Card "Taking the river road" executes with no driver | "With Tesla Robotaxi, there is no driver. Grok becomes the car's guide." | Feasibility (future), UI/UX |
| 1:54–2:00 | Close | Architecture diagram (2 apps, 2 back ends, 2 workflows), logo, team names | "The Long Way. Built with Cursor and Grok." | Architecture, Completeness |

Recording rule: 2 full takes of each shot, live. Record at 390x844 for phone shots, 1440x900 for split screen.

---

## 3. Screens: one primary action each

Primary action = the only filled (gold) button. Everything else is secondary (hairline).

### Rider (customer interface)

| Screen | Primary action | Must show |
|---|---|---|
| R1 Home | Destination field ("Where to?") | Map hero; returning-rider line from memory; 3 context chips |
| R2 Plan (concierge) | **Start this ride** | Map with gold route on the asphalt; route card (road + reason + "+N min"); scenic pins; 1 Grok line |
| R3 Ride in progress | Chip row (**More nature** / More lights / Quieter / Straight there) | Live car position; route redraw + pin "ding" on change; ETA |
| R4 Route preview (glide) | **Play the drive** | Photorealistic 3D glide on the route polyline; Street View stops at sights |
| R5 Arrived / postcard | **Save postcard** | One photo, route name, one line, thin gold rule |
| R6 Settings | Theme toggle (light / dark) | Memory on/off; clear memory |

### Driver (employee interface)

| Screen | Primary action | Must show |
|---|---|---|
| D1 Queue | **Accept ride** | Rider first name, pickup (S State St at the Union curb), route name, extra minutes |
| D2 In-ride | (none filled until a change) | Map; next turn as verb + street, ≥ 24 pt |
| D3 Take this way card | **Take it** (secondary: Keep this way) | "Turn right on Huron River Dr." Map stays visible; 150 ms state change only |
| D4 Ride complete | **Next ride** | Fare, minutes, rider note |

### Robotaxi layer (future, Tesla brand)

| Screen | Primary action | Must show |
|---|---|---|
| X1 Robotaxi mode toggle (on D1) | **Switch to Robotaxi** | Tesla Robotaxi label; short line: "No driver. Grok guides the car." |
| X2 Fleet console | **Assign route** | 3 simulated cars on the map, each on one of the 5 routes; status per car |
| X3 Rider co-pilot (in-car screen) | **Change route** (opens R3 chips) | Car's own view: same glide + same "Take this way" card, executed automatically with a 3 s countdown |

---

## 4. Work breakdown: independent tasks

Rules for every task:
- Own worktree + branch. Base branch given below. Only edit files in the "Owns" list. Need a change outside it? Write it in your report; do not make it.
- Read `routes.json` (copy to `data/routes.json` in the app only in T1; others import from there after T1 lands, or read the box copy until then).
- No xAI calls. No secrets in logs or screenshots.
- Report in STE: what changed, screenshots (paths), what is not done.
- Done = all acceptance screenshots captured and checked. Map lines on the asphalt.

### T1: Street glide (top priority, D5)
- **Skills:** animate, betterUI, agentation.
- **Base:** PR #4 branch `cursor/cinematic-route-glide-983c`, rebased onto main.
- **Scope:** `/preview?route=<id>` glides along the real `encodedPolyline` of each of the 5 routes: Map3DElement photorealistic 3D camera fly-along (heading = bearing of the next segment, tilt 60–67°, range 300–500 m), pause at each `sights` entry and cross-fade into Street View at the nearest panorama, then continue. Play / pause / scrub. Fallback when 3D tiles fail: 2D Google map with the moving gold dot, never a blank tile.
- **Owns** (paths are indicative; confirm in the repo tree, keep ownership disjoint): `app/preview/**`, `components/glide/**`, `lib/polyline.ts`, `data/routes.json`.
- **Acceptance (screenshots):** for each of the 5 routes, 3 frames (start, mid, a sight) where the camera is over the road named on the card; 1 Street View frame per route; a 3 s screen clip of the glide; fallback frame with 3D disabled. Lead agent checks every frame against the route map.
- **Depends on:** nothing. R2/X3 embed it later through `<RouteGlide routeId>` (export this component).

### T2: Rider experience + motion
- **Skills:** betterUI (full audit vs brief section 8), animate, STE (copy), agentation; reference: Tesla app home / controls screens.
- **Base:** PR #5 branch `cursor/grok-concierge-live-map-611b`.
- **Scope:** R1–R3, R5, R6. Draw the 5 routes from `routes.json` (replace any old route sketch). Winning-moment rider side: "More nature" → pins drop with "ding" sound (≤ 400 ms, staggered 120 ms), gold line redraws to River Road, one Grok line. Returning-rider memory line. Tonight-aware: Main Street Lights shows the Midnight Madness fallback for Fri Dec 4 5 PM–midnight. Postcard. Scripted Grok replies rewritten in STE.
- **Owns:** `app/(rider)/**` or `app/page.tsx` + rider routes, `components/rider/**`, `components/map/**`, `lib/concierge/**`, `public/sounds/**`.
- **Acceptance:** 390x844 shots of R1 (new + returning), R2 for each of the 5 routes (line on road), R3 before/after "More nature", R5, R6 light + dark; 3 s clip of pin ding + redraw; section 8 checklist pasted with pass/fail per line.
- **Depends on:** nothing to start. Uses T1's `<RouteGlide>` for R4 after T1 merges (placeholder button until then).

### T3: Driver console + Robotaxi mode
- **Skills:** betterUI, animate (one 150 ms state change only, P7), STE, agentation; reference: Tesla Robotaxi app ride screens + Tesla in-car display.
- **Base:** main after #3 merges (until then, `cursor/scenic-dusk-redesign-6892`).
- **Scope:** D1–D4 and X1–X3. "Take this way" card reads the plan-change event already emitted by #5 (`/plan`). Robotaxi toggle: console becomes fleet view (3 simulated cars moving along 3 of the 5 polylines) and rider co-pilot (auto-take with 3 s countdown). Tesla Robotaxi label and wordmark used as text; no fake Tesla UI claims.
- **Owns:** `app/driver/**`, `app/robotaxi/**`, `components/driver/**`, `components/robotaxi/**`, `lib/fleet-sim.ts`.
- **Acceptance:** shots of D1, D2, D3 (with map visible behind card), D4, X1, X2 (3 cars, each on a road), X3 countdown; split-screen shot of R3 and D3 at the same moment; every button on these screens tapped once in a recorded clip.
- **Depends on:** event contract from #5 (read only). Embeds T1's glide in X3 after T1 merges.

### T4: Workflows, back end, completeness
- **Skills:** STE (workflow logs and error text), agentation (bug notes), betterUI (empty and error states only).
- **Base:** main after #3 (signed webhooks live there).
- **Scope:** Live end-to-end test of `the-long-way-intake-workflow-1` and `the-long-way-dispatch-workflow-2` through the cloudflared tunnel (X-LongWay-Signature in, X-Agent-Key callback back). Add a visible **workflow log** panel (staff-only route) for the video insets. **Demo reset** button that reseeds SQLite to the demo start state (returning rider "Kevin", last ride = Arb). Button-completeness pass: crawl every screen, list every button, confirm each one does something; fix dead ones in back-end/API code, file front-end ones to T2/T3.
- **Owns:** `app/api/**`, `lib/db/**`, `lib/webhooks/**`, `app/ops/**`, `scripts/**`, seed data.
- **Acceptance:** screenshots of both workflow runs succeeding (log panel + Grok Bot run), a reset → fresh demo state shot, `BUTTONS.md` table (screen, button, result, pass/fail) with 0 fails.
- **Depends on:** #3 merged. Tunnel and Grok Bot routines alive (lead agent keeps the tunnel up).

### T5: STE copy deck, writeup, video kit
- **Skills:** STE (owner of the copy standard), agentation (collect Kevin's copy notes); reference: Tesla brief section 6.
- **Base:** PR #2 branch `cursor/submission-writeup-f2d2`.
- **Scope:** `docs/COPY.md`: every user-facing string in STE, per screen (T2/T3 apply it). Refresh writeup: bot templates for both workflows, architecture diagram (rider FE/BE, driver FE/BE, 2 webhooks, Grok Bot, Google Maps), honest "prototype: scripted Grok, live xAI behind a flag" note, Robotaxi future section. Video kit: shot list from section 2, VO script, end-card diagram PNG.
- **Owns:** `docs/**`, `README.md`, `video/**`.
- **Acceptance:** rendered diagram PNG checked; writeup renders on GitHub; VO script reads in ≤ 2:00 aloud (timed).
- **Depends on:** nothing. Final screenshots from T1–T4 are dropped in at the end.

### Merge order (PR stack)

1. **#3** dusk redesign + light/dark + signed webhooks → main. (Base for everything.)
2. **#5** concierge (stacked on #3) → retarget to main after #3, then merge including T2 commits (T2 works on this branch).
3. **T1 / #4** glide → rebase on main, merge.
4. **T3** driver + Robotaxi → merge.
5. **T4** workflows + completeness → merge (last code merge so its button pass covers everything; rerun the pass after merge).
6. **T5 / #2** docs + video kit → merge last.

Each merge needs Kevin's OK (D8). After each merge: pull on the Mac, restart dev server on 4721, 2-minute smoke test (R1 → R3 → D3).

### Timeline (today, ET)

| Time | Work |
|---|---|
| 2 AM–10 AM | T1–T5 in parallel |
| 10 AM–12 PM | Kevin reviews; merges 1–3 |
| 12 PM–2 PM | Merges 4–6; full button pass; live E2E |
| 2 PM–3 PM | **Manual refine with agentation (1 hour):** Kevin marks up the live app; each note goes to its owning agent; fixes only, no new features |
| 3 PM–4 PM | **Live-demo rehearsal:** two full runs of the section 2 storyboard on the live app with a stopwatch; fix any stumble; demo reset between runs |
| 4 PM–7 PM | Record takes, edit, VO, export ≤ 2:00 |
| 7 PM–9 PM | Writeup final, submit with buffer |

---

## 5. Criteria checklist (honest, as of 1:31 AM ET Dec 1)

| Criterion / rule | Status | Evidence / gap |
|---|---|---|
| Customer interface, FE + BE | **Partial** | Rider app + API routes + SQLite exist; concierge in #5 (unmerged); scenic routes not wired into the app |
| Employee interface, FE + BE | **Partial** | Driver view exists; "Take this way" card in #5; queue/complete screens need Tesla-brief pass; Robotaxi layer missing |
| Two Grok Bot webhook workflows | **Partial** | Both routines exist; signature verification in #3 (unmerged); live end-to-end run not done |
| Built with Cursor, fresh code | **Done** | All code from Cursor agents in kevinyjn1/grokathon |
| Feasibility | **Partial** | 5 real routes on real roads (Google Routes geometry, checked); glide and Robotaxi story not shown yet |
| Functionality | **Partial** | Scripted iteration, memory, postcard in #5; not merged, not tested on Mac with routes |
| Architecture | **Partial** | 2 apps + 2 workflows designed; diagram stale in #2 |
| Grok usage | **Partial** | Grok Bot runs both workflows; in-app Grok is scripted (D7). Risk: judges want live Grok (see section 6) |
| UI/UX | **Partial** | Dusk redesign (#3); Tesla brief written; betterUI audit not done; Kevin rates current visuals weak |
| Street glide visuals | **Missing** | #4 glides an old sketch; not on the 5 polylines; 3D untested with real key |
| Completeness ("every button works") | **Missing** | No button audit yet (T4) |
| 2-minute video | **Missing** | Storyboard in section 2; B-roll ready |
| Writeup (bot templates + architecture) | **Partial** | #2 exists, stale |

---

## 6. Risks and cuts

| Risk | Mitigation |
|---|---|
| Photorealistic 3D tiles fail or stutter on the Mac | T1 2D fallback with moving dot; record glide shot separately in best take |
| Merge conflicts across the stack | Strict file ownership (section 4); merge order fixed; rebase, do not merge main into branches |
| Webhook tunnel dies during recording | Record workflow insets early (after merge 1); keep a backup recording |
| Judges mark "scripted Grok" down | Writeup: Grok Bot runs both live workflows; in-app Grok is deterministic for demo safety; `XAI_CONCIERGE` flag shows the live path exists |
| Map line off-road again | Every map screenshot checked against the route; any off-road frame fails the task |
| Kevin unavailable to approve merges | Batch merges at 10 AM and 12 PM checkpoints |

**Cut order if time runs short** (cut from the top):
1. X2 fleet console (keep X1 toggle + X3 auto-take only).
2. R6 extras (keep theme toggle only).
3. Street View stops in glide (keep 3D fly-along).
4. Postcard sharing (keep display only).
5. Tonight-aware closure (keep as a static card in the video).
**Never cut:** the winning moment, both live workflows, the glide on River Road, the button pass, the rehearsal.

---

## 7. Open questions for Kevin (max 3)

1. **Who narrates and is Dennis building anything?** Who records the VO, and which files is Dennis touching, so no task collides with his code?
2. **Tesla brand level:** OK to use the Tesla "T" logo and "Robotaxi" name in the app and video, or only text ("Built for Tesla Robotaxi")? Logo use is a trademark risk.
3. **Merge authority:** can the lead agent merge each PR in the section 4 order once its acceptance screenshots pass and you have seen them, or do you want to press merge yourself each time?

### Note on tools
- **agentation:** Kevin annotates the running app (screenshot + circle + note, or the agentation browser overlay if installed on the Mac); the lead agent routes each note to the task that owns the file.
- **Paradev:** not yet confirmed which product this is; the lead agent is researching it. Not a blocker for any task.

## Owner interview answers (locked 1 Dec 2026, 12:08 PM ET)
- Hero user: a U-M student unwinding after finals.
- Judges' first feeling: "that's beautiful".
- Visual direction: cinematic. Full-bleed real Street View photos of the actual roads (Huron River Dr, Barton Pond, South Main lights, the Arb, Geddes), cached server-side. Restrained type over imagery. Tesla-level restraint. No illustrations or generic gradients.
- Robotaxi: closing 20-second future beat only.
- Driver: glanceable 2-second brief, big buttons.
- Business model: left out entirely (no prices in UI).
- Annoyance: everything. All screens redesigned from scratch.
- Walkthrough MP4s arrive later at ~/grokathon/walkthrough/<route-id>.mp4.
