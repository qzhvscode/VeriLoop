import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { ExecutionDetail } from "./ExecutionDetail";
import { type ExecutionRecord } from "@/api/runs";

describe("ExecutionDetail 组件测试 (SPEC-003 执行证据与待判定呈现)", () => {
  it("未选中记录时显示引导提示", () => {
    const html = ReactDOMServer.renderToString(<ExecutionDetail execution={null} />);
    expect(html).toContain("请选择一条执行记录查看证据");
  });

  it("当 verdict 为空时渲染「待判定」且不自行推算结论", () => {
    const pendingExec: ExecutionRecord = {
      id: "exec-pending-1",
      run_id: "run-1",
      case_id: "TC-dom.refund_lead-ECP-02",
      expected: "out.refund_rate20",
      started_at: "2026-11-26T10:00:00Z",
      finished_at: "2026-11-26T10:00:02Z",
      prep: {
        status: "ready",
        steps: [
          { name: "设置初始时钟", ok: true, detail: "HTTP 200" },
          { name: "下单", ok: true, detail: "HTTP 201" },
          { name: "支付", ok: true, detail: "HTTP 200" },
        ],
        bindings: { "var.fare": "124.80" },
        failure: null,
      },
      actual: {
        transport: "ok",
        http_status: 200,
        error_code: null,
        observed: { "refund.fee": "25.0", "ticket.status": "已退票" },
        evidence: [
          {
            method: "POST",
            path: "/api/tickets/1/refund",
            request: { refund_lead: 720 },
            status_code: 200,
            response: { fee: "25.00" },
          },
        ],
      },
      verdict: null,
      verdict_detail: null,
      corrected_verdict: null,
      correction_reason: null,
      corrected_by: null,
      corrected_at: null,
      defects: [],
    };

    const html = ReactDOMServer.renderToString(<ExecutionDetail execution={pendingExec} />);
    expect(html).toContain("待判定");
    expect(html).toContain("PENDING");
    expect(html).toContain("后端判定函数");
    expect(html).toContain("设置初始时钟");
    expect(html).toContain("var.fare");
    expect(html).toContain("124.80");
    expect(html).toContain("/api/tickets/1/refund");
    // 即使实际返回 HTTP 200，verdict 为空时也绝不显示 PASS
    expect(html).not.toContain("通过 PASS");
  });

  it("当准备阶段失败导致 actual 为空时，展示失败归类与阻塞提示", () => {
    const failedPrepExec: ExecutionRecord = {
      id: "exec-blocked-1",
      run_id: "run-1",
      case_id: "TC-dom.refund_lead-BVA-04",
      expected: "out.refund_rate20",
      started_at: "2026-11-26T10:00:00Z",
      finished_at: "2026-11-26T10:00:01Z",
      prep: {
        status: "failed",
        steps: [
          { name: "设置初始时钟", ok: true, detail: "HTTP 200" },
          { name: "下单", ok: false, detail: "HTTP 422" },
        ],
        bindings: {},
        failure: {
          step: "下单",
          kind: "precondition_unmet",
          message: "HTTP 422",
        },
      },
      actual: null,
      verdict: "BLOCKED",
      verdict_detail: {
        verdict: "BLOCKED",
        reason: "PREP_PRECONDITION",
        message: "前置准备失败于步骤 下单：HTTP 422",
        checks: [],
      },
      corrected_verdict: null,
      correction_reason: null,
      corrected_by: null,
      corrected_at: null,
      defects: [],
    };

    const html = ReactDOMServer.renderToString(<ExecutionDetail execution={failedPrepExec} />);
    expect(html).toContain("前置未满足");
    expect(html).toContain("BLOCKED");
    expect(html).toContain("PREP_PRECONDITION");
    expect(html).toContain("precondition_unmet（前置条件不满足）");
    expect(html).toContain("未发起被测系统业务请求");
  });

  it("正确渲染判定 checks 表格与 null 观察量", () => {
    const failExec: ExecutionRecord = {
      id: "exec-fail-1",
      run_id: "run-1",
      case_id: "TC-dom.refund_lead-ECP-02",
      expected: "out.refund_rate20",
      started_at: "2026-11-26T10:00:00Z",
      finished_at: "2026-11-26T10:00:02Z",
      prep: {
        status: "ready",
        steps: [{ name: "重置靶场", ok: true, detail: "HTTP 200" }],
        bindings: { "var.fare": "124.80" },
        failure: null,
      },
      actual: {
        transport: "ok",
        http_status: 200,
        error_code: null,
        observed: { "refund.fee": "24.5", "seat.status": null },
        evidence: [],
      },
      verdict: "FAIL",
      verdict_detail: {
        verdict: "FAIL",
        reason: "CHECK_FAILED",
        message: "退票手续费：预期 25.0，实际 24.5",
        checks: [
          {
            kind: "assertion",
            target: "refund.fee",
            op: "eq",
            expected: "25.0",
            actual: "24.5",
            result: "fail",
            note: null,
          },
        ],
      },
      corrected_verdict: null,
      correction_reason: null,
      corrected_by: null,
      corrected_at: null,
      defects: [],
    };

    const html = ReactDOMServer.renderToString(<ExecutionDetail execution={failExec} />);
    expect(html).toContain("失败");
    expect(html).toContain("FAIL");
    expect(html).toContain("CHECK_FAILED");
    expect(html).toContain("退票手续费：预期 25.0，实际 24.5");
    expect(html).toContain("refund.fee (eq)");
    expect(html).toContain("null（被测系统未返回）");
  });

  it("存在人工更正结论时同时保留原结论与更正后结论并展示更正记录", () => {
    const correctedExec: ExecutionRecord = {
      id: "exec-corrected-1",
      run_id: "run-1",
      case_id: "TC-dom.refund_lead-ECP-02",
      expected: "out.refund_rate20",
      started_at: "2026-11-28T08:00:00Z",
      finished_at: "2026-11-28T08:00:02Z",
      prep: { status: "ready", steps: [], bindings: {}, failure: null },
      actual: {
        transport: "ok",
        http_status: 500,
        error_code: null,
        observed: {},
        evidence: [],
      },
      verdict: "FAIL",
      verdict_detail: {
        verdict: "FAIL",
        reason: "CHECK_FAILED",
        message: "HTTP 500",
        checks: [],
      },
      corrected_verdict: "ERROR",
      correction_reason: "被测靶场进程意外退出",
      corrected_by: "张三",
      corrected_at: "2026-11-28T08:05:00Z",
      defects: [{ id: "def-99887766", status: "已撤销" }],
    };

    const html = ReactDOMServer.renderToString(<ExecutionDetail execution={correctedExec} />);
    expect(html).toContain("原结论:");
    expect(html).toContain("FAIL");
    expect(html).toContain("更正后:");
    expect(html).toContain("ERROR");
    expect(html).toContain("被测靶场进程意外退出");
    expect(html).toContain("张三");
    expect(html).toContain("已撤销");
  });
});
