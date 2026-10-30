import React from "react";
import { Interval } from "@/api/models";
import { formatIntervalString } from "@/utils/interval";

interface IntervalTextProps {
  interval?: Interval | null;
  className?: string;
}

export const IntervalText: React.FC<IntervalTextProps> = ({
  interval,
  className = "font-mono font-medium text-ink",
}) => {
  return (
    <span className={className} title={interval ? `区间: ${formatIntervalString(interval)}` : "未指定区间"}>
      {formatIntervalString(interval)}
    </span>
  );
};
