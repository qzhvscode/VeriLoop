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

  it("正确展现 DT 判定表用例的规则、来自快照的条件文字及选定取值", () => {
    const mockDtCase: DerivedCase = {
      test_case: {
        id: "TC-dt.refund_fee-DT-04",
        method: "DT",
        constraint: "dt.refund_fee",
        requirements: ["REQ-RFD-01", "REQ-RFD-02"],
        derivation: {
          rule: "R4",
          conditions: {
            C1: "是",
            C2: "否",
            C3: "48to192h",
            C4: "是",
            C5: "是",
          },
        },
        derivation_key: "aaf50a1be909",
        inputs: {},
        preconditions: [],
        expected: "out.refund_fare",
        baseline: "TL-B1",
      },
      outcome: {
        id: "out.refund_fare",
        kind: "accept",
        http_status: 200,
        error_code: null,
        assertions: [{ target: "refund.fee", op: "eq", expr: "var.fare" }],
      },
    };

    const html = ReactDOMServer.renderToString(
      <TestCaseDetail
        derivedCase={mockDtCase}
        decisionTables={[
          {
            id: "dt.refund_fee",
            refines: ["REQ-RFD-01", "REQ-RFD-02"],
            origin: { kind: "manual" },
            review: { status: "approved" },
            excerpt: "退票阶梯费率判定表",
            conditions: [
              { id: "C1", text: "订单状态允许退票", values: ["是", "否"] },
              { id: "C2", text: "列车是否已开行", values: ["是", "否"] },
              { id: "C3", text: "距开车时间区间", values: ["ge192h", "48to192h", "24to48h", "lt24h"] },
              { id: "C4", text: "按比例计算手续费低于 2 元", values: ["是", "否"] },
              { id: "C5", text: "原票价低于 2 元", values: ["是", "否"] },
            ],
            actions: [],
            rules: [],
          },
        ]}
      />
    );

    expect(html).toContain("TC-dt.refund_fee-DT-04");
    expect(html).toContain("规则 R4");
    expect(html).toContain("订单状态允许退票");
    expect(html).toContain("距开车时间区间");
    expect(html).toContain("48to192h");
    expect(html).toContain("out.refund_fare");
  });

  it("正确展现 ST 状态转换用例的前置状态、施加事件及非法事件依据", () => {
    const mockStCase: DerivedCase = {
      test_case: {
        id: "TC-sm.order-ST-07",
        method: "ST",
        constraint: "sm.order",
        requirements: ["REQ-PAY-05", "REQ-PAY-06"],
        derivation: {
          kind: "illegal_event",
          state: "已支付",
          event: "用户取消",
          refines: ["REQ-PAY-06"],
        },
        derivation_key: "stkey007",
        inputs: {},
        preconditions: ["sm.order: 已支付"],
        expected: "out.reject_req_pay_06",
        baseline: "TL-B1",
      },
      outcome: {
        id: "out.reject_req_pay_06",
        kind: "reject",
        http_status: 409,
        error_code: "ORDER_ALREADY_PAID",
      },
    };

    const html = ReactDOMServer.renderToString(<TestCaseDetail derivedCase={mockStCase} />);
    expect(html).toContain("TC-sm.order-ST-07");
    expect(html).toContain("非法状态-事件组合");
    expect(html).toContain("已支付");
    expect(html).toContain("用户取消");
    expect(html).toContain("sm.order: 已支付");
    expect(html).toContain("REQ-PAY-06");
  });
});
