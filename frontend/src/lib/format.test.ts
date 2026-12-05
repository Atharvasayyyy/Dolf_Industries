import { expect, test } from "vitest";
import { businessDate, quantity } from "./format";

test("business date follows India midnight and year boundaries regardless of browser timezone", () => {
  expect(businessDate(new Date("2026-12-03T20:00:00Z"))).toBe("2026-12-04");
  expect(businessDate(new Date("2026-12-31T18:29:59Z"))).toBe("2026-12-31");
  expect(businessDate(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
});

test("material quantity retains fractional units without currency formatting", () => {
  expect(quantity("1234.125", "kg")).toBe("1,234.125 kg");
  expect(quantity("6.000", "nos")).toBe("6 nos");
});
