export type TimeOfDay =
  | "breakfast"
  | "lunch"
  | "evening snack"
  | "dinner"
  | "late-night";

export type WeatherCondition =
  | "clear"
  | "rainy"
  | "cloudy"
  | "warm"
  | "cool";

export interface LiveContext {
  timeOfDay: TimeOfDay;
  istTime: string;
  city: string | null;
  tempC: number | null;
  weatherCondition: WeatherCondition | null;
  suggestionHint: string;
}

const CITY_COORDS: Record<string, { lat: number; lon: number }> = {
  bengaluru: { lat: 12.9716, lon: 77.5946 },
  bangalore: { lat: 12.9716, lon: 77.5946 },
  mumbai: { lat: 19.076, lon: 72.8777 },
  delhi: { lat: 28.6139, lon: 77.209 },
  "new delhi": { lat: 28.6139, lon: 77.209 },
  hyderabad: { lat: 17.385, lon: 78.4867 },
  pune: { lat: 18.5204, lon: 73.8567 },
  chennai: { lat: 13.0827, lon: 80.2707 },
  kolkata: { lat: 22.5726, lon: 88.3639 },
  dehradun: { lat: 30.3165, lon: 78.0322 },
  jaipur: { lat: 26.9124, lon: 75.7873 },
  ahmedabad: { lat: 23.0225, lon: 72.5714 },
  chandigarh: { lat: 30.7333, lon: 76.7794 },
  kochi: { lat: 9.9312, lon: 76.2673 },
  lucknow: { lat: 26.8467, lon: 80.9462 },
  indore: { lat: 22.7196, lon: 75.8577 },
  gurugram: { lat: 28.4595, lon: 77.0266 },
  gurgaon: { lat: 28.4595, lon: 77.0266 },
  noida: { lat: 28.5355, lon: 77.391 },
  goa: { lat: 15.2993, lon: 74.124 },
  panaji: { lat: 15.4909, lon: 73.8278 },
};

const WEATHER_TIMEOUT_MS = 2000;

export function getIstTimeInfo(now: Date = new Date()): {
  timeOfDay: TimeOfDay;
  istTime: string;
} {
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number.parseInt(hourStr, 10) % 24;

  let timeOfDay: TimeOfDay;
  if (hour >= 5 && hour < 11) {
    timeOfDay = "breakfast";
  } else if (hour >= 11 && hour < 16) {
    timeOfDay = "lunch";
  } else if (hour >= 16 && hour < 19) {
    timeOfDay = "evening snack";
  } else if (hour >= 19 && hour < 23) {
    timeOfDay = "dinner";
  } else {
    timeOfDay = "late-night";
  }

  const formattedTime = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  return {
    timeOfDay,
    istTime: `${formattedTime} IST`,
  };
}

function classifyWeather(
  weatherCode: number | undefined,
  tempC: number
): WeatherCondition {
  // WMO weather codes for drizzle, rain, showers, or thunderstorms
  if (
    weatherCode !== undefined &&
    ((weatherCode >= 51 && weatherCode <= 67) ||
      (weatherCode >= 80 && weatherCode <= 82) ||
      (weatherCode >= 95 && weatherCode <= 99))
  ) {
    return "rainy";
  }
  // Overcast, cloudy, or foggy WMO codes
  if (
    weatherCode !== undefined &&
    ((weatherCode >= 2 && weatherCode <= 3) ||
      weatherCode === 45 ||
      weatherCode === 48)
  ) {
    return "cloudy";
  }
  if (tempC >= 30) return "warm";
  if (tempC <= 20) return "cool";
  return "clear";
}

