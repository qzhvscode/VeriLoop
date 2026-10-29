import { describe, it, expect } from "vitest";
import ReactDOMServer from "react-dom/server";
import { ProcessBlock } from "./ProcessBlock";

describe("ProcessBlock 过程块组件单元测试", () => {
  it("默认渲染标题、状态徽章与折叠按钮", () => {
    const html = ReactDOMServer.renderToString(
      <ProcessBlock
        title="执行测试用例 TC-001"
        status="PASS"
      >
        <div>HTTP 200 OK - 订票成功</div>
      </ProcessBlock>
    );

    expect(html).toContain("执行测试用例 TC-001");
    expect(html).toContain("通过 PASS");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="展开过程详情: 执行测试用例 TC-001"');
  });

  it("当 defaultExpanded 为 true 时展开内容区并附带 region 角色", () => {
    const html = ReactDOMServer.renderToString(
      <ProcessBlock
        title="大模型抽取步骤"
        status="running"
        statusLabel="抽取中"
        defaultExpanded={true}
      >
        <pre>提取出 3 条约束模型</pre>
      </ProcessBlock>
    );

    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-label="折叠过程详情: 大模型抽取步骤"');
    expect(html).toContain('role="region"');
    expect(html).toContain("提取出 3 条约束模型");
  });
});
