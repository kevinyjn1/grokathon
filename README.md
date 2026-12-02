# The Long Way

Campus rides from Ross. The customer app and the crew app share one ledger. Grok Bot is the only thing that moves a ride from one to the other.

## Start

```bash
python3 launch.py
```

Customer: http://127.0.0.1:8642

Crew: http://127.0.0.1:8643

Both on one screen: http://127.0.0.1:8642/stage

On a phone, `python3 launch.py --phone` (or with `--practice`) serves the customer app at `https://<tailscale-name>` and the crew app at `https://<tailscale-name>:8443`. Open `https://<tailscale-name>/phone`. Add `https://<tailscale-name>/*` to the Google key. `python3 launch.py --phone-off` turns those two proxies off. The callback tunnel stays as it is.

When a driver has started the ride, the car on the rider's map runs the chosen route once in 40 seconds. That speed is a demonstration, not the real drive.

The launcher refuses a taken port and names the process that holds it. It does not stop that process.

## Checks

```bash
python3 scripts/check.py
```

Uses a pretend Grok, a temporary ledger, and free ports. It can run while the real apps are up.

```bash
python3 scripts/live_check.py
```

Books one ride through the saved routines. Needs both webhook lines and an https `PUBLIC_BASE_URL` in `.env`.

The hand-in notes are `WRITEUP.md`. A recording order is `SHOTLIST.md`.

## Changing a routine

One routine at a time. Wait for done before the next. Put this sentence on the clipboard, then a blank line, then the file (`bot/intake.txt`, `bot/dispatch.txt`, or `bot/standing.txt`):

Replace the whole instruction of this routine with the text below. Keep its webhook trigger, address and key exactly as they are, keep it active, and do not create a second routine.

the Bot's name at the top of the chat
Details
the routine
Edit
click at the end of the text that appears in the message box
paste
send
