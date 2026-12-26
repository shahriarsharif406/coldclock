import { describe, it, expect } from "vitest";
import { evaluate, placeRange, ruleById, type Ev } from "./engine";

const ev = (place: Ev["place"], hours: number, tMin: number, tMax: number, extra: Partial<Ev> = {}): Ev => ({
  id: Math.random().toString(36).slice(2), place, hours, tMin, tMax, estimated: false, ...extra,
});

describe("ColdClock engine", () => {
  it("nothing recorded is idle", () => {
    expect(evaluate("mounjaro_single_dose", 0, []).verdict).toBe("idle");
  });
  it("Mounjaro 10 days at 25C is safe with days left", () => {
    const r = evaluate("mounjaro_single_dose", 0, [ev("room", 240, 24, 26)]);
    expect(r.verdict).toBe("safe");
    expect(r.fractionLeft).toBeCloseTo(1 - 10 / 21, 5);
  });
  it("Mounjaro 18 days is caution, 22 days is discard", () => {
    expect(evaluate("mounjaro_single_dose", 0, [ev("room", 18 * 24, 24, 26)]).verdict).toBe("caution");
    expect(evaluate("mounjaro_single_dose", 0, [ev("room", 22 * 24, 24, 26)]).verdict).toBe("discard");
  });
  it("prior room days count toward the limit", () => {
    expect(evaluate("mounjaro_single_dose", 20, [ev("room", 48, 24, 26)]).verdict).toBe("discard");
  });
  it("EpiPen in a hot car is discard", () => {
    const [a, b] = placeRange("car_sun", 30, 34);
    expect(evaluate("epipen", 0, [ev("car_sun", 3, a, b)]).verdict).toBe("discard");
  });
  it("EpiPen in the fridge is caution (label says do not refrigerate)", () => {
    expect(evaluate("epipen", 0, [ev("fridge", 5, 3, 6)]).verdict).toBe("caution");
  });
  it("EpiPen at room temperature is safe", () => {
    expect(evaluate("epipen", 0, [ev("room", 48, 22, 26)]).verdict).toBe("safe");
  });
  it("unopened Ozempic outside the fridge is ask, never safe", () => {
    expect(evaluate("ozempic_pen_unopened", 0, [ev("room", 2, 24, 26)]).verdict).toBe("ask");
  });
  it("in-use Ozempic 30 days at 28C is safe", () => {
    expect(evaluate("ozempic_pen_inuse", 0, [ev("room", 720, 27, 29)]).verdict).toBe("safe");
  });
  it("a rule that is not Verified never gives green", () => {
    const r = ruleById("wegovy_pen")!;
    const old = r.status;
    r.status = "Inferred";
    try {
      expect(evaluate("wegovy_pen", 0, [ev("room", 24, 24, 26)]).verdict).toBe("caution");
    } finally {
      r.status = old;
    }
  });
  it("Wegovy (label read): 1 day at 25C is safe, 29 days is discard", () => {
    expect(evaluate("wegovy_pen", 0, [ev("room", 24, 24, 26)]).verdict).toBe("safe");
    expect(evaluate("wegovy_pen", 0, [ev("room", 29 * 24, 24, 26)]).verdict).toBe("discard");
  });
  it("Zepbound: back in the fridge after room time is flagged, label says do not", () => {
    const r = evaluate("zepbound_single_dose", 0, [ev("room", 24, 24, 26), ev("fridge", 24, 3, 6)]);
    expect(r.reasons.some((x) => x.code === "noReturnFridge")).toBe(true);
    expect(r.verdict).toBe("caution");
  });
  it("frozen is discard", () => {
    expect(evaluate("lantus_unopened", 0, [ev("custom", 1, -3, -1)]).verdict).toBe("discard");
    expect(evaluate("lantus_unopened", 0, [ev("room", 1, 20, 22, { frozen: true })]).verdict).toBe("discard");
  });
  it("in-use Lantus pen in the fridge is caution (room only)", () => {
    expect(evaluate("lantus_pen_inuse", 0, [ev("fridge", 4, 3, 6)]).verdict).toBe("caution");
  });
  it("temperature range straddling the max is caution, not safe", () => {
    expect(evaluate("lantus_unopened", 0, [ev("room", 6, 27, 33)]).verdict).toBe("caution");
  });
  it("above the max for sure is discard", () => {
    expect(evaluate("lantus_unopened", 0, [ev("room", 6, 34, 40)]).verdict).toBe("discard");
  });
  it("Mounjaro back in the fridge after room time is flagged unclear", () => {
    const r = evaluate("mounjaro_single_dose", 0, [ev("room", 24, 24, 26), ev("fridge", 24, 3, 6)]);
    expect(r.reasons.some((x) => x.code === "returnFridgeUnclear")).toBe(true);
    expect(r.verdict).toBe("caution");
  });
  it("power cut: 20h at mild ambient 24-28C for in-use Ozempic is safe", () => {
    const [a, b] = placeRange("room", 24, 28);
    expect(evaluate("ozempic_pen_inuse", 0, [ev("room", 20, a, b)]).verdict).toBe("safe");
  });
  it("power cut in a hot 28-33C ambient may exceed 30C indoors, so caution", () => {
    const [a, b] = placeRange("room", 28, 33);
    expect(evaluate("ozempic_pen_inuse", 0, [ev("room", 20, a, b)]).verdict).toBe("caution");
  });
});
