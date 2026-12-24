/** Prompts based on the time of day and the weather (Open-Meteo, free and keyless). */
import { CITY_CENTRES } from "../domain/geo";
import type { User } from "../domain/types";
import { favourites } from "./memory";

async function weather(lat: number, lng: number) {
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation`,
      { signal: AbortSignal.timeout(2000) },
    );
    const c = (await res.json()).current;
    return { temperature: c.temperature_2m as number, rain: c.precipitation > 0 };
  } catch {
    return null;
  }
}

export async function suggestions(user: User, now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(now));
  const meal = hour < 11 ? "breakfast" : hour < 16 ? "lunch" : hour < 19 ? "snack" : "dinner";
  const w = await weather(CITY_CENTRES[user.city].lat, CITY_CENTRES[user.city].lng);
  const chips = [
    meal === "breakfast" ? "A light breakfast under ₹150" : meal === "snack" ? "Street food under ₹200" : `Something spicy for ${meal} under ₹300`,
  ];
  if (w?.rain) chips.push("It's raining: something hot and spicy");
  else if (w && w.temperature >= 30) chips.push("It's hot out: a dessert under ₹200");
  else chips.push("Something healthy in 45 minutes");
  const [fav] = await favourites(user);
  if (fav) chips.push(`My usual from ${fav.restaurant}`);
  chips.push("200 ke andar teekha khana");
  const line = w ? `${Math.round(w.temperature)}°C${w.rain ? ", raining" : ""} in ${user.city}. Time for ${meal}.` : `Time for ${meal} in ${user.city}.`;
  return { line, chips };
}
