"use client";

import { useEffect, useState } from "react";

interface CitySelectProps {
  id: string;
  value: string;
  onChange: (city: string) => void;
  className?: string;
}

export function CitySelect({ id, value, onChange, className }: CitySelectProps) {
  const [cities, setCities] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/cities", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { cities?: string[] };
        if (active && Array.isArray(data.cities) && data.cities.length > 0) {
          setCities(data.cities);
        }
      } catch {
        // Fallback to current value / Bengaluru
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const options =
    cities.length > 0
      ? value && !cities.includes(value)
        ? [value, ...cities]
        : cities
      : [value || "Bengaluru"];

  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={
        className ??
        "w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
      }
    >
      {options.map((city) => (
        <option key={city} value={city}>
          {city}
        </option>
      ))}
      {!loaded && cities.length === 0 && (
        <option value={value || "Bengaluru"}>Loading cities…</option>
      )}
    </select>
  );
}
