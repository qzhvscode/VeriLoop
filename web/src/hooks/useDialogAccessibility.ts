import { useEffect, useRef } from "react";

interface UseDialogAccessibilityOptions {
  isOpen: boolean;
  onClose: () => void;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
}

/**
 * 无障碍对话框键盘交互 Hook (WCAG 2.1 / WAI-ARIA Dialog 规范)
 * 1. 打开时焦点移到首个可交互元素（或指定初始元素）
 * 2. Tab / Shift+Tab 在对话框内形成闭环焦点捕获 (Focus Trap)
 * 3. Escape 键关闭对话框
 * 4. 关闭后焦点恢复至打开对话框前的触发元素 (Focus Restoration)
 */
export function useDialogAccessibility({
  isOpen,
  onClose,
  initialFocusRef,
}: UseDialogAccessibilityOptions) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    // 记录打开前的触发元素，以便关闭后恢复焦点
    triggerRef.current = document.activeElement as HTMLElement | null;

    const dialogEl = dialogRef.current;
    if (!dialogEl) return;

    // 查找对话框内所有可见且可聚焦的元素
    const getFocusableElements = (): HTMLElement[] => {
      const selector =
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
      return Array.from(dialogEl.querySelectorAll<HTMLElement>(selector)).filter((el) => {
        if (el.tabIndex < 0) return false;
        if (el.hasAttribute("disabled") || el.getAttribute("aria-hidden") === "true") return false;
        // 兼容真实浏览器（按尺寸过滤）与 jsdom（尺寸默认为 0，按 display/visibility 过滤）
        if (el.offsetWidth === 0 && el.offsetHeight === 0 && el.getClientRects().length === 0) {
          return el.style.display !== "none" && el.style.visibility !== "hidden" && !el.hidden;
        }
        return true;
      });
    };

    const focusFirst = () => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
      } else {
        const focusable = getFocusableElements();
        const first = focusable[0];
        if (first) {
          first.focus();
        } else {
          dialogEl.focus();
        }
      }
    };

    // 立即执行一次焦点转移，并在下一宏任务再次确保获得焦点
    focusFirst();
    const focusTimer = window.setTimeout(focusFirst, 0);

    // 键盘监听：Escape 关闭 + Tab 焦点循环锁定 (Focus Trap)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === "Tab") {
        const focusable = getFocusableElements();
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) {
          e.preventDefault();
          return;
        }

        if (e.shiftKey) {
          // Shift + Tab：若当前在第一个元素，循环至最后一个
          if (document.activeElement === first || !dialogEl.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          // Tab：若当前在最后一个元素，循环至第一个
          if (document.activeElement === last || !dialogEl.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      // 关闭时恢复焦点到先前的触发元素
      if (triggerRef.current && typeof triggerRef.current.focus === "function") {
        triggerRef.current.focus();
      }
    };
  }, [isOpen, onClose, initialFocusRef]);

  return { dialogRef };
}