function buildSuggestionHint(
  timeOfDay: TimeOfDay,
  weatherCondition: WeatherCondition | null
): string {
  const isRainyOrCool =
    weatherCondition === "rainy" || weatherCondition === "cool";
  const isWarm = weatherCondition === "warm";

  switch (timeOfDay) {
    case "breakfast":
      if (isRainyOrCool) {
        return "Suggest warm, comforting breakfast options like masala dosa, poha, idli-sambar, parathas, or hot filter coffee/chai.";
      }
      if (isWarm) {
        return "Suggest light, refreshing breakfast picks like idli, upma, fruit bowls, or cold lassi/smoothies.";
      }
      return "Suggest classic breakfast favorites like dosa, idli, poha, paratha, or omelettes (matching the user's diet).";
    case "lunch":
      if (isRainyOrCool) {
        return "Suggest hearty, comforting lunch dishes like rajma chawal, dal makhani, hot biryani, curries, or warm soup.";
      }
      if (isWarm) {
        return "Suggest lighter lunch meals like curd rice, fresh salads, wraps, bowls, or cooling raita/lassi pairings.";
      }
      return "Suggest filling, balanced lunch options like thalis, rice bowls, biryani, wraps, or curries with bread.";
    case "evening snack":
      if (isRainyOrCool) {
        return "Suggest warm, comforting snacks like pakoras, soup, samosas, momos, or hot chai.";
      }
      if (isWarm) {
        return "Suggest refreshing evening bites like chaat, sandwiches, rolls, cold coffee, or fresh juices.";
      }
      return "Suggest popular evening snacks like samosas, chaat, sandwiches, momos, or masala chai.";
    case "dinner":
      if (isRainyOrCool) {
        return "Suggest cozy, warm dinner picks like hot curries, dal tadka with naan, soups, noodles, or biryani.";
      }
      if (isWarm) {
        return "Suggest easy, lighter dinner choices like grilled plates, bowls, rolls, dosa, or South Indian classics.";
      }
      return "Suggest satisfying dinner favorites like curries with bread, biryani, fried rice, noodles, or comforting bowls.";
    case "late-night":
      if (isRainyOrCool) {
        return "Suggest warm, quick late-night cravings like Maggi/noodles, momos, hot rolls, soup, or toasted sandwiches.";
      }
      return "Suggest quick, satisfying late-night bites like rolls, burgers, pizzas, noodles, biryani, or desserts.";
  }
}

async function fetchWeatherForCity(
  city: string
): Promise<{ tempC: number; weatherCondition: WeatherCondition } | null> {
  const coords = CITY_COORDS[city.trim().toLowerCase()];
  if (!coords) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`;
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        weather_code?: number;
      };
    };

    const tempRaw = data.current?.temperature_2m;
    if (typeof tempRaw !== "number" || !Number.isFinite(tempRaw)) {
      return null;
    }

    const tempC = Math.round(tempRaw);
    const weatherCondition = classifyWeather(data.current?.weather_code, tempC);
    return { tempC, weatherCondition };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getLiveContext(
  city: string | null | undefined,
  now: Date = new Date()
): Promise<LiveContext> {
  const { timeOfDay, istTime } = getIstTimeInfo(now);
  const cleanCity = city?.trim() || null;

  const weather = cleanCity ? await fetchWeatherForCity(cleanCity) : null;
  const tempC = weather?.tempC ?? null;
  const weatherCondition = weather?.weatherCondition ?? null;

  return {
    timeOfDay,
    istTime,
    city: cleanCity,
    tempC,
    weatherCondition,
    suggestionHint: buildSuggestionHint(timeOfDay, weatherCondition),
  };
}

export function formatLiveContextForPrompt(ctx: LiveContext): string {
  const weatherText =
    ctx.tempC !== null && ctx.weatherCondition
      ? `${ctx.tempC}°C, ${ctx.weatherCondition}`
      : "unavailable";
  const cityText = ctx.city || "not specified";

  return [
    "",
    "**Current Time & Weather Context:**",
    `- IST Time: ${ctx.istTime} (${ctx.timeOfDay})`,
    `- City: ${cityText}`,
    `- Weather: ${weatherText}`,
    `- Suggestion Hint: ${ctx.suggestionHint}`,
    '- When the user asks open-ended questions (like "what should I eat?" or "suggest something"), naturally tailor your recommendations to this time of day and weather.',
    "- ALWAYS obey the user's diet, allergen, and budget guardrails first, and always look up live dishes via MCP tools.",
  ].join("\n");
}
