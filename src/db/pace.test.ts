import { describe, expect, it } from "vitest";
import { computePace } from "./pace";

const period = { periodStart: "2026-12-07", periodEnd: "2027-03-07" }; // 90 días
const kr = (current: number) => ({ startValue: 0, targetValue: 100, currentValue: current });

describe("computePace", () => {
  it("antes del inicio: expected 0, no atrasado", () => {
    const p = computePace(kr(0), period, "2026-12-01");
    expect(p).toEqual({ progress: 0, expected: 0, behind: false });
  });
  it("mitad del período", () => {
    const p = computePace(kr(50), period, "2027-01-21");
    expect(p.expected).toBeCloseTo(0.5, 2);
    expect(p.behind).toBe(false);
  });
  it("atrasado si progress < expected - 0.1", () => {
    expect(computePace(kr(39), period, "2027-01-21").behind).toBe(true);
    expect(computePace(kr(41), period, "2027-01-21").behind).toBe(false);
  });
  it("clamp 0–1 pasado el fin y con valor sobre la meta", () => {
    const p = computePace(kr(150), period, "2027-06-01");
    expect(p.progress).toBe(1);
    expect(p.expected).toBe(1);
  });
});
