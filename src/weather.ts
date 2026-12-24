export interface Ambient {
  city: string;
  min: number;
  max: number;
}

/**
 * Open-Meteo (no key). Returns the min/max outdoor temperature over a window
 * of `hours` ending now ("past") or starting now ("next").
 */
export async function fetchAmbient(city: string, hours: number, mode: "past" | "next"): Promise<Ambient> {
  const g = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`,
  ).then((r) => r.json());
  const hit = g?.results?.[0];
  if (!hit) throw new Error("city not found");
  const w = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}` +
      `&hourly=temperature_2m&past_days=14&forecast_days=7&timezone=auto`,
  ).then((r) => r.json());
  const times: string[] = w.hourly.time;
  const temps: number[] = w.hourly.temperature_2m;
  // timestamps are in the location's local time; compare using utc_offset_seconds
  const nowLocal = Date.now() + (w.utc_offset_seconds ?? 0) * 1000;
  let idx = 0;
  for (let i = 0; i < times.length; i++) {
    const tl = Date.parse(times[i] + "Z");
    if (tl <= nowLocal) idx = i;
  }
  const n = Math.max(1, Math.round(hours));
  const from = mode === "past" ? Math.max(0, idx - n) : idx;
  const to = mode === "past" ? idx : Math.min(temps.length - 1, idx + n);
  const slice = temps.slice(from, to + 1).filter((x) => typeof x === "number");
  if (!slice.length) throw new Error("no data");
  return { city: hit.name, min: Math.round(Math.min(...slice)), max: Math.round(Math.max(...slice)) };
}
