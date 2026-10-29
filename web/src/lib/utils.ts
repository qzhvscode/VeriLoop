import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * 合并 Tailwind CSS 类名与条件类名。
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
