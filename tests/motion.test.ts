import { describe, expect, it } from "vitest";
import { countStep } from "@/components/motion";

describe("counting money", () => {
  it("starts and ends on the exact amounts, even when they are not round", () => {
    expect(countStep(1_200_000, 10_000, 0)).toBe(1_200_000);
    expect(countStep(1_200_000, 12_345, 1)).toBe(12_345);
    expect(countStep(0, 1_090_000, 2)).toBe(1_090_000);
  });
  it("moves one way only and stays between the two amounts", () => {
    const steps = Array.from({ length: 21 }, (_, i) => countStep(1_200_000, 10_000, i / 20));
    expect([...steps].sort((a, b) => b - a)).toEqual(steps);
  });
});
