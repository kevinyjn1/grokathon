# The Long Way

Campus rides from Ross. The customer app and the crew app share one ledger. Grok Bot is the only thing that moves a ride from one to the other.

## Start

```bash
python3 launch.py
```

Customer: http://127.0.0.1:8642

Crew: http://127.0.0.1:8643

Both on one screen: http://127.0.0.1:8642/stage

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
