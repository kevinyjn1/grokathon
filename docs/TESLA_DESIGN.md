# The Long Way — Tesla-informed design brief

**Status:** Opinionated working brief for the rider mobile app, driver app, and scripted Grok concierge.  
**Audience:** Engineer and designer agents who will restyle screens, rewrite copy, and verify the result with screenshots.  
**Date:** 1 December 2026  
**What this is not:** A Tesla skin. Do not copy Tesla’s Electric Blue, Universal Sans, or car-hero layout. Translate the *principles*. The product stays a night-time Ann Arbor scenic ride: dark South Main, gold light, a live map, and a calm local in the chat.

---

## 1. How to read the research

Tesla does not publish a public “mobile first principles” doc. The principles below are synthesized from:

- Tesla’s own designers (Franz von Holzhausen, Brennan Boblett, Javier Verdura, Manny Becerra on the Tesla Design System)
- Observed structure of the official Tesla iOS/Android app
- Independent teardowns and heuristic reviews
- Critical in-car UX research (especially Nielsen Norman Group) — we take the *failures* as seriously as the praise
- Apple Human Interface Guidelines, where Tesla’s restraint already overlaps with what a good iOS-class mobile app must do

Every quotation is attributed and linked. If a sentence is not in quotation marks, it is this brief’s interpretation, not a Tesla or Apple quote.

---

## 2. Source principles (with quotes)

### 2.1 First principles, not analogy

Musk’s first-principles habit is the stated design culture. Business Insider, reporting a conversation with von Holzhausen:

