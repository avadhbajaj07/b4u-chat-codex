import { describe, expect, it } from "vitest";
import { getFlowTemplate } from "./templates";
import { validateFlowForActivation } from "./validate";

describe("follow-up starter flows", () => {
  it.each([
    ["checkout_help", "checkout help", "checkout_issue"],
    ["appointment_help", "reschedule", "preferred_time"],
  ])("%s validates and passes the collected reply to staff", (slug, keyword, variable) => {
    const flow = getFlowTemplate(slug);
    if (!flow) throw new Error(`Missing starter flow: ${slug}`);

    expect(flow.trigger_config).toEqual({ keywords: [keyword], match_type: "exact" });
    expect(validateFlowForActivation(
      { ...flow, trigger_config: { ...flow.trigger_config } },
      flow.nodes.map((node) => ({ ...node, config: { ...node.config } })),
    ).filter((issue) => issue.severity === "error")).toEqual([]);
    expect(flow.nodes.find((node) => node.node_type === "handoff")?.config)
      .toEqual({ note: expect.stringContaining(`{{vars.${variable}}}`) });
  });
});
