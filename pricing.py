"""The one fare. Code computes it. Grok never sets it."""

from decimal import Decimal, ROUND_HALF_UP


def fare(direct_minutes, extra_scenic_minutes):
    raw = (
        Decimal(5)
        + Decimal(int(direct_minutes))
        + Decimal("0.60") * Decimal(int(extra_scenic_minutes))
    )
    return int(raw.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