> “Musk embraces something called ‘first principles thinking’ and has made it into a mantra at Tesla. The idea is to avoid thinking by analogy — let’s make this car look like that car, just sort of different or better — and instead deal with problems by stripping them down to the core and working your way up.”  
> — [Matthew DeBord, *Business Insider*](https://www.businessinsider.com/how-tesla-designs-cars-to-look-so-good-2017-11)

Von Holzhausen’s applied version of that, in the same piece, is *efficiency* plus a non-negotiable: every Tesla has to be beautiful, because beauty is chosen as a first principle, not a cost add-on.

Javier Verdura (Tesla’s global director of product design), in a translated interview, describes the same culture:

> “The worst possible answer in a Tesla meeting is that something was designed that way because that is how it was done at another brand.”  
> — [Startupeable interview with Javier Verdura](https://startupeable.com/en/tesla-javier-verdura/) (Spanish interview, English notes)

He also cites a Tesla mantra, “the best part is no part,” and the method: “distill the product down to the most basic from first principles and build from there.” Same source. Treat the wording as a translation, not a courtroom transcript.

**For The Long Way:** Do not start from “what a ride-share screen looks like.” Start from what is true: a rider wants a *better* way to a campus place, at night, in Ann Arbor; a driver needs one glance and one decision; Grok is a local, not a chatbot chrome kit.

### 2.2 Less is more — remove excess controls

Von Holzhausen on the Model 3 interior, at the Petersen Automotive Museum:

> “It’s based on the idea of minimalism, that less is more. Extra buttons, extra switches are just excess.”  
> — [Los Angeles Times](https://www.latimes.com/business/autos/la-fi-hy-tesla-design-chief-20180502-story.html) (same remarks also reported by [AP News](https://apnews.com/article/technology-business-1b20447a76af4acbadde752b5746be3c))

And in *Wired*:

> “Everything that we do at Tesla has to be beautiful. We worked to take away things that aren’t necessary, to make a clean, minimalistic interior.”  
> — Franz von Holzhausen, [Jack Stewart, *Wired*](https://www.wired.com/story/i-drove-a-tesla-model-3/)

**For The Long Way:** Every label, chip, icon, and card must earn its seat. If it does not help the rider choose a scenic way or help the driver act, delete it.

### 2.3 Beauty is not design unless it works

At the same Petersen conversation, von Holzhausen tied the language back to Bauhaus:

> “Tesla is really about form and function working together. You can create something beautiful, but if it’s not functional, is it really design?”  
> — [Car Design News, Pixar interviews Tesla](https://www.cardesignnews.com/designers/pixar-interviews-tesla-at-la-conference/450593)

He also said they “returned to the basics of function and form,” and that the electric layout let them design a purer passenger “opportunity space.”

**For The Long Way:** A gold theme and a moody map are worthless if the line is not on a real road, the primary button is unclear, or “Ross School of Business” loops the same question. Visuals are verified against function, not the other way around.

### 2.4 The screen (and the map) is the hero

Von Holzhausen:

> “We wanted to create a beautiful minimalist statement with the design of the Model 3. The design, the materials, the touch screen. The touch screen draws you in, becomes the centre of the design.”  
> — [Car Design News](https://www.cardesignnews.com/designers/pixar-interviews-tesla-at-la-conference/450593)

Later, at Summit Detroit (June 2025):

> “The screen is the hero of the interior. If you remove the steering wheel, you’re left with this beautiful, clean, simple aesthetic that’s basically a hallmark of all of our Tesla interiors — focused around the center screen and the interaction of that.”  
> — [Franz von Holzhausen, Summit Detroit](https://summit.co/videos/autonomous-vehicles-reusable-rockets-and-humanoid-robots-with-franz-von-holzhausen-kiko-dontchev-1zgKydvYqeg3JujWvCMzov)

The Tesla *mobile* app uses the same idea: a dark, minimal canvas whose hero is a live 3D model of *your* car, with large status and the four most-used controls directly under it. Independent teardowns agree on the structure:

> “The design is minimal and dark, with a hero rendering of the user’s car, large status indicators, and tap-to-control panels… presenting real-time device state, prioritizing the most-used controls, and conveying premium brand identity through restraint.”  
> — [dezzayn, Tesla app screens](https://dezzayn.com/apps/tesla)

> “The 3D car model… doubles as a status report. This frees users from reading heavy labels and lets the visual do most of the interpretation.” High-frequency actions “sit right below the model because that’s the moment users naturally look for interaction.”  
> — [UX Snaps, Tesla App UI Breakdown](https://www.uxsnaps.com/vehicle-dashboard)

**For The Long Way:** The live map is our center screen. Status (where we are, which scenic route, how much longer than the direct drive) should be readable from the map and a single line of type, not a paragraph. Chat is a companion, not the hero, except on the planning turn when Grok is asking one question.

### 2.5 Context: show only what is useful now

Brennan Boblett, then Tesla’s User Interface Manager, on how Tesla defines UX:

> “HMI should be empowering, not typical. We take the small, little things you do all of the time and make them a bit more of a pleasure. It’s those little nuances and attention to details that we rally behind.”  
> — [UX Magazine interview](https://uxmag.com/articles/teslas-groundbreaking-ux-an-interview-with-user-interface-manager-brennan-boblett)

And the operating rule:

> “It’s all about understanding the context of each user scenario and presenting them the most useful options.”  
> — same interview

His five adjectives for the cockpit strategy: innovative, intelligent, inspiring, sophisticated, empowering. On “sophisticated”:

> “This is a premium car and, therefore, it also should have a premium user experience. That starts, first and foremost, with the vehicle being smart on your behalf and offering solutions that are likely what you need at that given moment.”  
> — same interview

UX Snaps observed the same pattern in the phone app: system prompts “appear only when they matter. They sit in their own block instead of mixing with controls.”

**For The Long Way:** Chips, tonight-aware stops, “Welcome back,” and the driver’s “Take this way” card are contextual, not always-on chrome. Midnight Madness (Main St closed Friday 4 Dec, 5 PM–midnight) is a context rule, not a footnote.

### 2.6 Communicate, don’t decorate

A 2020 heuristic review of the Tesla Model 3 app, using Nielsen’s “aesthetic and minimalist design”:

> “The Look and feel of the app help users to quickly navigate from one item to another. It also follows basic standards of visual design that is focused on the essentials. The system is created to communicate, not to decorate.”  
> — [Diana López, UX Planet](https://uxplanet.org/heuristic-evaluation-tesla-model-3-app-61308d683fd8)

Manny Becerra, writing as a Tesla product-engineering leader when TDS v7 landed in the native app, described the official system as accessibility-first, tokenized, and semantically colored *by role*, not by raw hue:

> “Each semantic color is named based on their role in the UI. These make colors easier to understand and provide theming out of the box.”  
> — [Manny Becerra, TDS v7 and Tesla Native App Adoption](https://mannybecerra.com/posts/tds-v7-launch-and-tesla-native-app-adoption)

An unofficial reconstruction of *tesla.com* (not the in-car OS, not official TDS documentation) is useful only for rhythm: one accent color for the primary CTA, two type weights, 4–8–12–16–24–32 spacing, “Refuse decorative shadow… Tesla’s depth is photographic,” and “Test transitions at 0.33s.”  
— [webdesignhot DESIGN.md inspired by Tesla](https://www.webdesignhot.com/design.md/tesla/)

**For The Long Way:** Depth comes from the night map and photography (route cards, postcard), not from drop shadows, glassmorphism, or extra gold gradients. Color is semantic: gold means *the scenic choice / the primary action*, not decoration on every label.

### 2.7 The product should get better over time

Von Holzhausen on over-the-air software:

> “There’s no other car that truly improves with age. The Model 3 really does this. We call it ‘ageing into the future’.”  
> — [Car Design News](https://www.cardesignnews.com/designers/pixar-interviews-tesla-at-la-conference/450593)

Boblett made the same point from the software side: the dash is upgradeable; common controls stay accessible; the interface adapts to the driver.

**For The Long Way:** Memory and mid-ride iteration *are* the product. Second ride: “Welcome back. Last time you took the Arb and wanted quiet.” Chips rewrite the route without restarting the conversation. The postcard is the thing people keep.

### 2.8 What Tesla gets wrong — and we must not copy

Nielsen Norman Group’s case study of the Tesla touchscreen is the required counterweight. The opening standard:

> “Vehicle controls should be easily accessible and require minimum attention from drivers, while driving-related information should be displayed clearly and understandably.”  
> — [Raluca Budiu, NN/G](https://www.nngroup.com/articles/tesla-big-touchscreen/)

The failures to avoid:

- Soft buttons have no haptic home; “locating a soft button requires us to visually confirm its position.”
- Hiding frequent actions in menus “involves multiple touchscreen interactions… time spent with the UI is time spent ignoring the road.”
- Fitts’s Law: small or far targets take longer. Tesla placed many controls at the bottom of a very large screen, “an area that is next worst possible.”
- What *does* work: a map that stays present and is enriched with the information that actually matters (in Tesla’s case, Superchargers and arrival charge).

López’s heuristic review found a similar mobile miss: when the app cannot connect, “there is no error message that shows any suggestions,” only a last-connected timestamp.

**For The Long Way:** The driver app is a safety surface. One glance, one decision, huge targets, no nested menus, no decorative motion, plain-language recovery when something fails. The rider app can be a little more cinematic; the driver app cannot.

---

## 3. Apple HIG overlap (required, not optional)

The Long Way is a mobile-first web app people will hold in a hand, often in a dark car. Tesla’s restraint already agrees with Apple’s baseline. We follow the HIG explicitly.

**Typography.** Apple: “Use font sizes that most people can read easily.” iOS default body is **17 pt**; absolute minimum is **11 pt**. “In general, avoid light font weights.” Prefer Regular, Medium, Semibold, or Bold; avoid Ultralight, Thin, and Light, “which can be difficult to see, especially when text is small.” Minimize the number of typefaces. Support Dynamic Type so hierarchy holds when text is enlarged.  
— [Apple HIG, Typography](https://developer.apple.com/design/human-interface-guidelines/typography)

**Color and contrast.** Apple: “Judicious use of color can enhance communication… Avoid using the same color to mean different things.” Colors must work in light, dark, and increased-contrast contexts. Accessibility chapter, WCAG AA used by Accessibility Inspector:

| Text size | Weight | Minimum contrast |
|---|---|---|
| Up to 17 pts | All | **4.5:1** |
| 18 pts | All | **3:1** |
| All | Bold | **3:1** |

— [Apple HIG, Color](https://developer.apple.com/design/human-interface-guidelines/color) and [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)

**Layout and targets.** “Order content by relative importance… place the most important items near the top and leading side.” Group related items; use progressive disclosure so the layout is not a pile of choices. Buttons: “a hit region of at least **44×44 pt**.” “Always include a press state for a custom button.”  
— [Apple HIG, Layout](https://developer.apple.com/design/human-interface-guidelines/layout) and [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)

**Motion.** “Add motion purposefully, supporting the experience without overshadowing it. Don’t add motion for the sake of adding motion.” “Aim for brevity and precision in feedback animations.” “In apps, generally avoid adding motion to UI interactions that occur frequently.” “Let people cancel motion.” Under Reduce Motion, reduce automatic and repetitive animations (zooming, scaling, peripheral motion); tighten springs; replace axis transitions with fades; avoid animating depth and blurs.  
— [Apple HIG, Motion](https://developer.apple.com/design/human-interface-guidelines/motion) and [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)

**Cognitive load (Assistive Access guidance, useful for every screen):** “Identify the core functionality… Break up multistep workflows so people can focus on a **single interaction per screen**.”  
— [Apple HIG, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)

---

## 4. Eight principles for The Long Way

### P1 — Start from the ride, not from other apps

Do not clone Uber’s request sheet, ChatGPT’s empty prompt, or Tesla’s car hero. The fundamental truths: the rider is going somewhere on campus or in town; the long way has to be a *real road*; the value is the night, the river, the lights, and a driver who already knows the change. Design up from those.

*Apply:* Route cards lead with the road and the reason (“Huron River Dr past Barton Pond”), not with a generic “Scenic option A.” The home screen is “where to,” not a feature tour.

### P2 — Less is more. The best part is no part.

One primary action per screen. One accent color. Two type weights. No second nav bar, no floating utility chips that compete with the CTA, no settings gear on the ride screen. If a control is rare, put it behind a single overflow, not on the stage.

*Apply:* After a route is chosen, the only filled button is **Start this ride**. Chips are secondary. On the driver in-ride screen, the only filled button during a reroute is **Take it**.

### P3 — The map is the hero; type reports it

The visual is the status. The map, the gold route line, and the pins should be understandable with the sound off and the chat collapsed. Labels are short and confirm what the eye already sees.

*Apply:* A nature pin pops on the map; the chat can say “Nichols Arboretum, on your right,” not a paragraph about nature. Route previews must be on the asphalt — if the line cuts a building or a footpath, the screen is wrong, no matter how pretty.

### P4 — High-frequency actions live under the hero, in the thumb zone

Tesla puts Lock / Climate / Charge / Trunk under the car. We put the next useful action under the map: destination field, **Start this ride**, **Take it**, or **I’m here**.

*Apply:* Primary CTA is full-width, ≥ 48 pt tall, ≥ 16 pt type, sitting in the bottom safe area. Driver targets are even larger (56 pt). Never put the primary action in a top-right icon.

### P5 — Show only what this moment needs

Boblett: present the most useful options for the scenario. First ride is not second ride. Planning is not in-ride. Main Street Lights on a normal night is not Main Street Lights during Midnight Madness.

*Apply:* Default chips depend on context (first plan: “By the river,” “Holiday lights,” “Straight there”). Mid-ride chips shrink to “Quieter,” “More lights,” “End at the Union.” The “Take this way” card appears only when the rider actually changed the plan. Alerts never share a row with controls.

### P6 — Communicate, don’t decorate

López: the system communicates; it does not decorate. Depth is photographic. Gold is a role (primary / scenic), never a texture. No drop shadows, no neon glow, no stock “AI sparkle” on Grok, no all-caps marketing headlines.

*Apply:* Postcard = one photograph, one route name, one line of type, a thin gold rule. Chat bubbles have no gradient. Chips are hairline strokes until selected.

### P7 — The driver glance is sacred

NN/G is the law for the employee app. Minimum attention. Large targets. No menus for frequent actions. If the rider changes the route, the driver sees a verb and a street, not a chat log.

*Apply:* “Turn left on Geddes. Stay on the Arb route.” One card. Two actions: **Take it** / **Keep this way**. 2–4 words on the button. No animation except a single 150 ms state change. Map remains visible behind or beside the card.

### P8 — Remember, then get out of the way

“Ageing into the future” for us is memory and iteration, not more UI. Grok speaks like a calm person who already knows last time’s ride. The app should feel quieter on the second use, not busier.

*Apply:* Returning rider home: “Back to the Arb, or somewhere new?” not “Where are you headed?” again. After the rider says “more nature,” pins ding on the map and the route updates; Grok does not ask them to confirm they said nature.

---

## 5. Type, spacing, color, motion

### 5.1 Typeface

Use a single sans: **`ui-sans-serif, system-ui, "SF Pro Text", "Inter", sans-serif`**. Inter is the web fallback (same geometric, highly legible family Tesla’s marketing type evokes, without pretending we have a Universal Sans license). Do not mix a display serif into the UI. The postcard may use the same family at display size; that is enough distinction.

Weights allowed: **400** and **500** only. **600** is reserved for the numeric status (ETA, “+17 min”) and the primary button label. No 300, no italics in the UI, no all-caps except a 11 px section label if absolutely needed (prefer sentence case).

### 5.2 Type scale (iOS-class, 390-wide mobile)

Sizes are CSS `px` at 1×, which match Apple’s pt at the default Dynamic Type size. Body is 17, not 14. Line length in chat and cards stays under ~40 characters when possible.

| Token | Size / weight | Line height | Use |
|---|---|---|---|
| `display` | 32 / 500 | 1.15 | Ride complete, postcard title. Once per flow, not on home. |
| `title` | 22 / 500 | 1.25 | Screen title if there is no hero visual. Rare. |
| `headline` | 17 / 500 | 1.30 | Route name, Grok’s lead sentence, driver instruction. |
| `body` | 17 / 400 | 1.40 | Chat, descriptions. Default. |
| `callout` | 15 / 400 | 1.35 | Secondary explanation under a route name. |
| `caption` | 13 / 400 | 1.30 | “23 min · 17 more than direct.” Meta only. |
| `micro` | 11 / 500 | 1.20 | Timestamp, “Grok,” section label. Never body copy. |
| `button` | 17 / 600 | 1 | Primary and driver CTAs. |
| `chip` | 15 / 500 | 1 | Suggestion chips. |

Rules:

- Do not set body below 17, or captions below 13, except `micro` at 11.
- When the system font size increases, body and headlines grow; chrome (tab labels, timestamps) may grow more slowly, but nothing may clip or overlap.
- Tracking: default. No tightened display tracking below −0.02 em.
- Tabular lining figures for times and distances (`font-variant-numeric: tabular-nums`).

### 5.3 Spacing and layout

Use an 8-point grid, with 4 px only for icon padding.

| Token | px | Use |
|---|---|---|
| `s1` | 4 | Icon inset |
| `s2` | 8 | Chip padding, tight stacks |
| `s3` | 12 | Bubble padding, related items |
| `s4` | 16 | Page gutter (all screens) |
| `s5` | 24 | Between a hero and its CTA, between sections |
| `s6` | 32 | After a completed block (end of chat turn + CTA) |
| `s7` | 48 | Bottom safe-area reserve for the primary button |

Radius: **4** for chips and small controls, **12** for cards and chat bubbles, **999** only for the primary pill if it is a single action (prefer 12 on rectangular full-width CTAs so the thumb target feels like a bar, not a candy). No 24+ “swoosh” radii.

Hit targets: **44×44 minimum** (Apple); **48×48** for rider primary; **56×56** for driver primary. Adjacent chips have at least 8 px of clear space but a combined row may scroll horizontally.

Safe area: never hide the CTA behind the home indicator. Map extends edge-to-edge; controls float *over* it in a bottom sheet, not in a forest of overlaid icons.

### 5.4 Color and contrast (night-first, gold accent)

South Main at night is warm — sodium and holiday light — not Tesla showroom cold. Backgrounds are near-black with a slight warm bias. **Gold is the only accent.** Do not introduce Tesla Electric Blue (`#3E6AE1`), lime “AI” green, or a rainbow of pin colors. Pins share gold; a tiny monochrome icon inside the pin carries the meaning (tree, lights, school).

| Token | Hex | Role | Contrast notes (WCAG) |
|---|---|---|---|
| `bg` | `#0E0F12` | App night background | — |
| `surface` | `#171A20` | Sheets, cards (this is the carbon dark used on tesla.com reconstructions; we reuse the value, not the brand) | — |
| `surface-2` | `#22262E` | Raised row, selected chip fill at 8% gold, driver card | — |
| `text` | `#F3F0E8` | Primary text | 16.8:1 on `bg`, 15.3:1 on `surface` |
| `text-2` | `#B8B3A6` | Secondary | 9.2:1 / 8.3:1 |
| `text-3` | `#9A958A` | Captions, timestamps | Keep ≥ 4.5:1 on `surface` |
| `gold` | `#C9A24A` | Scenic line, selected chip stroke, pin, focus ring, “the long way” | 8.0:1 on `bg`, 7.3:1 on `surface` — may be used for **large** or **semibold** labels, not as the only cue |
| `gold-bright` | `#D4B45A` | Pin ding flash, postcard rule | 9.6:1 on `bg` |
| `on-gold` | `#171A20` | Text and icons on a gold button | 7.3:1 on `gold` |
| `danger` | `#E0544A` | Destructive / blocked road only | Never for decoration |
| `ok` | `#8FBF88` | “On the way,” arrived. Use sparingly | Confirm ≥ 4.5:1 if used at body size |
| `line-mute` | `#3A3D44` | Dividers, unselected chip stroke | Do not use for text |

Hard rules:

1. **Never put `text` (`#F3F0E8`) on `gold`.** That pair is ~2.1:1 and fails. Gold buttons use `on-gold`.
2. **Never use gold alone to mean something.** Pair it with a label or icon (color-blind safe).
3. **Do not use gold for body copy.** Body is `text`. Gold type is for the scenic delta (“+17 min”) and selected chips.
4. Unselected chips: `text-2` on transparent with `line-mute` stroke. Selected chips: `gold` stroke, `gold` at 12% fill, `text` label.
5. Light theme, if still required in Settings: invert surfaces to warm paper (`#F3F0E8` bg, `#171A20` text), keep the same gold, and re-check every pair. Increased contrast: push `text-2` toward `text`, and darken gold buttons to `#B8912E` with `on-gold` still at `#171A20`.
6. Map tiles: use a dark, low-chroma basemap. The gold route must remain the brightest path on screen. Do not let Google’s default POI rainbow compete; hide business labels that are not stops.

### 5.5 Motion

Default easing: a standard ease-out curve, `cubic-bezier(0.22, 1, 0.36, 1)`. No bounce, no spring overshoot unless Reduce Motion is off *and* the motion is the pin ding (and even then, one undershoot at most).

| Event | Duration | Notes |
|---|---|---|
| Button / chip press | **120 ms** | Opacity or 1–2% scale down. Required press state. |
| Chip select, tab, toggle | **180 ms** | Color and stroke only. |
| Bottom sheet / card present | **320 ms** | Matches the 0.33 s tesla.com reconstruction rhythm. Ease-out. Cancellable. |
| Pin “ding” on the live map | **200 ms** appear + **400 ms** settle | Scale 0.6→1.0, gold flash to rest, optional single haptic. **No loop. No second bounce. Max 3 pins staggered 80 ms apart**, then stop. |
| Route line draw | **700 ms**, once | Trace the polyline; then it is static. If the route updates, morph in 400 ms, do not replay the whole drama. |
| Scenic glide / 3D preview | User-started, **cancellable immediately** | Never autoplay with sound. No more than one orbit. |
| Driver “Take this way” card | **150 ms** fade + 4 px rise | No zoom. Must be readable on frame one. |
| Postcard generate | **400 ms** fade of the still | The photo is the motion. |

Reduce Motion (`prefers-reduced-motion: reduce`):

- No pin scale, no route trace, no 3D glide autoplay.
- Pins and cards **fade** in 150 ms at final size and position.
- No staggered ding; show all pins at once.
- Keep press-state opacity (that is feedback, not spectacle).

Do not animate anything the user does every few seconds (typing in chat, map panning, driver heading updates beyond a smooth 60 fps position lerp).

---

## 6. Copy and voice

### 6.1 Voice

Grok, in this app, is a calm Ann Arbor local who already has the wheel in mind. Not a concierge robot, not a travel-brochure, not a startup landing page.

- Sentence case. Contractions are fine. One idea per sentence.
- Prefer nouns you can see: *the river, the Arb, the lights on Main, the Union curb.*
- Prefer verbs a driver can do: *Turn left. Stay on Geddes. Pull to the curb.*
- No “Let’s…”, no “Awesome!”, no “I’ve gone ahead and…”, no “How can I help you today?”, no emoji in the product UI (a single ding *sound* is enough).
- Numbers are concrete: “23 minutes, 17 more than the direct drive,” not “a slightly longer scenic option.”
- Memory is a short clause, not a biography: “Last time you wanted it quiet.”
- When something fails, say what happened and what to do. Never fail silently (López’s Tesla-app miss).

Driver copy is even leaner: **verb + street or place.** Maximum two short lines on a card. Buttons are 1–3 words.

### 6.2 Before → after

| Surface | Before (reject) | After (use) | Why |
|---|---|---|---|
| Rider home, first visit | Where are you headed? | **Where to?** | Tesla-level brevity. The field is the question; the headline should not lecture. |
| Rider home, returning | Where are you headed? | **Back to the Arb, or somewhere new?** | Boblett: offer what this person likely needs. Memory is the product. |
| Empty destination loop (the Ross bug) | (repeats) Where are you headed? | **Ross School of Business. I’ll take you the Hill Street way — past the Rock and the old houses.** + **Start this ride** | Recognize the place. Never re-ask a place you understood. |
| Chip | more nature | **By the river** | Concrete, local, visible on the map. |
| Chip | more lights | **Holiday lights** | Tonight-aware; matches Main Street Lights. |
| Chip | longer | **Take the long way** | That’s the name of the product. “Longer” sounds like a penalty. |
| Chip | straight there | **Go direct** | Verb + outcome. |
| Mid-ride chip | more nature | **Stay by the trees** | In motion, speak in place, not in category. |
| Grok, after a chip | Sure! I can add more nature places for you 😊 | **Nichols Arboretum and Furstenberg are on the way.** | Status first. The pins ding; the sentence confirms. |
| Route card title | Scenic Route 2 | **Arb & River** | A name people can say out loud. |
| Route card meta | 12 min scenic experience | **12 min · 6 more than direct** | Honest tradeoff. Respect both kinds of rider (UX Snaps’ battery % vs miles lesson). |
| Route card body | Enjoy a beautiful journey through nature and campus landmarks. | **Geddes along the Arb, then Fuller past Furstenberg.** | Roads, not adjectives. |
| Primary CTA, planning | Confirm Destination / Submit / Continue | **Start this ride** | One verb, this ride. |
| Primary CTA, home | Get Started / Plan your journey | **Plan a ride** | Everyday words. |
| Driver queue heading | Incoming Ride Request | **Pickup at the Union curb** | Place first. |
| Driver queue CTA | Accept Ride | **On my way** | Present tense, already in the work. |
| Driver reroute card | Take this way | **Take it** as the button; the card title is the instruction: **Turn left on Geddes.** | “Take this way” is vague in a moving cabin. The street is the information. |
| Driver reroute sub | The rider has updated their preferences to include more nature. | **Rider asked for the Arb.** | Seven words, none of them “preferences.” |
| Driver keep option | Decline / Ignore | **Keep this way** | Affirms the current plan; not a rejection. |
| In-ride rider status | Your ride is in progress | **On the Arb & River · 8 min to Ross** | Status you can glance. |
| Arrival | You have arrived at your destination! | **Ross, on your left.** | Place, side of the car. |
| Error, no route | Something went wrong | **Couldn’t draw that route. Try Ross, the Union, or North Campus.** | What failed, what to do. |
| Error, driver offline | Error 503 | **You’re offline. I’ll hold this pickup for a minute.** | Human, next step. |
| Postcard title | Your Long Way Memory ✨ | **Arb & River · tonight** | The ride is the title. |
| Postcard body | Thanks for riding with The Long Way, your AI scenic concierge! | **Geddes along the Arb, then Fuller to Ross. You asked for quiet.** | What happened. Keepable. |
| Settings theme | Enable Dark Mode Toggle | **Lights** — **Night** / **Day** | In this product, night is the default, not a feature flag. |

Chip set to ship (sentence case, 1–3 words):

- Planning: `By the river` · `Holiday lights` · `Past the Arb` · `Take the long way` · `Go direct`
- Mid-ride: `Stay by the trees` · `More lights` · `Quieter` · `End at the Union`
- Never more than **four** chips on screen. If you need a fifth, you have not chosen.

---

## 7. One-primary-action layouts

All five screens share a spine: **status at the top, hero in the middle, one primary action in the thumb zone.** Secondary actions are ghost or text. Nothing important lives only in a gesture.

### 7.1 Rider home

```
[ Night map, full bleed, dim ]
[ If returning: small gold route ghost of last ride ]

┌ bottom sheet, surface ─────────────────────┐
│  Back to the Arb, or somewhere new?        │  ← headline 17/500
│  ┌─────────────────────────────────────┐   │
│  │  Union, Ross, North Campus…         │   │  ← the ONE input
│  └─────────────────────────────────────┘   │
│  [ By the river ] [ Holiday lights ]       │  ← optional, 2–4 chips
│                                            │
│  [        Plan a ride        ]             │  ← only filled button
└────────────────────────────────────────────┘
```

- Primary action: commit a place (**Plan a ride**, or the field’s keyboard Go).
- No hamburger, no “features” carousel, no stacked marketing.
- If a destination is recognized, skip the empty re-ask and go to planning with the route already chosen.
- Visual check: only one gold-filled button. Map is visible above the sheet. Sheet height is ≤ 45% of the viewport at rest.

### 7.2 Concierge planning

```
[ Map, top 50–55%. Gold route already drawn. Pins may ding. ]

┌ sheet ─────────────────────────────────────┐
│  Arb & River                               │
│  12 min · 6 more than direct               │
│                                            │
│  Grok  Geddes along the Arb, then Fuller   │
│        past Furstenberg.                   │
│        [ Stay by the trees ] [ Go direct ] │
│                                            │
│  [       Start this ride       ]           │  ← the ONE filled button
│  Take a quieter street                      │  ← text-only secondary
└────────────────────────────────────────────┘
```

- Chat is a *column of short turns* under the map, not a full-screen messenger that hides the route.
- Chips iterate the route in place; the line morphs; pins ding. Do not push a new “here are your options” list of five cards unless the rider asks to switch routes.
- If they must compare, show at most three route rows, one of them selected, and the filled button still reads **Start this ride**.
- Visual check: the gold line is on roads. The CTA does not cover the destination pin. Grok’s last line is still visible above the button.

### 7.3 Ride in progress (rider)

```
[ Live map, nearly full screen. Gold line. Modest puck. ]

┌ thin top status ───────────────────────────┐
│  Arb & River · 8 min to Ross               │
└────────────────────────────────────────────┘

┌ optional mid-ride sheet, collapsed ────────┐
│  Want a change?                            │
│  [ Stay by the trees ] [ More lights ]     │
│  End the ride                               │  ← destructive, text, not red-fill
└────────────────────────────────────────────┘
```

- There is **no** filled primary button while the ride is going well. The map *is* the screen. This is the Tesla lesson: when the system is doing the work, do not invent a CTA.
- If the rider taps a chip, Grok answers in one line and the map updates. A small toast (“Driver has the new way”) then clears.
- Arrival: status becomes **Ross, on your left.** A single button appears: **View postcard**.
- Visual check: you can read ETA at a glance from 50 cm. No chat history covering the route. No looping animation on the puck.

### 7.4 Driver queue

```
[ Simple dark list or a single next-job map ]

┌ next job card ─────────────────────────────┐
│  Pickup at the Union curb                  │  ← place, 22/500
│  Rider going to Ross · Hill Street way     │
│  8 min                                      │
│                                            │
│  [         On my way         ]             │  ← the ONE filled button
│  Not now                                    │  ← text
└────────────────────────────────────────────┘
```

- One job at a time in the demo. Do not make a dense dispatch table.
- Type is larger than the rider app. No chips. No Grok transcript.
- Visual check: the pickup name is the largest type on the screen. Button is 56 pt tall, full width, gold with dark label.

### 7.5 Driver in-ride

```
[ Nav map, always visible, at least the top 55% ]

┌ instruction bar ───────────────────────────┐
│  Continue on Fuller                        │
│  8 min to Ross                              │
└────────────────────────────────────────────┘

When the rider changes the plan, a card covers the bottom, not the map:

┌ card, surface-2, 150 ms fade ──────────────┐
│  Turn left on Geddes                       │  ← verb + street, 22/500
│  Rider asked for the Arb.                  │
│                                            │
│  [           Take it           ]           │  ← only filled button
│  Keep this way                              │
└────────────────────────────────────────────┘
```

- The card is an interruption with a single decision, like Tesla presenting HomeLink when you enter the geofence: useful now, gone later.
- After **Take it**, the card dismisses and the instruction bar updates. No chat to read.
- Visual check: instruction readable in one glance; two actions only; contrast on the gold button holds in sunlight and in the dark cabin; nothing important is smaller than 15 px.

---

## 8. Screenshot verification checklist

Agents must capture these screens on a 390×844 (or actual iPhone) viewport, dark theme, and **look at the pixels** before calling the work done. Mark each line pass/fail.

### Global

- [ ] Night background is near-black (`bg` / `surface`), not flat #000 with gray Material cards and a blue accent.
- [ ] Only one gold-filled button per screen (except the in-ride rider screen, which has zero).
- [ ] Body type is 17 px / 400, not 13–14 px gray text.
- [ ] No Thin/Light weights, no italics, no emoji, no “Let’s…” marketing copy.
- [ ] No drop shadows, neon glows, or AI sparkles.
- [ ] Page gutter is 16 px. Primary button is not flush to the home indicator.
- [ ] Every tappble control has a visible press state and a ≥ 44×44 hit region (56 px tall for driver CTAs).
- [ ] Gold-on-dark text, if used, is limited to large/semibold labels; body text is `text`, not gold.
- [ ] Gold buttons use dark label (`on-gold`), never white-on-gold.
- [ ] Contrast of body text on its actual background is ≥ 4.5:1 (spot-check in a contrast calculator).
- [ ] `prefers-reduced-motion`: pins and sheets fade only; no scale, no route trace, no auto-glide.

### Rider home

- [ ] Map is visible and is the hero; the sheet does not cover more than ~45% at rest.
- [ ] Headline is the after-copy (“Where to?” or a memory line), not “Where are you headed?”
- [ ] One input, optional chips (≤ 4), one filled button: **Plan a ride**.
- [ ] A known destination (e.g. “Ross School of Business”) does **not** re-ask “Where are you headed?”

### Concierge planning

- [ ] A gold route line is drawn on **public drivable roads**. No Diag, no Arb paths, no building cut-throughs. Compare to a street map.
- [ ] Route name is human (“Arb & River”), with honest timing (“12 min · 6 more than direct”).
- [ ] Grok’s line is one or two sentences, concrete, no cheerleading.
- [ ] Chips use the rewritten labels (`By the river`, not `more nature`).
- [ ] Tapping a nature/lights chip makes pins appear on the map with a single ding (or a fade under Reduce Motion). Pins do not loop.
- [ ] The only filled button is **Start this ride**.

### Ride in progress (rider)

- [ ] ETA and route name are glanceable at the top.
- [ ] Chat history does not cover the route.
- [ ] No primary button until arrival; then **View postcard**.
- [ ] Mid-ride chip updates the line and notifies that the driver has the new way.

### Driver queue

- [ ] Largest type is the pickup place, not “Incoming request.”
- [ ] One filled button: **On my way**.
- [ ] No Grok transcript, no chips, no decorations.

### Driver in-ride + “Take this way”

- [ ] Map remains visible when the reroute card appears.
- [ ] Card title is a verb + street (“Turn left on Geddes”), not the phrase “Take this way.”
- [ ] Button label is **Take it**. Secondary is **Keep this way**.
- [ ] The card is readable on the first frame of the 150 ms fade (screenshot the first visible state, not only the end).
- [ ] After accept, the card is gone and the instruction bar has the new street.

### Postcard

- [ ] One photograph, one title, one sentence, a thin gold rule. No badge pile, no hashtags, no “AI concierge” line.
- [ ] Title looks like **Arb & River · tonight** (or the actual route and time).

### Motion spot-checks (record 3-second clips, not only stills)

- [ ] Pin ding: ≤ 3 pins, staggered ≤ 80 ms, then still.
- [ ] Route draw happens once, then holds.
- [ ] No motion on ordinary typing or map pan besides the map itself.
- [ ] Driver card does not zoom or bounce.

---

## 9. Anti-patterns (automatic fail)

1. Cloning Tesla’s blue, logo, or 3D car. We borrowed principles, not identity.
2. A second “smart” accent color (mint, cyan, purple) “for AI.”
3. Re-asking a destination the system already understood.
4. Scenic routes that leave the road.
5. More than one filled CTA, or a primary action hidden in an icon.
6. Chat covering the map at the moment a pin or line changes.
7. Driver having to read a paragraph or a chat thread in motion.
8. White text on gold, or gold body copy on a mid-dark card that slips under 4.5:1.
9. Autoplaying a 3D glide or looping a ding.
10. Copy that could sit on any startup: “experience,” “journey,” “seamlessly,” “your AI companion.”

---

## 10. Sources

**Tesla design team and first-party-adjacent**

- [Los Angeles Times — von Holzhausen, “less is more”](https://www.latimes.com/business/autos/la-fi-hy-tesla-design-chief-20180502-story.html)
- [AP News — same Petersen remarks](https://apnews.com/article/technology-business-1b20447a76af4acbadde752b5746be3c)
- [Car Design News — Pixar / von Holzhausen interview](https://www.cardesignnews.com/designers/pixar-interviews-tesla-at-la-conference/450593)
- [Wired — “Everything that we do at Tesla has to be beautiful”](https://www.wired.com/story/i-drove-a-tesla-model-3/)
- [Business Insider — first principles and “efficiency”](https://www.businessinsider.com/how-tesla-designs-cars-to-look-so-good-2017-11)
- [Summit Detroit, June 2025 — “The screen is the hero of the interior”](https://summit.co/videos/autonomous-vehicles-reusable-rockets-and-humanoid-robots-with-franz-von-holzhausen-kiko-dontchev-1zgKydvYqeg3JujWvCMzov)
- [UX Magazine — Brennan Boblett, Tesla UI Manager](https://uxmag.com/articles/teslas-groundbreaking-ux-an-interview-with-user-interface-manager-brennan-boblett)
- [Manny Becerra — TDS v7 and native app adoption](https://mannybecerra.com/posts/tds-v7-launch-and-tesla-native-app-adoption)
- [Startupeable — Javier Verdura interview notes (translated)](https://startupeable.com/en/tesla-javier-verdura/)
- [Tesla official app support (feature set, not visual system)](https://www.tesla.com/support/tesla-app)

**App teardowns and critiques**

- [UX Snaps — Tesla App UI Breakdown: 5 Smart Lessons](https://www.uxsnaps.com/vehicle-dashboard)
- [dezzayn — Tesla iOS app screens](https://dezzayn.com/apps/tesla)
- [Diana López, UX Planet — Heuristic evaluation, Tesla Model 3 app](https://uxplanet.org/heuristic-evaluation-tesla-model-3-app-61308d683fd8)
- [Nielsen Norman Group — Tesla touchscreen case study](https://www.nngroup.com/articles/tesla-big-touchscreen/)
- [Medium — unofficial Tesla app redesign case study (useful as a critique of polish, not a source of principles)](https://medium.com/@sarmaanwesha48/redesigning-the-mobile-app-for-tesla-ux-case-study-b8013077d75d)
- [webdesignhot — unofficial tesla.com token reconstruction](https://www.webdesignhot.com/design.md/tesla/)

**Apple HIG**

- [Typography](https://developer.apple.com/design/human-interface-guidelines/typography)
- [Color](https://developer.apple.com/design/human-interface-guidelines/color)
- [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) (contrast table, Reduce Motion, single interaction per screen)
- [Motion](https://developer.apple.com/design/human-interface-guidelines/motion)
- [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)
- [Layout](https://developer.apple.com/design/human-interface-guidelines/layout)
