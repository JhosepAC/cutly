import { describe, expect, it, vi } from "vitest";
import { createAnalytics, type AnalyticsEventName } from "@/lib/analytics";

describe("createAnalytics", () => {
  it("queues allowed events and sends them to the sink", () => {
    const send = vi.fn();
    const analytics = createAnalytics({ send });

    analytics.track({ name: "page_view", props: { path: "/app" } });

    expect(analytics.drain()).toEqual([{ name: "page_view", props: { path: "/app" } }]);
    expect(send).toHaveBeenCalledWith({ name: "page_view", props: { path: "/app" } });
  });

  it("drops events outside the allowlist", () => {
    const analytics = createAnalytics();
    analytics.track({ name: "user_email" as AnalyticsEventName, props: { path: "/" } });

    expect(analytics.drain()).toEqual([]);
  });

  it("drops properties outside the allowlist", () => {
    const analytics = createAnalytics();
    analytics.track({
      name: "cta_click",
      props: { id: "upload", fileName: "retrato.jpg", email: "a@b.c" },
    });

    expect(analytics.drain()).toEqual([{ name: "cta_click", props: { id: "upload" } }]);
  });

  it("removes the props object when everything is filtered out", () => {
    const analytics = createAnalytics();
    analytics.track({ name: "demo_reset", props: { fileName: "x.jpg" } });

    expect(analytics.drain()).toEqual([{ name: "demo_reset" }]);
  });

  it("keeps a bounded queue and clears on demand", () => {
    const analytics = createAnalytics();
    for (let index = 0; index < 60; index += 1) {
      analytics.track({ name: "page_view", props: { path: `/p/${index}` } });
    }

    expect(analytics.drain()).toHaveLength(50);
    expect(analytics.drain()).toEqual([]);

    analytics.track({ name: "page_view" });
    analytics.clear();
    expect(analytics.drain()).toEqual([]);
  });
});
