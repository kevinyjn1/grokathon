# Demo script

Two minutes. One take if the fallback is on, which it is when both webhook URLs are empty. Kevin Na and Dennis Wang. The Long Way, AIET × SpaceXSI Grokathon.

Record the app in a wide window so `/drive` can show the queue, the brief, and Activity together. The product has one theme, dark (`color-scheme: dark` in `app/globals.css`). Do not look for a light-theme control. Leave `prefers-reduced-motion` off so the preview keeps moving.

## Before you roll

1. `npm run dev`. Open [http://127.0.0.1:4721](http://127.0.0.1:4721).
2. Leave `GROK_WEBHOOK_URL_INTAKE` and `GROK_WEBHOOK_URL_DISPATCH` empty. Leave `GROK_DEMO_AGENT` unset. The fallback then asks, files, and plans inside the request.
3. Optional: `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` in `.env.local`, then restart, if you want Street View and the 3D flyover. Without it, shot 5 is the maize line gliding on the dark map. Either is a valid preview.
4. Optional reset: stop the server, delete `/tmp/long-way/rides.db`, start again. The board comes back with `r_100` and `r_200` only.

Have two tabs ready. Do not start on the seeded scenic ride. This cut books a new one so the question is live.

| Tab | Open |
| --- | --- |
| Rider | [http://127.0.0.1:4721/ride?new=1](http://127.0.0.1:4721/ride?new=1) |
| Driver | [http://127.0.0.1:4721/drive](http://127.0.0.1:4721/drive) |

After Send, the rider tab rewrites itself to `/ride?id=` plus a new id. Stay on that tab. Do not type the id by hand.

Type these lines and no others. The first line has a destination and eight minutes, and it leaves talk missing, so Grok asks once.

1. `I'm sad, I need to go to North Campus, eight extra minutes`
2. `silence`

What you should see after the second send, on the rider card: Maya, the Arboretum route, Soft Landing, pickup at Ross School of Business, fare $14, and a pickup clock about four minutes ahead in America/Detroit. The curb brief is on the driver card, not this one. It reads: "Post-exam low. Stay quiet unless they start. River way adds about 11 minutes."

On `/drive`, the Urgent card is `r_200` (Jordan, Union Direct) and it sorts first. Click the North Campus card whose id matches the rider tab. That id is not `r_100` and not `r_200`. `r_100` is the seeded Arboretum ride, pickup 6:22 PM. Shorten is disabled on `r_200` because that ride is already direct.

## Shot list

| Time | Shot | Theme | Open | Do | Say |
| --- | --- | --- | --- | --- | --- |
| 0:00–0:08 | Cold open | Night footage. Not the app. | Kevin Na's footage of South Main Street at night with the holiday lights. It is not a file in this repo. | Hold on the street. No UI. | "South Main at night. Holiday lights. This is the long way." |
| 0:08–0:22 | Rider books | Dark | [http://127.0.0.1:4721/ride?new=1](http://127.0.0.1:4721/ride?new=1) | Type line 1. Press Send. | "The rider tells Grok they're sad, they're going to North Campus, and they want eight extra minutes." |
| 0:22–0:34 | Grok asks | Dark | The same tab. The address is now `/ride?id=` and the new id. | Wait until Grok's line is on screen. Do not answer yet. | "Grok asks one question. Silence, talk only if they start, or a chat." |
| 0:34–0:48 | File and dispatch | Dark | Same rider URL | Type `silence`. Press Send. Wait for the trip card. | "Silence. Grok files it. Dispatch gives the ride to Maya: Arboretum, Soft Landing, pickup at Ross." |
| 0:48–1:06 | Route, soundtrack, preview | Dark chrome. Street View frames may be daylight photos. That is the photograph, not a second theme. | Same rider URL | Press Preview your route. If 3D flyover is on screen, press it and let it move. If the footer says to add a Google Maps key, let the line glide. | "The rider can walk the road before the car moves." |
| 1:06–1:28 | Driver accepts and shortens | Dark | [http://127.0.0.1:4721/drive](http://127.0.0.1:4721/drive) | Glance at the Urgent card on top. Click the North Campus card whose id is the one in the rider tab. Press Accept, then Shorten. The map becomes Fuller Direct. The brief gains "Shortened from the long way." | "Urgent stays on top, and that one is already direct. On the new ride the driver accepts, then shortens it to Fuller." |
| 1:28–1:46 | Both webhook runs | Dark | Stay on `/drive`. Activity is the right-hand column. | Point at an Intake line and the Dispatch line for the new id. | "Both runs are on the board. Intake, then dispatch." |
| 1:46–2:00 | Close | Dark | The rider tab, same `/ride?id=` URL | The card should now read Fuller Direct. The rider poll is about once a second. | "The rider's map follows. Grok runs the office. The driver just drives." |

The question on screen in shot 3 is this sentence: "On the way: silence, talk only if you start, or a chat?"

Activity lines for the new id, newest first, when the URLs are empty:

- `Plan for <id> · Maya · arboretum · Soft Landing`
- `Dispatch webhook logged (GROK_WEBHOOK_URL_DISPATCH unset)`
- `Filed <id> · Duderstadt · 8 min · silence`
- `Intake webhook logged (GROK_WEBHOOK_URL_INTAKE unset)` for the word silence
- `Grok asked <id> for talk preference`
- `Intake webhook logged (GROK_WEBHOOK_URL_INTAKE unset)` for the first line

Shot 7 uses the Intake line and the Dispatch line. Those are the two workflows.

## If a shot does not appear

The question never shows. The fallback is off. Confirm both webhook URLs are empty and `GROK_DEMO_AGENT` is not `false`. Reload `/ride?new=1` and send line 1 again.

The card files with no question. The first line included a talk preference (`silence`, `quiet`, `chat`, or `talk`). Use the two lines above.

Shorten does nothing. The open card is `r_200` or another direct route. The button reads Direct and stays disabled. Open the new Arboretum card.

The rider map is still the Arboretum after shorten. Wait one poll, about a second, on the same `/ride?id=` tab.

3D flyover is missing. The Maps key is unset or Photorealistic 3D Maps did not load. Stay on the glide. Do not cut away to hunt for a control that is not there.

## Theme

| Shot | Use |
| --- | --- |
| 0:00–0:08 | Night picture of South Main. Holiday lights. No grade toward daylight. |
| 0:08–2:00 | The app, dark. Canvas `#101114`, maize `#FFCB05`. Do not invert it. |
| 0:48–1:06, only if a Maps key is set | Dark chrome around a Street View or 3D frame. The frame itself may be a daytime photo. Leave it. |

## Lines, in order

South Main at night. Holiday lights. This is the long way.

The rider tells Grok they're sad, they're going to North Campus, and they want eight extra minutes.

Grok asks one question. Silence, talk only if they start, or a chat.

Silence. Grok files it. Dispatch gives the ride to Maya: Arboretum, Soft Landing, pickup at Ross.

The rider can walk the road before the car moves.

Urgent stays on top, and that one is already direct. On the new ride the driver accepts, then shortens it to Fuller.

Both runs are on the board. Intake, then dispatch.

The rider's map follows. Grok runs the office. The driver just drives.
