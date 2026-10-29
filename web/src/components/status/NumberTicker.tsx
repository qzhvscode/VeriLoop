// Derived from Magic UI NumberTicker (MIT) & Linear Kinetic Odometer Reel
// Source: https://github.com/magicuidesign/magicui

import React, { useId } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface NumberTickerProps {
  value: number;
  direction?: "up" | "down";
  className?: string;
  decimalPlaces?: number;
  prefix?: string;
  suffix?: string;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

interface SingleDigitProps {
  digit: number;
  delay: number;
  prefersReduced: boolean;
  direction: "up" | "down";
}

const SingleDigit: React.FC<SingleDigitProps> = ({
  digit,
  delay,
  prefersReduced,
  direction,
}) => {
  // 纵向滚轮高度基于 1em，确保随父级字号自动等比缩放
  const targetY = `-${digit}em`;
  const initialY = direction === "down" ? `-${(digit + 5) % 10}em` : "0em";

  return (
    <span
      className="relative inline-block h-[1em] overflow-hidden align-baseline select-none"
      style={{
        maskImage:
          "linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)",
        WebkitMaskImage:
          "linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)",
      }}
    >
      {/* 隐藏占位符提供精确字符宽度与 SSR 输出 */}
      <span className="invisible select-none leading-none">{digit}</span>

      {/* 纵向滚动数轮 */}
      <motion.span
        className="absolute inset-x-0 top-0 flex flex-col items-center select-none"
        initial={prefersReduced ? { y: targetY } : { y: initialY }}
        animate={{ y: targetY }}
        transition={{
          type: "spring",
          stiffness: 120,
          damping: 18,
          mass: 0.5,
          delay: prefersReduced ? 0 : delay,
        }}
        aria-hidden="true"
      >
        {DIGITS.map((d) => (
          <span
            key={d}
            className="h-[1em] leading-none flex items-center justify-center font-mono tabular-nums"
          >
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  );
};

export const NumberTicker: React.FC<NumberTickerProps> = ({
  value,
  direction = "up",
  className,
  decimalPlaces = 0,
  prefix = "",
  suffix = "",
}) => {
  const prefersReduced = useReducedMotion();
  const rawId = useId();

  // 格式化数字字符串
  const formattedString = Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).format(value);

  const characters = formattedString.split("");

  return (
    <span
      id={`ticker-${rawId}`}
      role="text"
      aria-label={`${prefix}${formattedString}${suffix}`}
      className={cn(
        "inline-flex items-baseline font-mono tabular-nums tracking-tight leading-none",
        className
      )}
    >
      {prefix && <span className="select-none leading-none">{prefix}</span>}
      {characters.map((char, index) => {
        const isDigit = /^[0-9]$/.test(char);

        if (!isDigit) {
          return (
            <span
              key={`char-${index}`}
              className="inline-block select-none leading-none"
            >
              {char}
            </span>
          );
        }

        const digitVal = parseInt(char, 10);
        // 从左到右依次微小交错，营造连贯机械轮翻转质感
        const delay = index * 0.045;

        return (
          <SingleDigit
            key={`digit-${index}-${char}`}
            digit={digitVal}
            delay={delay}
            prefersReduced={Boolean(prefersReduced)}
            direction={direction}
          />
        );
      })}
      {suffix && <span className="select-none leading-none">{suffix}</span>}
    </span>
  );
};
