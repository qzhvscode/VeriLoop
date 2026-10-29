// Derived from Magic UI NumberTicker (MIT)
// Source: https://github.com/magicuidesign/magicui

import React, { useEffect, useRef } from "react";
import { useMotionValue, useSpring, useTransform, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface NumberTickerProps {
  value: number;
  direction?: "up" | "down";
  className?: string;
  decimalPlaces?: number;
}

export const NumberTicker: React.FC<NumberTickerProps> = ({
  value,
  direction = "up",
  className,
  decimalPlaces = 0,
}) => {
  const prefersReduced = useReducedMotion();
  const spanRef = useRef<HTMLSpanElement>(null);

  const motionVal = useMotionValue(direction === "down" ? value : 0);
  const springVal = useSpring(motionVal, {
    damping: 30,
    stiffness: 100,
    duration: 0.6,
  });

  const displayVal = useTransform(springVal, (current) =>
    Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces,
    }).format(Number(current.toFixed(decimalPlaces)))
  );

  useEffect(() => {
    if (prefersReduced) {
      if (spanRef.current) {
        spanRef.current.textContent = Intl.NumberFormat("en-US", {
          minimumFractionDigits: decimalPlaces,
          maximumFractionDigits: decimalPlaces,
        }).format(value);
      }
      return;
    }

    motionVal.set(direction === "down" ? 0 : value);
  }, [motionVal, value, direction, decimalPlaces, prefersReduced]);

  useEffect(() => {
    if (prefersReduced) return;
    return displayVal.on("change", (latest) => {
      if (spanRef.current) {
        spanRef.current.textContent = latest;
      }
    });
  }, [displayVal, prefersReduced]);

  return (
    <span
      ref={spanRef}
      className={cn("inline-block tabular-nums font-mono", className)}
    >
      {prefersReduced ? value : 0}
    </span>
  );
};
