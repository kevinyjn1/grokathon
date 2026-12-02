/** One rounding for every screen. The minutes the rider sees are direct plus extra. */
export function agreedMinutes(direct: number, extra: number) {
  const directMinutes = Math.max(1, Math.round(direct));
  const extraMinutes = Math.max(0, Math.round(extra));
  return { direct: directMinutes, extra: extraMinutes, total: directMinutes + extraMinutes };
}
