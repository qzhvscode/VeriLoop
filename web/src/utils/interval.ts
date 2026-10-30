import { Interval } from "@/api/models";

/**
 * 严格按照 SPEC-001 §4.2 渲染数学区间记法：
 * [1, 5]、(0, 1440)、[0, +∞)、(-∞, 0] 等。
 */
export function formatIntervalString(interval?: Interval | null): string {
  if (!interval) return "—";
  const leftBracket = interval.lower_closed ? "[" : "(";
  const rightBracket = interval.upper_closed ? "]" : ")";
  const lowerStr = interval.lower === null || interval.lower === undefined ? "-∞" : String(interval.lower);
  const upperStr = interval.upper === null || interval.upper === undefined ? "+∞" : String(interval.upper);

  return `${leftBracket}${lowerStr}, ${upperStr}${rightBracket}`;
}
