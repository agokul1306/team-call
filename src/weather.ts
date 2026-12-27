// The weather at the start of a match, from Open-Meteo (free, no key). Only the town's name is sent.
import { useEffect, useState } from "react";
import { isDemo } from "./phone";

export type Weather = { temp: number; rain: number; sky: string };
const SKY = (c: number) => c === 0 ? "Clear" : c < 3 ? "Partly cloudy" : c === 3 ? "Cloudy" : c < 50 ? "Foggy" : c < 60 ? "Drizzle" : c >= 95 ? "Thunderstorm" : c >= 80 ? "Showers" : "Rain";
const get = async (url: string) => { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`weather ${r.status}`); return r.json(); };

async function load(town: string, iso: string): Promise<Weather | null> {
  const key = "tc-weather", saved = JSON.parse(localStorage.getItem(key) || "null") as { id: string; at: number; w: Weather | null } | null, id = town + iso;
  if (saved?.id === id && Date.now() - saved.at < 3 * 36e5) return saved.w;
  const place = (await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(town)}&count=1&countryCode=IN`)).results?.[0];
  let w: Weather | null = null;
  if (place) {
    const h = (await get(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&hourly=temperature_2m,precipitation_probability,weather_code&timezone=GMT&forecast_days=16`)).hourly;
    const i = h.time.indexOf(new Date(iso).toISOString().slice(0, 13) + ":00");
    if (i >= 0 && h.temperature_2m[i] !== null) w = { temp: Math.round(h.temperature_2m[i]), rain: h.precipitation_probability[i] ?? 0, sky: SKY(h.weather_code[i]) };
  }
  localStorage.setItem(key, JSON.stringify({ id, at: Date.now(), w }));
  return w;
}
/** Null while loading, without a town, more than two weeks ahead, or without internet: the app then simply leaves it out. */
export function useWeather(town: string, iso: string | null) {
  const [w, setW] = useState<Weather | null>(null);
  useEffect(() => {
    setW(null);
    const days = iso ? (+new Date(iso) - Date.now()) / 864e5 : 99;
    if (!town || !iso || days > 15 || days < -.5) return;
    if (isDemo) return setW({ temp: 26, rain: 10, sky: "Partly cloudy" });
    let on = true;
    load(town, iso).then((x) => { if (on) setW(x); }).catch((e) => console.warn(e));
    return () => { on = false; };
  }, [town, iso]);
  return w;
}
