import { describe, expect, it } from "vitest";
import { decideRound, type RegionReport } from "../src";

const pass = (region: string, latencyMs = 120): RegionReport => ({ region, ok: true, latencyMs });
const fail = (region: string): RegionReport => ({ region, ok: false, latencyMs: null });

describe("decideRound", () => {
  it("is up when every region passes", () => {
    expect(decideRound([pass("iad"), pass("fra"), pass("sin")], 3).verdict).toBe("up");
  });

  it("does not call a target down on one region's word", () => {
    const round = decideRound([fail("iad"), pass("fra"), pass("sin")], 3);
    expect(round).toMatchObject({ verdict: "degraded", cause: "partial_failure" });
  });

  it("is down when a majority fails", () => {
    expect(decideRound([fail("iad"), fail("fra"), pass("sin")], 3).verdict).toBe("down");
  });

  it("needs both regions to fail when there are only two", () => {
    expect(decideRound([fail("iad"), pass("fra")], 2).verdict).toBe("degraded");
    expect(decideRound([fail("iad"), fail("fra")], 2).verdict).toBe("down");
  });

  it("trusts a single-region monitor's only report", () => {
    expect(decideRound([fail("iad")], 1).verdict).toBe("down");
  });

  it("is inconclusive when too few scouts answer", () => {
    expect(decideRound([fail("iad")], 3).verdict).toBe("inconclusive");
    expect(decideRound([], 1).verdict).toBe("inconclusive");
  });

  it("still decides when one of three scouts is missing", () => {
    expect(decideRound([fail("iad"), fail("fra")], 3).verdict).toBe("down");
    expect(decideRound([pass("iad"), pass("fra")], 3).verdict).toBe("up");
  });

  it("marks a mostly slow round as degraded", () => {
    const round = decideRound([pass("iad", 900), pass("fra", 950), pass("sin", 100)], 3, 500);
    expect(round).toMatchObject({ verdict: "degraded", cause: "slow_response" });
  });
});
