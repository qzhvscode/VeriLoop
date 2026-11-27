import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { TestCaseDetail } from "./TestCaseDetail";
import { DerivedCase } from "@/api/cases";

describe("TestCaseDetail 组件测试 (SPEC-002 M1 用例透明推导展示)", () => {
  it("无选中用例时显示占位提示", () => {
    const html = ReactDOMServer.renderToString(<TestCaseDetail derivedCase={null} />);
    expect(html).toContain("请在左侧列表中选择一条测试用例");
  });

  it("正确展现 ECP 等价类用例推导依据与 Oracle 预期断言", () => {
    const mockCase: DerivedCase = {
      test_case: {
        id: "TC-dom.passenger_count-ECP-01",
        method: "ECP",
        constraint: "dom.passenger_count",
        requirements: ["REQ-ORD-01", "REQ-ORD-11"],
        derivation: {
          class: "valid",
          valid: true,
        },
        derivation_key: "abc123456789",
        inputs: {
          "var.passenger_count": "3",
        },
        preconditions: [],
        expected: "out.order_created",
        baseline: "TL-B1",
      },
      outcome: {
        id: "out.order_created",
        kind: "accept",
        http_status: 200,
        error_code: null,
        assertions: [
          {
            target: "body.status",
            op: "eq",
            expr: "SUCCESS",
          },
        ],
      },
    };

    const html = ReactDOMServer.renderToString(<TestCaseDetail derivedCase={mockCase} />);
    expect(html).toContain("TC-dom.passenger_count-ECP-01");
    expect(html).toContain("dom.passenger_count");
    expect(html).toContain("REQ-ORD-01");
    expect(html).toContain("REQ-ORD-11");
    expect(html).toContain("有效等价类（检验合法正常业务处理流程）");
    expect(html).toContain("var.passenger_count");
    expect(html).toContain("3");
    expect(html).toContain("out.order_created");
    expect(html).toContain("200");
    expect(html).toContain("body.status");
    expect(html).toContain("SUCCESS");
    expect(html).toContain("abc123456789");
  });

  it("正确展现 BVA 边界值用例的边界点步长偏移与预期断言", () => {
    const mockCase: DerivedCase = {
      test_case: {
        id: "TC-dom.refund_lead-BVA-04",
        method: "BVA",
        constraint: "dom.refund_lead",
        requirements: ["REQ-RFD-01", "REQ-RFD-02"],
        derivation: {
          value: "1439",
          sources: [
            {
              boundary: "1440",
              offset: -1,
            },
          ],
        },
        derivation_key: "1088e6ce0b9e",
        inputs: {
          "var.refund_lead": "1439",
        },
        preconditions: [],
        expected: "out.refund_rate20",
        baseline: "TL-B1",
      },
      outcome: {
        id: "out.refund_rate20",
        kind: "accept",
        http_status: null,
        error_code: null,
        assertions: [
          {
            target: "refund.fee",
            op: "eq",
            expr: "min(var.fare, max(2, round_to(var.fare * 0.20, 0.5, half_up)))",
          },
          {
            target: "ticket.status",
            op: "eq",
            expr: "'已退票'",
          },
        ],
      },
    };

    const html = ReactDOMServer.renderToString(<TestCaseDetail derivedCase={mockCase} />);
    expect(html).toContain("TC-dom.refund_lead-BVA-04");
    expect(html).toContain("REQ-RFD-01");
    expect(html).toContain("REQ-RFD-02");
    expect(html).toContain("1439");
    expect(html).toContain("边界点: 1440");
    expect(html).toContain("offset: -1");
    expect(html).toContain("边界点 1440 减 1 个步长");
    expect(html).toContain("无额外前置条件约束");
    expect(html).toContain("out.refund_rate20");
    expect(html).toContain("refund.fee");
    expect(html).toContain("ticket.status");
    expect(html).toContain("1088e6ce0b9e");
  });
});
