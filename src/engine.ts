import data from "./rules.json";

export type Verdict = "idle" | "safe" | "caution" | "ask" | "discard";
export type Place = "fridge" | "room" | "car_sun" | "car_shade" | "cooler" | "claypot" | "custom";

export interface Rule {
  id: string;
  drug: string;
  state: string;
  fridge_c: number[] | null;
  room_c: (number | null)[] | null;
  excursion_c?: number[];
  room_max_days: number | null;
  fridge_after_room?: string;
  refrigerate?: string;
  freeze: string;
  extra: string;
  status: string;
  source: string;
  label_rev: string | null;
  evidence_id: string;
}

export interface EvidenceNote {
  drug: string;
  note: string;
  source: string;
  evidence_id: string;
}

export interface Ev {
  id: string;
  place: Place;
  hours: number;
  tMin: number;
  tMax: number;
  frozen?: boolean;
  estimated: boolean;
}

export interface Reason {
  code: string;
  level: Verdict;
  params?: Record<string, string | number>;
}

export interface Result {
  verdict: Verdict;
  reasons: Reason[];
  roomDaysUsed: number;
  limitDays: number | null;
  fractionLeft: number | null;
  rule: Rule;
  unverified: boolean;
}

export const RULES: Rule[] = (data as { rules: Rule[] }).rules;
export const EVIDENCE: EvidenceNote[] = (data as { evidence_lens: EvidenceNote[] }).evidence_lens;

const ORDER: Record<Verdict, number> = { idle: 0, safe: 1, caution: 2, ask: 3, discard: 4 };
const FRIDGE: [number, number] = [2, 8];

export function ruleById(id: string): Rule {
  const r = RULES.find((x) => x.id === id);
  if (!r) throw new Error("unknown rule " + id);
  return r;
}

/** Temperature estimate for a place, from an ambient range. Always an estimate, never a measurement. */
export function placeRange(place: Place, ambMin: number, ambMax: number): [number, number] {
  switch (place) {
    case "fridge": return [2, 8];
    case "room": return [ambMin - 1, ambMax + 2];
    case "car_sun": return [Math.min(75, ambMin + 12), Math.min(75, ambMax + 30)];
    case "car_shade": return [ambMin + 3, ambMax + 12];
    case "cooler": return [2, 12];
    case "claypot": return [ambMin - 8, ambMax - 2];
    default: return [ambMin, ambMax];
  }
}

export function evaluate(ruleId: string, priorRoomDays: number, events: Ev[]): Result {
  const rule = ruleById(ruleId);
  const reasons: Reason[] = [];
  let worst = "idle" as Verdict;
  const add = (code: string, level: Verdict, params?: Record<string, string | number>) => {
    reasons.push({ code, level, params });
    if (ORDER[level] > ORDER[worst]) worst = level;
  };

  const roomMax = rule.room_c ? rule.room_c[1] : null;
  const roomMinHard = rule.excursion_c ? rule.excursion_c[0] : rule.room_c ? rule.room_c[0] : null;
  const hardMax = rule.excursion_c ? rule.excursion_c[1] : roomMax;

  let roomHours = 0;
  let sawRoom = false;
  let fridgeAfterRoom = false;

  for (const e of events) {
    if (e.hours <= 0) continue;
    if (e.frozen || e.tMin <= 0) {
      add(e.frozen ? "frozen" : "freezeRisk", "discard");
      continue;
    }
    const inFridge = e.tMin >= FRIDGE[0] && e.tMax <= FRIDGE[1];
    if (inFridge) {
      if (rule.refrigerate === "never") add("neverFridge", "caution");
      else if (rule.fridge_c === null) add("noFridge", "caution");
      if (sawRoom) fridgeAfterRoom = true;
      continue;
    }
    // any exposure outside 2-8 C counts as room exposure
    sawRoom = true;
    if (rule.room_c === null || roomMax === null || hardMax === null) {
      add("noRoomAllowance", "ask");
      continue;
    }
    if (e.tMin > hardMax) add("tooHot", "discard", { t: Math.round(e.tMin), max: hardMax });
    else if (e.tMax > hardMax) add("maybeTooHot", "caution", { t: Math.round(e.tMax), max: hardMax });
    if (roomMinHard !== null && e.tMin < roomMinHard && e.tMin >= FRIDGE[1])
      add("tooColdRoom", "caution", { t: Math.round(e.tMin), min: roomMinHard });
    roomHours += e.hours;
  }

  if (fridgeAfterRoom && rule.fridge_after_room) {
    if (rule.fridge_after_room.startsWith("not_stated")) add("returnFridgeUnclear", "caution");
    else if (rule.fridge_after_room === "no") add("noReturnFridge", "caution");
  }

  const roomDaysUsed = priorRoomDays + roomHours / 24;
  const limit = rule.room_max_days;
  let fractionLeft: number | null = null;

  if (limit !== null && rule.room_c !== null) {
    fractionLeft = Math.max(0, 1 - roomDaysUsed / limit);
    if (roomDaysUsed > limit) add("limitExceeded", "discard", { used: round1(roomDaysUsed), limit });
    else if (roomDaysUsed >= 0.8 * limit && sawRoom) add("nearLimit", "caution", { used: round1(roomDaysUsed), limit });
    else if (roomDaysUsed > 0) add("withinLimit", "safe", { used: round1(roomDaysUsed), limit });
  } else if (sawRoom && rule.room_c !== null && ORDER[worst] <= ORDER.safe) {
    add("withinRange", "safe");
  }

  const unverified = rule.status !== "Verified";
  if (unverified && (worst === "safe" || worst === "idle") && events.some((e) => e.hours > 0)) {
    add("unverifiedRule", "caution");
  }

  if (worst === "idle" && events.some((e) => e.hours > 0)) worst = "safe";
  if (events.every((e) => e.hours <= 0)) {
    reasons.length = 0;
    add("noExposure", "idle");
    worst = "idle";
  }

  return { verdict: worst, reasons, roomDaysUsed, limitDays: limit, fractionLeft, rule, unverified };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
