'use strict';
// Weather from Open-Meteo, asked only after a city is chosen.
async function online(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error();
    return await r.json();
  } catch { throw new Error('Počasí se nepodařilo načíst.'); }
}

function forecastOf(city, d) {
  const from = Math.max(0, d.hourly.time.findLastIndex((t) => t <= d.current.time));
  const hours = d.hourly.time.slice(from, from + 24).map((t, i) => ({
    time: t.slice(11, 16), temp: Math.round(d.hourly.temperature_2m[from + i]), code: d.hourly.weather_code[from + i],
    rain: d.hourly.precipitation_probability[from + i] ?? 0, day: !!d.hourly.is_day[from + i],
  }));
  const days = d.daily.time.map((t, i) => ({
    date: t, code: d.daily.weather_code[i], max: Math.round(d.daily.temperature_2m_max[i]), min: Math.round(d.daily.temperature_2m_min[i]),
  }));
  return {
    city, temp: Math.round(d.current.temperature_2m), feels: Math.round(d.current.apparent_temperature),
    wind: Math.round(d.current.wind_speed_10m), code: d.current.weather_code, day: !!d.current.is_day,
    sunrise: d.daily.sunrise[0].slice(11, 16), sunset: d.daily.sunset[0].slice(11, 16), hours, days,
  };
}

function createWeather() {
  let last = null;
  return {
    async forecast(c) {
      if (!c) return null;
      const key = `${c.lat},${c.lon}`;
      if (last?.key === key && Date.now() - last.at < 15 * 60000) return last.data;
      try {
        const d = await online(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&timezone=auto&forecast_days=6`
          + '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m'
          + '&hourly=temperature_2m,weather_code,precipitation_probability,is_day'
          + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset');
        last = { key, at: Date.now(), data: forecastOf(c.name, d) };
      } catch (e) {
        // An older forecast is better than none, for a while.
        if (last?.key !== key || Date.now() - last.at > 3 * 3600000) throw e;
      }
      return last.data;
    },
    async cities(q) {
      const d = await online('https://geocoding-api.open-meteo.com/v1/search?count=6&language=cs&format=json&name=' + encodeURIComponent(q));
      return (d.results || []).map((r) => ({ name: r.name, area: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));
    },
  };
}

module.exports = { createWeather, forecastOf };
