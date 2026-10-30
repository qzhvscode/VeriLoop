import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { ReviewDialog } from "./ReviewDialog";

describe("ReviewDialog 对话框键盘无障碍交互测试 (T11.2 / WCAG 2.1)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("打开评审对话框时焦点移到对话框内；按 Escape 断言对话框已关闭", async () => {
    const handleClose = vi.fn();
    const handleSuccess = vi.fn();

    // 创建模拟的触发按钮并聚焦
    const triggerBtn = document.createElement("button");
    triggerBtn.textContent = "打开评审";
    document.body.appendChild(triggerBtn);
    triggerBtn.focus();
    expect(document.activeElement).toBe(triggerBtn);

    // 1. 渲染打开状态的 ReviewDialog
    act(() => {
      root.render(
        <ReviewDialog
          isOpen={true}
          onClose={handleClose}
          modelId="trainlab-m1"
          itemId="dom.refund_lead"
          currentStatus="draft"
          onSuccess={handleSuccess}
        />
      );
    });

    // 断言对话框已经渲染在 DOM 中
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();

    // 2. 断言焦点已成功移入对话框内部（首个可交互元素，如关闭按钮或输入控件）
    expect(dialog?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(triggerBtn);

    // 3. 模拟用户按下 Escape 键
    act(() => {
      const escapeEvent = new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(escapeEvent);
    });

    // 4. 断言 handleClose 被触发调用
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("Tab 键在对话框内循环捕获焦点 (Focus Trap)", async () => {
    const handleClose = vi.fn();

    act(() => {
      root.render(
        <ReviewDialog
          isOpen={true}
          onClose={handleClose}
          modelId="trainlab-m1"
          itemId="dom.refund_lead"
          currentStatus="draft"
          onSuccess={vi.fn()}
        />
      );
    });

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();

    // 获取所有可聚焦元素
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), textarea:not([disabled]), input:not([disabled])'
      )
    );
    expect(focusable.length).toBeGreaterThan(1);

    const firstElement = focusable[0];
    const lastElement = focusable[focusable.length - 1];
    expect(firstElement).toBeDefined();
    expect(lastElement).toBeDefined();
    if (!firstElement || !lastElement) return;

    // 在最后一个元素上按 Tab，应回绕至第一个元素
    lastElement.focus();
    expect(document.activeElement).toBe(lastElement);

    act(() => {
      const tabEvent = new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(tabEvent);
    });
    expect(document.activeElement).toBe(firstElement);

    // 在第一个元素上按 Shift + Tab，应反向回绕至最后一个元素
    firstElement.focus();
    expect(document.activeElement).toBe(firstElement);

    act(() => {
      const shiftTabEvent = new KeyboardEvent("keydown", {
        key: "Tab",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(shiftTabEvent);
    });
    expect(document.activeElement).toBe(lastElement);
  });
});
