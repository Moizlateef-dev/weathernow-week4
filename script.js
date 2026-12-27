// ==========================================================
// WeatherNow — script.js
// Week 4 (final release): saved cities, memory, share links,
// a daily summary, today's bar chart, offline support and
// calm motion — on top of Week 3 live Open-Meteo weather.
// ==========================================================

// ---------- Page state ----------
let currentData = null;       // last good weather on screen
let currentPlace = null;      // name/country/coordinates on screen
let savedCities = [];         // places the user saved (localStorage)
let unit = "C";               // "C" for Celsius, "F" for Fahrenheit
let chartHasGrown = false;    // today bars grow only once
let toastTimer = null;        // hides the toast after 5 seconds
let activeController = null;  // cancels the previous request
let requestNumber = 0;        // only the newest request may render
let lastFailedRequest = null; // what the Retry button should repeat
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// ---------- Grab the page elements we need ----------
const currentCard = document.getElementById("current-card");
const cityName = document.getElementById("current-city");
const countryName = document.getElementById("current-country");
const currentIcon = document.getElementById("current-icon");
const currentTemp = document.getElementById("current-temp");
const currentCondition = document.getElementById("current-condition");
const currentWind = document.getElementById("current-wind");
const currentHumidity = document.getElementById("current-humidity");
const updatedAt = document.getElementById("updated-at");
const hourlyRow = document.getElementById("hourly-row");
const hourlyCurve = document.getElementById("hourly-curve");
const conditionsGrid = document.getElementById("conditions-grid");
const forecastRow = document.getElementById("forecast-row");
const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchButton = document.getElementById("search-button");
const locationButton = document.getElementById("location-button");
const searchMessage = document.getElementById("search-message");
const retryButton = document.getElementById("retry-button");
const themeToggle = document.getElementById("theme-toggle");
const themeIcon = document.getElementById("theme-icon");
const themeLabel = document.getElementById("theme-label");
const unitToggle = document.getElementById("unit-toggle");
const unitLabel = document.getElementById("unit-label");
const rainLayer = document.getElementById("rain-layer");
const snowLayer = document.getElementById("snow-layer");
const mainElement = document.getElementById("main");
const savedChips = document.getElementById("saved-chips");
const savedEmpty = document.getElementById("saved-empty");
const saveButton = document.getElementById("save-button");
const saveStar = document.getElementById("save-star");
const saveLabel = document.getElementById("save-label");
const shareButton = document.getElementById("share-button");
const dailySummary = document.getElementById("daily-summary");
const offlineLabel = document.getElementById("offline-label");
const todayChart = document.getElementById("today-chart");
const todayLabels = document.getElementById("today-labels");
const todayReadout = document.getElementById("today-readout");
const toast = document.getElementById("toast");
const toastText = document.getElementById("toast-text");
const toastUndo = document.getElementById("toast-undo");
const toastLive = document.getElementById("toast-live");

// ---------- Small helpers ----------

// Turn an Open-Meteo weather code into a label, emoji and mood.
// isDay is 1 in daytime and 0 at night in the city's timezone.
function getCondition(code, isDay) {
  if (code === 0) {
    return isDay === 0
      ? { label: "Clear", emoji: "🌙", mood: "clear-night" }
      : { label: "Clear", emoji: "☀️", mood: "sunny" };
  }
  if (code === 1 || code === 2) {
    return { label: "Partly Cloudy", emoji: isDay === 0 ? "☁️" : "⛅", mood: "partly-cloudy" };
  }
  if (code === 3) {
    return { label: "Overcast", emoji: "☁️", mood: "cloudy" };
  }
  if (code === 45 || code === 48) {
    return { label: "Fog", emoji: "🌫️", mood: "fog" };
  }
  if (code >= 51 && code <= 57) {
    return { label: "Drizzle", emoji: "🌦️", mood: "rain" };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: "Rain", emoji: "🌧️", mood: "rain" };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { label: "Snow", emoji: "", mood: "snow" } // icon is SVG, see below;
  }
  if (code >= 95 && code <= 99) {
    return { label: "Thunderstorm", emoji: "⛈️", mood: "thunderstorm" };
  }

  // Unknown codes safely fall back to cloudy.
  return { label: "Cloudy", emoji: "☁️", mood: "cloudy" };
}

// Pick an emoji for a mood. Kept from Week 2 for the cards.
function getWeatherEmoji(condition) {
  const emojis = {
    "sunny": "☀️",
    "clear-night": "🌙",
    "partly-cloudy": "⛅",
    "cloudy": "☁️",
    "fog": "🌫️",
    "rain": "🌧️",
    "snow": "", // icon is SVG, see below
    "thunderstorm": "⛈️"
  };
  return emojis[condition] || "🌤️";
}

// The snow emoji shows as a white box on some systems, so
// snow uses a small inline SVG snowflake instead. It is a
// fixed string (never API/user text), sized like an emoji.
const SNOW_ICON_SVG =
  '<svg class="snow-icon" viewBox="0 0 24 24" fill="none" ' +
  'stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'aria-hidden="true" focusable="false">' +
  '<path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17"/>' +
  '<path d="M12 2l-2.5 2.5M12 2l2.5 2.5M12 22l-2.5-2.5M12 22l2.5-2.5"/>' +
  "</svg>";

// Icon markup for a condition: SVG for snow, emoji otherwise.
// Only fixed internal strings are returned, so this is safe
// to place with innerHTML; API/user text never goes here.
function conditionIconHtml(condition) {
  if (condition === "snow") return SNOW_ICON_SVG;
  return getWeatherEmoji(condition);
}

// Convert Celsius to Fahrenheit, rounded to a whole number.
function toFahrenheit(celsius) {
  return Math.round(celsius * 9 / 5 + 32);
}

// Format a Celsius temperature in whichever unit is chosen.
function formatTemp(celsius) {
  if (unit === "F") {
    return toFahrenheit(celsius) + "°F";
  }
  return Math.round(celsius) + "°C";
}

// UV label: Low, Moderate or High.
function getUvLabel(uv) {
  if (uv <= 2) return "Low";
  if (uv <= 5) return "Moderate";
  return "High";
}

// Open-Meteo times are already in the city's local time.
// Read the hour and minute as given; do not convert timezone.
function formatLocalTime(isoTime) {
  if (!isoTime || isoTime.indexOf("T") === -1) return "--";
  const timePart = isoTime.split("T")[1];
  let hour = Number(timePart.slice(0, 2));
  const minute = timePart.slice(3, 5);
  const suffix = hour >= 12 ? "PM" : "AM";
  hour = hour % 12;
  if (hour === 0) hour = 12;
  return hour + ":" + minute + " " + suffix;
}

// Make a friendly "Updated at" line from the API time.
function formatUpdatedAt(isoTime) {
  if (!isoTime) return "";
  const datePart = isoTime.split("T")[0];
  const day = new Date(datePart + "T12:00")
    .toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  return "Updated at " + formatLocalTime(isoTime) + " · " + day;
}

// ---------- Open-Meteo API calls ----------

// Step 1: turn a city name into latitude and longitude.
async function getCoordinates(city, signal) {
  const url = "https://geocoding-api.open-meteo.com/v1/search?name=" +
    encodeURIComponent(city) + "&count=1";
  const response = await fetch(url, { signal: signal });

  if (!response.ok) {
    throw new Error("Geocoding request failed");
  }

  const json = await response.json();
  if (!json.results || json.results.length === 0) {
    const error = new Error("City not found");
    error.name = "CityNotFoundError";
    throw error;
  }

  const place = json.results[0];
  return {
    name: place.name,
    country: place.country || "",
    latitude: place.latitude,
    longitude: place.longitude
  };
}

// Step 2: get current, hourly and daily weather for a place.
async function getWeather(lat, lon, signal) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    timezone: "auto",
    forecast_days: "7",
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,surface_pressure,is_day",
    hourly: "temperature_2m,weather_code,visibility,uv_index",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max"
  });
  const url = "https://api.open-meteo.com/v1/forecast?" + params.toString();
  const response = await fetch(url, { signal: signal });

  if (!response.ok) {
    throw new Error("Weather request failed");
  }

  return response.json();
}

// Turn the API JSON into the same shape Week 2 rendered.
function toWeatherShape(json, place) {
  const now = json.current;
  const condition = getCondition(now.weather_code, now.is_day);

  // Find the city's current hour inside the hourly list.
  const currentHour = now.time.slice(0, 13); // YYYY-MM-DDTHH
  let startIndex = json.hourly.time.findIndex(function (time) {
    return time.slice(0, 13) === currentHour;
  });
  if (startIndex === -1) startIndex = 0;

  // Next 24 hours from that hour. The first card says "Now".
  const hourly = json.hourly.time
    .slice(startIndex, startIndex + 24)
    .map(function (time, index) {
      const apiIndex = startIndex + index;
      const hour = Number(time.slice(11, 13));
      const isDay = hour >= 6 && hour < 19 ? 1 : 0;
      const hourCondition = getCondition(json.hourly.weather_code[apiIndex], isDay);
      return {
        time: formatLocalTime(time),
        temp: json.hourly.temperature_2m[apiIndex],
        condition: hourCondition.mood,
        emoji: hourCondition.emoji
      };
    });

  // Daily cards keep the API date; renderForecast names the day.
  const daily = json.daily.time.map(function (date, index) {
    const dayCondition = getCondition(json.daily.weather_code[index], 1);
    return {
      date: date,
      condition: dayCondition.mood,
      emoji: dayCondition.emoji,
      max: json.daily.temperature_2m_max[index],
      min: json.daily.temperature_2m_min[index]
    };
  });

  // Visibility is hourly and comes in metres, so show km.
  const visibilityMetres = json.hourly.visibility[startIndex];

  // Today's 24 hours (city local date) for the bar chart.
  const todayDate = now.time.slice(0, 10);
  const today = [];
  json.hourly.time.forEach(function (time, index) {
    if (time.slice(0, 10) === todayDate) {
      today.push({
        hour: Number(time.slice(11, 13)),
        time: formatLocalTime(time),
        temp: json.hourly.temperature_2m[index]
      });
    }
  });

  return {
    current: {
      city: place.name,
      country: place.country || "",
      latitude: place.latitude,
      longitude: place.longitude,
      condition: condition.mood,
      conditionLabel: condition.label,
      emoji: condition.emoji,
      isDay: now.is_day,
      temp: now.temperature_2m,
      feelsLike: now.apparent_temperature,
      wind: Math.round(now.wind_speed_10m),
      humidity: Math.round(now.relative_humidity_2m),
      uv: Math.round(json.daily.uv_index_max[0]),
      pressure: Math.round(now.surface_pressure),
      visibility: Math.round((visibilityMetres / 1000) * 10) / 10,
      sunrise: formatLocalTime(json.daily.sunrise[0]),
      sunset: formatLocalTime(json.daily.sunset[0]),
      // Raw city-local times, kept for the sunrise-sunset arc.
      nowTime: now.time,
      sunriseTime: json.daily.sunrise[0],
      sunsetTime: json.daily.sunset[0],
      updatedAt: formatUpdatedAt(now.time),
      // Chance of rain/snow today, for the one-line summary.
      precipChance: json.daily.precipitation_probability_max
        ? json.daily.precipitation_probability_max[0]
        : null
    },
    hourly: hourly,
    daily: daily,
    today: today
  };
}

// ---------- Rain and snow effects ----------

// Small helper: a random number between min and max.
function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

// Create the rain drops once. Three depth layers make it
// look real: far drops are thin, short, faint and slow;
// near drops are thicker, longer, darker and fast.
function createRain() {
  if (rainLayer.childElementCount > 0) {
    return;
  }

  const total = window.innerWidth < 600 ? 45 : 90;
  const layers = [
    { share: 0.4, width: 1.5, minLength: 10, maxLength: 14, opacity: 0.45, minTime: 1.1,  maxTime: 1.4 },
    { share: 0.4, width: 2,   minLength: 16, maxLength: 22, opacity: 0.65, minTime: 0.8,  maxTime: 1.0 },
    { share: 0.2, width: 2.5, minLength: 24, maxLength: 32, opacity: 0.85, minTime: 0.55, maxTime: 0.7 }
  ];

  layers.forEach(function (layer) {
    const count = Math.round(total * layer.share);

    for (let i = 0; i < count; i++) {
      const drop = document.createElement("span");
      drop.className = "drop";

      const duration = randomBetween(layer.minTime, layer.maxTime);
      drop.style.left = randomBetween(0, 100) + "%";
      drop.style.width = layer.width + "px";
      drop.style.height = randomBetween(layer.minLength, layer.maxLength) + "px";
      drop.style.opacity = layer.opacity;
      drop.style.animationDuration = duration + "s";
      // Negative delay: rain is already falling, with no visible loop.
      drop.style.animationDelay = -randomBetween(0, duration) + "s";

      rainLayer.appendChild(drop);
    }
  });
}

function removeRain() {
  rainLayer.innerHTML = "";
}

// Snow uses the same idea as rain, but flakes are round and slow.
function createSnow() {
  if (snowLayer.childElementCount > 0) {
    return;
  }

  const total = window.innerWidth < 600 ? 36 : 70;
  for (let i = 0; i < total; i++) {
    const flake = document.createElement("span");
    flake.className = "snowflake";
    const size = randomBetween(3, 7);
    const duration = randomBetween(6, 11);

    flake.style.left = randomBetween(0, 100) + "%";
    flake.style.width = size + "px";
    flake.style.height = size + "px";
    flake.style.opacity = randomBetween(0.45, 0.95);
    flake.style.animationDuration = duration + "s";
    flake.style.animationDelay = -randomBetween(0, duration) + "s";

    snowLayer.appendChild(flake);
  }
}

function removeSnow() {
  snowLayer.innerHTML = "";
}

// ---------- Render functions ----------

// Count the big temperature up once after a successful load.
function countUpTemperature(celsius) {
  const target = unit === "F" ? toFahrenheit(celsius) : Math.round(celsius);
  const suffix = unit === "F" ? "°F" : "°C";

  if (reducedMotion.matches) {
    currentTemp.textContent = target + suffix;
    return;
  }

  const start = performance.now();
  const duration = 650;

  function step(now) {
    const progress = Math.min((now - start) / duration, 1);
    currentTemp.textContent = Math.round(target * progress) + suffix;
    if (progress < 1) {
      requestAnimationFrame(step);
    }
  }

  requestAnimationFrame(step);
}

// Fill the big current-weather card, set the page mood
// colour, and switch the sky animation.
function renderCurrent(data, animateTemp) {
  const now = data.current;

  // API and user text always go in with textContent.
  cityName.textContent = now.city;
  countryName.textContent = now.country;
  if (now.condition === "snow") {
    currentIcon.innerHTML = SNOW_ICON_SVG;
  } else {
    currentIcon.textContent = getWeatherEmoji(now.condition);
  }
  currentCondition.textContent = now.conditionLabel;
  currentWind.textContent = now.wind + " km/h";
  currentHumidity.textContent = now.humidity + "%";
  updatedAt.textContent = now.updatedAt;
  dailySummary.textContent = buildDailySummary(data);
  updateSaveButton();

  if (animateTemp) {
    countUpTemperature(now.temp);
  } else {
    currentTemp.textContent = formatTemp(now.temp);
  }

  // Card animation class follows the real condition.
  currentCard.className = "current-card " + now.condition;

  // Page mood follows the condition. Keep manual night mode,
  // and keep the loading shimmer while a request is running.
  const classes = [];
  if (document.body.classList.contains("night")) classes.push("night");
  if (document.body.classList.contains("is-loading")) classes.push("is-loading");
  if (document.body.classList.contains("just-loaded")) classes.push("just-loaded");
  classes.push("mood-" + now.condition);
  document.body.className = classes.join(" ");

  // Rain also falls in thunderstorms. Snow has its own layer.
  if (now.condition === "rain" || now.condition === "thunderstorm") {
    createRain();
  } else {
    removeRain();
  }

  if (now.condition === "snow") {
    createSnow();
  } else {
    removeSnow();
  }
}

// Build the 24 hourly cards. The first one is "Now".
function renderHourly(hours) {
  hourlyRow.innerHTML = hours.map(function (hour, index) {
    const nowClass = index === 0 ? " hourly-now" : "";
    const timeLabel = index === 0 ? "Now" : hour.time;
    return `
      <article class="hourly-card${nowClass}">
        <p class="hourly-time">${timeLabel}</p>
        <p class="hourly-icon" aria-hidden="true">${conditionIconHtml(hour.condition)}</p>
        <p class="hourly-temp">${formatTemp(hour.temp)}</p>
      </article>`;
  }).join("");

  drawHourlyCurve(hours);
}

// Turn points into a smooth curved SVG path.
// Each segment bends gently towards the next point,
// so the line flows instead of zig-zagging.
function smoothPath(points) {
  if (points.length < 2) return "";
  let path = "M " + points[0].x + " " + points[0].y;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(i + 2, points.length - 1)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    path += " C " + c1x.toFixed(1) + " " + c1y.toFixed(1) +
      ", " + c2x.toFixed(1) + " " + c2y.toFixed(1) +
      ", " + p2.x + " " + p2.y;
  }
  return path;
}

// Draw the temperature curve above the hourly cards.
// One point per hour, sitting over the middle of its card,
// so the line and the cards always line up while scrolling.
function drawHourlyCurve(hours) {
  const cards = hourlyRow.querySelectorAll(".hourly-card");
  if (cards.length === 0 || hours.length === 0) {
    hourlyCurve.innerHTML = "";
    return;
  }

  const height = 72;      // total SVG height
  const topPad = 20;      // room for the temperature labels
  const bottomPad = 10;
  const width = hourlyRow.scrollWidth;

  const temps = hours.map(function (hour) { return hour.temp; });
  const minTemp = Math.min.apply(null, temps);
  const maxTemp = Math.max.apply(null, temps);
  const span = maxTemp - minTemp || 1; // avoid dividing by zero

  // x = middle of each card, y = temperature scaled to height.
  const points = hours.map(function (hour, index) {
    const card = cards[index];
    const x = card.offsetLeft + card.offsetWidth / 2;
    const y = topPad + (maxTemp - hour.temp) / span * (height - topPad - bottomPad);
    return { x: Math.round(x), y: Math.round(y) };
  });

  const line = smoothPath(points);
  // Soft filled area under the line, down to the bottom.
  const area = line + " L " + points[points.length - 1].x + " " + height +
    " L " + points[0].x + " " + height + " Z";

  const dots = points.map(function (point, index) {
    const dotClass = index === 0 ? "curve-dot curve-dot-now" : "curve-dot";
    return '<circle class="' + dotClass + '" cx="' + point.x +
      '" cy="' + point.y + '" r="' + (index === 0 ? 4.5 : 3) + '"></circle>';
  }).join("");

  const labels = points.map(function (point, index) {
    const labelClass = index === 0 ? "curve-label curve-label-now" : "curve-label";
    return '<text class="' + labelClass + '" x="' + point.x +
      '" y="' + (point.y - 9) + '">' + formatTemp(hours[index].temp) + "</text>";
  }).join("");

  hourlyCurve.innerHTML =
    '<svg class="curve-svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + " " + height + '" aria-hidden="true">' +
    '<path class="curve-area" d="' + area + '"></path>' +
    '<path class="curve-line" d="' + line + '"></path>' +
    dots + labels + "</svg>";
}

// Build the 7-day forecast cards. Midday avoids day shifting.
// Each card also gets a small range bar: the week's coldest
// and warmest temperatures set the ends of the track, and
// the coloured bar shows where that day sits inside the week.
function renderForecast(days) {
  forecastRow.innerHTML = days.map(function (day) {
    const dayName = new Date(day.date + "T12:00")
      .toLocaleDateString("en-IN", { weekday: "short" });
    return `
      <article class="forecast-card">
        <p class="forecast-day">${dayName}</p>
        <p class="forecast-icon" aria-hidden="true">${conditionIconHtml(day.condition)}</p>
        <p class="forecast-temps">
          <span class="forecast-max">${formatTemp(day.max)}</span>
          <span class="forecast-min">${formatTemp(day.min)}</span>
        </p>
        <div class="range-track" aria-hidden="true"><span class="range-bar"></span></div>
      </article>`;
  }).join("");

  // The whole week's coldest min and warmest max.
  const weekMin = Math.min.apply(null, days.map(function (day) { return day.min; }));
  const weekMax = Math.max.apply(null, days.map(function (day) { return day.max; }));
  const weekSpan = weekMax - weekMin || 1; // avoid dividing by zero

  // Place each day's bar on its track, as percentages.
  const bars = forecastRow.querySelectorAll(".range-bar");
  days.forEach(function (day, index) {
    let left = (day.min - weekMin) / weekSpan * 100;
    let barWidth = (day.max - day.min) / weekSpan * 100;

    // Keep tiny ranges visible, without spilling off the track.
    if (barWidth < 8) barWidth = 8;
    if (left + barWidth > 100) left = 100 - barWidth;
    if (left < 0) left = 0;

    bars[index].style.left = left + "%";
    bars[index].style.width = barWidth + "%";
  });
}

// Minutes since midnight from a city-local ISO time,
// read exactly as given, with no timezone conversion.
function minutesOfDay(isoTime) {
  if (!isoTime || isoTime.indexOf("T") === -1) return 0;
  const timePart = isoTime.split("T")[1];
  return Number(timePart.slice(0, 2)) * 60 + Number(timePart.slice(3, 5));
}

// Build the sunrise-sunset arc: a half circle with a sun dot
// travelling from sunrise (left) to sunset (right), placed by
// the city's local time. At night a moon dot makes the same
// journey across the arc.
function buildSunArc(data) {
  const now = data.current;
  const sunriseMin = minutesOfDay(now.sunriseTime);
  const sunsetMin = minutesOfDay(now.sunsetTime);
  const nowMin = minutesOfDay(now.nowTime);
  const dayLength = Math.max(sunsetMin - sunriseMin, 1);
  const nightLength = Math.max(24 * 60 - dayLength, 1);

  // How far through the day (or night) the city is, 0 to 1.
  const isNight = nowMin < sunriseMin || nowMin >= sunsetMin;
  let progress;
  if (!isNight) {
    progress = (nowMin - sunriseMin) / dayLength;
  } else if (nowMin >= sunsetMin) {
    progress = (nowMin - sunsetMin) / nightLength;
  } else {
    // Before sunrise: the night started at yesterday's sunset.
    progress = (nowMin + 24 * 60 - sunsetMin) / nightLength;
  }
  progress = Math.min(Math.max(progress, 0), 1);

  // Arc geometry: centre (160, 104), radius 128.
  const cx = 160;
  const cy = 104;
  const r = 128;
  const angle = Math.PI * (1 - progress); // left at 0, right at 1
  const dotX = Math.round((cx + r * Math.cos(angle)) * 10) / 10;
  const dotY = Math.round((cy - r * Math.sin(angle)) * 10) / 10;

  // The travelled part of the arc, drawn in the accent colour.
  const travelled = "M " + (cx - r) + " " + cy +
    " A " + r + " " + r + " 0 0 1 " + dotX + " " + dotY;

  // Sun: gold circle with short rays. Moon: pale crescent,
  // made by cutting a shifted circle out with a mask.
  let dot;
  if (isNight) {
    dot =
      '<defs><mask id="moon-mask">' +
      '<rect x="0" y="-44" width="320" height="164" fill="white"></rect>' +
      '<circle cx="' + (dotX + 6) + '" cy="' + (dotY - 4) + '" r="9" fill="black"></circle>' +
      "</mask></defs>" +
      '<circle class="arc-moon" cx="' + dotX + '" cy="' + dotY +
      '" r="10" mask="url(#moon-mask)"></circle>';
  } else {
    let rays = "";
    for (let i = 0; i < 8; i++) {
      const rayAngle = i * Math.PI / 4;
      const x1 = Math.round((dotX + 14 * Math.cos(rayAngle)) * 10) / 10;
      const y1 = Math.round((dotY + 14 * Math.sin(rayAngle)) * 10) / 10;
      const x2 = Math.round((dotX + 19 * Math.cos(rayAngle)) * 10) / 10;
      const y2 = Math.round((dotY + 19 * Math.sin(rayAngle)) * 10) / 10;
      rays += '<line class="arc-ray" x1="' + x1 + '" y1="' + y1 +
        '" x2="' + x2 + '" y2="' + y2 + '"></line>';
    }
    dot = rays + '<circle class="arc-sun" cx="' + dotX + '" cy="' + dotY + '" r="10"></circle>';
  }

  // City name stays out of this label: it is API text, and
  // this string goes into innerHTML.
  const arcLabel = isNight
    ? "Night now. Sunrise " + now.sunrise + ", sunset " + now.sunset + "."
    : "Daytime now. Sunrise " + now.sunrise + ", sunset " + now.sunset + ".";

  return `
    <article class="condition-card sun-arc-card">
      <p class="condition-label"><span aria-hidden="true">${isNight ? "🌙" : "☀️"}</span> Sunrise · Sunset</p>
      <svg class="sun-arc" viewBox="0 -44 320 164" role="img" aria-label="${arcLabel}">
        <path class="arc-track" d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}"></path>
        <path class="arc-progress" d="${travelled}"></path>
        <line class="arc-horizon" x1="16" y1="${cy}" x2="304" y2="${cy}"></line>
        ${dot}
      </svg>
      <p class="arc-times">
        <span>🌅 ${now.sunrise}</span>
        <span>🌇 ${now.sunset}</span>
      </p>
    </article>`;
}

// Build the conditions grid. UV is today's maximum.
// Sunrise and sunset live in the wide arc card below.
function renderConditions(data) {
  const now = data.current;

  const items = [
    { icon: "🌡️", label: "Feels Like", value: formatTemp(now.feelsLike) },
    { icon: "🔆", label: "UV Index",   value: now.uv + " · " + getUvLabel(now.uv) },
    { icon: "⏲️", label: "Pressure",   value: now.pressure + " hPa" },
    { icon: "👁️", label: "Visibility", value: now.visibility + " km" }
  ];

  conditionsGrid.innerHTML = items.map(function (item) {
    return `
      <article class="condition-card">
        <p class="condition-label"><span aria-hidden="true">${item.icon}</span> ${item.label}</p>
        <p class="condition-value">${item.value}</p>
      </article>`;
  }).join("") + buildSunArc(data);
}

// Draw the whole page from the last good live data.
function renderAll(animateTemp) {
  if (!currentData) return;
  renderCurrent(currentData, animateTemp);
  renderHourly(currentData.hourly);
  renderTodayChart(currentData);
  renderConditions(currentData);
  renderForecast(currentData.daily);
  renderSavedChips(); // refresh which chip is highlighted
}

// Placeholder cards for the very first load.
function renderSkeletonCards() {
  hourlyCurve.innerHTML = "";
  hourlyRow.innerHTML = Array.from({ length: 8 }, function () {
    return '<article class="hourly-card skeleton-card" aria-hidden="true">.</article>';
  }).join("");
  conditionsGrid.innerHTML = Array.from({ length: 4 }, function () {
    return '<article class="condition-card skeleton-card" aria-hidden="true">.</article>';
  }).join("") +
    '<article class="condition-card sun-arc-card skeleton-card" aria-hidden="true">.</article>';
  forecastRow.innerHTML = Array.from({ length: 7 }, function () {
    return '<article class="forecast-card skeleton-card" aria-hidden="true">.</article>';
  }).join("");
  todayChart.innerHTML = "";
  todayLabels.innerHTML = "";
}

// A designed empty state if the first load fails.
function renderEmptyState() {
  cityName.textContent = "No weather yet";
  countryName.textContent = "";
  currentIcon.textContent = "🌤️";
  currentTemp.textContent = "--°" + unit;
  currentCondition.textContent = "Live weather could not load.";
  currentWind.textContent = "-- km/h";
  currentHumidity.textContent = "--%";
  updatedAt.textContent = "Check your connection, then press Retry.";
  currentCard.className = "current-card cloudy";
  removeRain();
  removeSnow();

  const empty = '<article class="empty-card">Weather will appear here after a successful load.</article>';
  hourlyCurve.innerHTML = "";
  hourlyRow.innerHTML = empty;
  conditionsGrid.innerHTML = empty;
  forecastRow.innerHTML = empty;
  todayChart.innerHTML = "";
  todayLabels.innerHTML = "";
  dailySummary.textContent = "";
  updateSaveButton();
}

// ---------- Loading, errors and request control ----------

function setLoading(isLoading, cityLabel) {
  document.body.classList.toggle("is-loading", isLoading);
  searchButton.disabled = isLoading;
  locationButton.disabled = isLoading;

  if (isLoading) {
    retryButton.hidden = true;
    searchMessage.textContent = "Checking the sky over " + cityLabel + "…";
    if (!currentData) {
      renderSkeletonCards();
    }
  }
}

function showError(message, request, canRetry) {
  searchMessage.textContent = message;
  lastFailedRequest = canRetry ? request : null;
  retryButton.hidden = !canRetry;

  // Keep the last good weather. Only a failed first load
  // replaces the placeholders with the empty state.
  if (!currentData) {
    renderEmptyState();
  }
}

// Load weather for a city name or for known coordinates.
// A new call cancels the old one, and each chain times out
// after 10 seconds.
async function loadWeather(request) {
  const myRequest = ++requestNumber;

  if (activeController) {
    activeController.abort();
  }

  const controller = new AbortController();
  activeController = controller;
  let timedOut = false;
  const timeoutId = setTimeout(function () {
    timedOut = true;
    controller.abort();
  }, 10000);

  const label = request.type === "location" ? "your location" : (request.city || (request.place && request.place.name) || "your city");
  setLoading(true, label);
  // Old content gently fades while the new city loads.
  if (currentData) mainElement.classList.add("city-changing");

  try {
    let place;
    if (request.type === "location") {
      place = {
        name: "Your location",
        country: "",
        latitude: request.latitude,
        longitude: request.longitude
      };
    } else if (request.type === "coords") {
      // Saved chip or share link: coordinates are already known,
      // so geocoding is skipped completely.
      place = {
        name: request.name,
        country: request.country || "",
        latitude: request.latitude,
        longitude: request.longitude
      };
    } else {
      place = await getCoordinates(request.city, controller.signal);
    }

    const json = await getWeather(place.latitude, place.longitude, controller.signal);

    // A slow old reply must never replace a newer city.
    if (myRequest !== requestNumber) return;

    currentData = toWeatherShape(json, place);
    currentPlace = place;
    lastFailedRequest = null;
    offlineLabel.hidden = true;
    // Remember this city and weather for next visit / offline.
    rememberLastCity(place);
    cacheLastWeather();
    retryButton.hidden = true;
    searchMessage.textContent = "";

    // Stop shimmer first, then fade the fresh cards in once.
    setLoading(false);
    document.body.classList.remove("just-loaded");
    void document.body.offsetWidth; // restart the CSS animation
    document.body.classList.add("just-loaded");
    renderAll(true);
    mainElement.classList.remove("city-changing");
    setTimeout(function () {
      document.body.classList.remove("just-loaded");
    }, 700);
  } catch (error) {
    // Superseded requests stay silent.
    if (myRequest !== requestNumber) return;

    setLoading(false);
    mainElement.classList.remove("city-changing");

    // Offline with nothing on screen: show the last saved
    // weather, clearly labelled — never as if it were live.
    if (!currentData && error.name !== "CityNotFoundError" && showCachedWeather()) {
      searchMessage.textContent = "You are offline. Showing the last saved weather.";
      lastFailedRequest = request;
      retryButton.hidden = false;
      return;
    }

    if (error.name === "CityNotFoundError") {
      showError("City not found. Check the spelling.", request, false);
    } else if (timedOut) {
      showError("The weather took too long to load. Please try again.", request, true);
    } else if (error.name === "AbortError") {
      // A newer request owns the page now.
      return;
    } else {
      showError("Could not load live weather. Check your connection and try again.", request, true);
    }
  } finally {
    clearTimeout(timeoutId);
    if (myRequest === requestNumber) {
      activeController = null;
      setLoading(false);
    }
  }
}

// ---------- Search ----------
searchForm.addEventListener("submit", function (event) {
  event.preventDefault(); // stop the page from reloading

  const typed = cityInput.value.trim();
  if (typed === "") {
    retryButton.hidden = true;
    searchMessage.textContent = "Please enter a city name";
    return;
  }

  loadWeather({ type: "city", city: typed });
});

// ---------- Use my location ----------
locationButton.addEventListener("click", function () {
  if (!navigator.geolocation) {
    searchMessage.textContent = "Location is not available in this browser. Search for a city instead.";
    return;
  }

  searchMessage.textContent = "Finding your location…";
  retryButton.hidden = true;
  locationButton.classList.add("is-locating"); // pin pulses

  navigator.geolocation.getCurrentPosition(
    function (position) {
      locationButton.classList.remove("is-locating");
      loadWeather({
        type: "location",
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      });
    },
    function () {
      locationButton.classList.remove("is-locating");
      searchMessage.textContent = "Location permission was denied or unavailable. Search for a city instead.";
    },
    { timeout: 10000 }
  );
});

// ---------- Retry the last failed request ----------
retryButton.addEventListener("click", function () {
  if (lastFailedRequest) {
    loadWeather(lastFailedRequest);
  }
});

// Restart a one-time CSS animation on an element.
function restartAnimation(element, className) {
  element.classList.remove(className);
  void element.offsetWidth; // restart the CSS animation
  element.classList.add(className);
}

// ---------- Day / night theme toggle ----------
function applyTheme(isNight, animate) {
  // Keep <html> (set before paint by the head script) and
  // <body> in sync, so the toggle never fights the flash fix.
  document.documentElement.classList.toggle("night", isNight);
  document.body.classList.toggle("night", isNight);
  themeIcon.textContent = isNight ? "☀️" : "🌙";
  themeLabel.textContent = isNight ? "Day" : "Night";
  if (animate) restartAnimation(themeIcon, "spin-once");
  themeToggle.setAttribute("aria-pressed", String(isNight));
  themeToggle.setAttribute(
    "aria-label",
    isNight ? "Switch to day theme" : "Switch to night theme"
  );
}

themeToggle.addEventListener("click", function () {
  const isNight = !(document.body.classList.contains("night") ||
    document.documentElement.classList.contains("night"));
  applyTheme(isNight, true);
  storageSet(KEYS.theme, isNight ? "night" : "day");
});

// ---------- °C / °F toggle ----------
function applyUnit(newUnit, animate) {
  unit = newUnit;
  unitLabel.textContent = unit === "C" ? "°F" : "°C";
  if (animate) restartAnimation(unitLabel, "flip");
  unitToggle.setAttribute("aria-pressed", String(unit === "F"));
  unitToggle.setAttribute(
    "aria-label",
    unit === "C"
      ? "Show temperatures in Fahrenheit"
      : "Show temperatures in Celsius"
  );
}

unitToggle.addEventListener("click", function () {
  applyUnit(unit === "C" ? "F" : "C", true);
  storageSet(KEYS.unit, unit);
  // Data stays in Celsius; only the display converts.
  renderAll(false);
});

// Week 4 functions and first-visit logic are below.

// ==========================================================
// Week 4 — saved cities, memory, share, summary, chart,
// offline support and calm motion.
// ==========================================================

// ---------- Safe localStorage ----------
// Every read and write is wrapped in try/catch: private
// mode, full storage or broken data must never break the page.
const KEYS = {
  saved: "weathernow4.savedCities",
  lastCity: "weathernow4.lastCity",
  unit: "weathernow4.unit",
  theme: "weathernow4.theme",
  lastWeather: "weathernow4.lastWeather"
};

function storageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (error) {
    return null;
  }
}

function storageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    // Storage full or blocked: the app still works without it.
  }
}

function storageGetJson(key) {
  const raw = storageGet(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    return null; // broken JSON is ignored, never thrown
  }
}

// A place is only trusted if every field checks out.
function validPlace(place) {
  return Boolean(place) &&
    typeof place.name === "string" &&
    place.name.trim().length > 0 &&
    place.name.length <= 80 &&
    typeof place.latitude === "number" &&
    typeof place.longitude === "number" &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    place.latitude >= -90 && place.latitude <= 90 &&
    place.longitude >= -180 && place.longitude <= 180;
}

function cleanPlace(place) {
  return {
    name: place.name.trim(),
    country: typeof place.country === "string" ? place.country.slice(0, 80) : "",
    latitude: place.latitude,
    longitude: place.longitude
  };
}

// Two places are the same city if their coordinates match
// when rounded to 2 decimals (about 1 km).
function samePlace(a, b) {
  if (!a || !b) return false;
  return a.latitude.toFixed(2) === b.latitude.toFixed(2) &&
    a.longitude.toFixed(2) === b.longitude.toFixed(2);
}

function placeKey(place) {
  return place.latitude.toFixed(2) + "," + place.longitude.toFixed(2);
}

// ---------- Toast (Undo / link copied) ----------
function showToast(message, undoAction) {
  toastText.textContent = message;
  toastLive.textContent = message;
  toast.hidden = false;
  toastUndo.hidden = !undoAction;
  toastUndo.onclick = function () {
    hideToast();
    if (undoAction) undoAction();
  };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 5000); // Undo lives 5 seconds
}

function hideToast() {
  toast.hidden = true;
  toastUndo.onclick = null;
  clearTimeout(toastTimer);
}

// ---------- Saved cities ----------
function loadSavedCities() {
  const stored = storageGetJson(KEYS.saved);
  if (!Array.isArray(stored)) return [];
  // Keep only valid entries, and drop duplicates.
  const clean = [];
  stored.forEach(function (entry) {
    if (validPlace(entry) &&
        !clean.some(function (place) { return samePlace(place, entry); })) {
      clean.push(cleanPlace(entry));
    }
  });
  return clean;
}

function persistSavedCities() {
  storageSet(KEYS.saved, JSON.stringify(savedCities));
}

function isSaved(place) {
  return savedCities.some(function (saved) { return samePlace(saved, place); });
}

// The star fills and the label changes when the city on
// screen is already saved.
function updateSaveButton() {
  const saved = Boolean(currentPlace) && isSaved(currentPlace);
  saveStar.textContent = saved ? "★" : "☆";
  saveLabel.textContent = saved ? "Saved" : "Save city";
  saveButton.setAttribute("aria-pressed", String(saved));
  saveButton.setAttribute(
    "aria-label",
    saved ? "Remove this city from saved cities" : "Save this city"
  );
}

// Draw the saved-city chips. Names go in with textContent,
// so stored text can never inject HTML.
function renderSavedChips(newPlace) {
  // Remember focus so re-rendering never drops keyboard users.
  const active = document.activeElement;
  const activeKey = active && active.dataset ? active.dataset.chipKey : null;
  const activeWasRemove = Boolean(active && active.classList &&
    active.classList.contains("chip-remove"));

  savedChips.innerHTML = "";
  savedEmpty.hidden = savedCities.length > 0;

  savedCities.forEach(function (place) {
    const chip = document.createElement("span");
    chip.className = "saved-chip";
    if (currentPlace && samePlace(place, currentPlace)) {
      chip.classList.add("is-current");
    }
    if (newPlace && samePlace(place, newPlace)) {
      chip.classList.add("chip-new");
    }

    const cityButton = document.createElement("button");
    cityButton.type = "button";
    cityButton.className = "chip-city";
    cityButton.dataset.chipKey = placeKey(place);
    cityButton.textContent = "★ " + place.name;
    cityButton.setAttribute(
      "aria-label",
      "Show weather for " + place.name + (place.country ? ", " + place.country : "")
    );
    if (currentPlace && samePlace(place, currentPlace)) {
      cityButton.setAttribute("aria-current", "true");
    }
    cityButton.addEventListener("click", function () {
      // Stored coordinates: no geocoding needed.
      loadWeather({
        type: "coords",
        name: place.name,
        country: place.country,
        latitude: place.latitude,
        longitude: place.longitude
      });
    });

    // A separate remove button beside the city button —
    // never a button inside a button.
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "chip-remove";
    removeButton.dataset.chipKey = placeKey(place);
    removeButton.textContent = "×";
    removeButton.setAttribute("aria-label", "Remove " + place.name + " from saved cities");
    removeButton.addEventListener("click", function () {
      removeSavedCity(place, chip);
    });

    chip.appendChild(cityButton);
    chip.appendChild(removeButton);
    savedChips.appendChild(chip);
  });

  // Put focus back where it was, if that chip still exists.
  if (activeKey) {
    const selector = (activeWasRemove ? ".chip-remove" : ".chip-city") +
      '[data-chip-key="' + activeKey + '"]';
    const restored = savedChips.querySelector(selector);
    if (restored) restored.focus();
  }
}

// Remove a saved city, with a 5-second Undo toast.
function removeSavedCity(place, chipElement) {
  const index = savedCities.findIndex(function (saved) {
    return samePlace(saved, place);
  });
  if (index === -1) return;
  const removed = savedCities[index];

  function finishRemoval() {
    savedCities.splice(index, 1);
    persistSavedCities();
    renderSavedChips();
    updateSaveButton();
    showToast("Removed " + removed.name + " from saved cities.", function () {
      savedCities.splice(Math.min(index, savedCities.length), 0, removed);
      persistSavedCities();
      renderSavedChips(removed);
      updateSaveButton();
      const restored = savedChips.querySelector(
        '.chip-city[data-chip-key="' + placeKey(removed) + '"]');
      if (restored) restored.focus();
    });

    // Keep focus sensible: next chip, or the Save button.
    const nextChip = savedChips.querySelectorAll(".chip-city")[
      Math.min(index, savedCities.length - 1)];
    if (nextChip) {
      nextChip.focus();
    } else {
      saveButton.focus();
    }
  }

  if (chipElement && !reducedMotion.matches) {
    chipElement.classList.add("chip-leaving"); // shrinks away
    setTimeout(finishRemoval, 260);
  } else {
    finishRemoval();
  }
}

// Save / unsave the city currently on screen.
saveButton.addEventListener("click", function () {
  if (!currentPlace) return;

  if (isSaved(currentPlace)) {
    removeSavedCity(currentPlace, null);
    return;
  }

  const place = cleanPlace(currentPlace);
  savedCities.push(place);
  persistSavedCities();
  renderSavedChips(place); // new chip slides in
  updateSaveButton();
  restartAnimation(saveStar, "pop"); // the star pops
  showToast("Saved " + place.name + ". It will wait for you here.");
});

// ---------- Memory: last city, unit, theme ----------
function rememberLastCity(place) {
  if (validPlace(place)) {
    storageSet(KEYS.lastCity, JSON.stringify(cleanPlace(place)));
  }
}

// Save the weather itself, so offline visits can show it
// with a clear "Offline, last updated at ..." label.
function cacheLastWeather() {
  if (!currentData || !currentPlace) return;
  storageSet(KEYS.lastWeather, JSON.stringify({
    place: cleanPlace(currentPlace),
    data: currentData,
    savedAt: Date.now()
  }));
}

function showCachedWeather() {
  const cached = storageGetJson(KEYS.lastWeather);
  if (!cached || !validPlace(cached.place) ||
      !cached.data || !cached.data.current ||
      !Array.isArray(cached.data.hourly) ||
      !Array.isArray(cached.data.daily)) {
    return false;
  }

  currentData = cached.data;
  currentPlace = cleanPlace(cached.place);
  renderAll(false);

  const updated = currentData.current.updatedAt || "";
  offlineLabel.textContent = "Offline, last updated at " +
    updated.replace(/^Updated at /, "");
  offlineLabel.hidden = false;
  return true;
}

// ---------- One-line daily summary from real data ----------
function buildDailySummary(data) {
  const now = data.current;
  const today = data.daily[0] || {};
  const chance = now.precipChance;
  // Night in the city's timezone: never mention sunshine
  // after sunset. isDay comes from the API (1 day, 0 night);
  // older cached data falls back to sunrise/sunset times.
  const isNight = now.isDay === 0 ||
    (now.isDay == null && now.nowTime && now.sunsetTime &&
     now.sunriseTime &&
     (now.nowTime >= now.sunsetTime || now.nowTime < now.sunriseTime));
  const when = isNight ? "tonight" : "today";
  let line;

  if (now.condition === "thunderstorm") {
    line = "Thunderstorms " + when + " — stay indoors when it rumbles.";
  } else if (now.condition === "snow") {
    line = "Snow " + when + " — dress warm and take care on the roads.";
  } else if (now.condition === "rain" ||
             (typeof chance === "number" && chance >= 60)) {
    line = "Rain likely " + when + ", carry an umbrella.";
  } else if (typeof chance === "number" && chance >= 30) {
    line = "Some rain is possible " + when + " — keep an umbrella handy.";
  } else if (now.condition === "fog") {
    line = "Foggy " + when + " — take it slow on the road.";
  } else if (now.condition === "sunny" || now.condition === "clear-night") {
    line = isNight
      ? "A clear, dry night ahead — enjoy the calm."
      : "A clear, dry day ahead — enjoy the sunshine.";
  } else {
    line = isNight
      ? "A calm night ahead, mostly dry."
      : "A calm day ahead, mostly dry.";
  }

  if (typeof today.max === "number" && today.max >= 35) {
    line += " Very hot, up to " + formatTemp(today.max) + ".";
  } else if (typeof today.min === "number" && today.min <= 0) {
    line += " Freezing tonight, down to " + formatTemp(today.min) + ".";
  }
  return line;
}

// ---------- Today chart: 24 CSS bars ----------
function renderTodayChart(data) {
  const hours = data.today || [];
  todayChart.innerHTML = "";
  todayLabels.innerHTML = "";
  if (hours.length === 0) return;

  const temps = hours.map(function (hour) { return hour.temp; });
  const minTemp = Math.min.apply(null, temps.concat([0]));
  const maxTemp = Math.max.apply(null, temps.concat([0]));
  const span = maxTemp - minTemp || 1;
  const currentHour = Number((data.current.nowTime || "").slice(11, 13));
  const warmest = Math.max.apply(null, temps);
  const coldest = Math.min.apply(null, temps);

  // Where 0°C sits in the plot, as a percentage from the top.
  const zeroFromTop = (maxTemp / span) * 100;
  const zeroLine = document.createElement("div");
  zeroLine.className = "today-zero-line";
  zeroLine.style.top = zeroFromTop + "%";
  todayChart.appendChild(zeroLine);

  hours.forEach(function (hour, index) {
    const bar = document.createElement("button");
    bar.type = "button";
    bar.className = "today-bar";
    if (hour.temp < 0) bar.classList.add("is-cold");
    if (hour.hour === currentHour) bar.classList.add("is-current");
    if (hour.temp === warmest) bar.classList.add("is-warmest");
    if (hour.temp === coldest) bar.classList.add("is-coldest");

    // All 24 bars fit the card: each gets an equal slice.
    bar.style.left = (index * 100 / hours.length) + "%";
    bar.style.width = (100 / hours.length) + "%";

    const fill = document.createElement("span");
    fill.className = "today-bar-fill";
    const heightPercent = Math.max(Math.abs(hour.temp) / span * 100, 2);
    if (hour.temp >= 0) {
      fill.style.top = (zeroFromTop - heightPercent) + "%";
    } else {
      fill.style.top = zeroFromTop + "%"; // hangs below zero
    }
    fill.style.height = heightPercent + "%";
    bar.appendChild(fill);

    const reading = hour.time + " · " + formatTemp(hour.temp);
    bar.setAttribute("aria-label", reading);
    function showReading() { todayReadout.textContent = reading; }
    bar.addEventListener("click", showReading);
    bar.addEventListener("focus", showReading);
    bar.addEventListener("mouseenter", showReading);
    todayChart.appendChild(bar);
  });

  // Time labels: every 3 hours, every 6 on phones.
  const step = window.innerWidth < 600 ? 6 : 3;
  hours.forEach(function (hour, index) {
    if (index % step !== 0) return;
    const label = document.createElement("span");
    label.textContent = hour.time.replace(":00 ", " ");
    label.style.left = ((index + 0.5) * 100 / hours.length) + "%";
    todayLabels.appendChild(label);
  });

  // Bars grow from the baseline only the first time.
  if (!chartHasGrown && !reducedMotion.matches) {
    chartHasGrown = true;
    todayChart.classList.add("chart-grow");
    setTimeout(function () {
      todayChart.classList.remove("chart-grow");
    }, 900);
  }
}

// ---------- Share link ----------
shareButton.addEventListener("click", function () {
  if (!currentPlace) return;

  const params = new URLSearchParams({
    city: currentPlace.name,
    country: currentPlace.country || "",
    lat: currentPlace.latitude.toFixed(5),
    lon: currentPlace.longitude.toFixed(5)
  });
  const link = window.location.origin + window.location.pathname +
    "?" + params.toString();

  function copied() {
    showToast("Link copied — share " + currentPlace.name + " with anyone.");
  }
  function copyFailed() {
    showToast("Copy failed. The link is in the address bar after you open it.");
    window.history.replaceState(null, "", link);
  }

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(link).then(copied, copyFailed);
  } else {
    // Older browsers: temporary text box + copy command.
    const box = document.createElement("textarea");
    box.value = link;
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (error) { ok = false; }
    box.remove();
    if (ok) copied(); else copyFailed();
  }
});

// Read a shared ?city=&lat=&lon= link. Values are validated;
// anything broken is ignored and the normal start happens.
function placeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get("city");
  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  const place = {
    name: name || "",
    country: params.get("country") || "",
    latitude: lat,
    longitude: lon
  };
  return validPlace(place) ? cleanPlace(place) : null;
}

// ---------- Reveal sections once on scroll ----------
function setupReveal() {
  const sections = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window) || reducedMotion.matches) {
    return; // sections simply stay visible
  }
  const observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.remove("reveal-hidden");
        observer.unobserve(entry.target); // fade in once only
      }
    });
  }, { threshold: 0.08 });
  sections.forEach(function (section) {
    section.classList.add("reveal-hidden");
    observer.observe(section);
  });
}

// ---------- Online / offline ----------
window.addEventListener("offline", function () {
  if (currentData) {
    const updated = currentData.current.updatedAt || "";
    offlineLabel.textContent = "Offline, last updated at " +
      updated.replace(/^Updated at /, "");
    offlineLabel.hidden = false;
  }
});

window.addEventListener("online", function () {
  offlineLabel.hidden = true;
  showToast("Back online.");
});

// Redraw the curve and chart labels if the window resizes.
let resizeTimer = null;
window.addEventListener("resize", function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function () {
    if (currentData) {
      drawHourlyCurve(currentData.hourly);
      renderTodayChart(currentData);
    }
  }, 200);
});

// ---------- Installable PWA ----------
// Relative path, so it works from a subfolder too.
if ("serviceWorker" in navigator &&
    (window.location.protocol === "https:" ||
     window.location.hostname === "localhost" ||
     window.location.hostname === "127.0.0.1")) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("sw.js").catch(function () {
      // No service worker: the app still works online.
    });
  });
}

// ---------- First visit ----------
// Restore unit and theme, draw saved chips, then load:
// shared link first, then the last city, else Lahore.
(function init() {
  const savedUnit = storageGet(KEYS.unit);
  if (savedUnit === "F" || savedUnit === "C") applyUnit(savedUnit, false);
  applyTheme(storageGet(KEYS.theme) === "night", false);

  savedCities = loadSavedCities();
  renderSavedChips();
  updateSaveButton();
  setupReveal();

  const shared = placeFromUrl();
  if (shared) {
    loadWeather({
      type: "coords",
      name: shared.name,
      country: shared.country,
      latitude: shared.latitude,
      longitude: shared.longitude
    });
    return;
  }

  const lastCity = storageGetJson(KEYS.lastCity);
  if (validPlace(lastCity)) {
    const place = cleanPlace(lastCity);
    loadWeather({
      type: "coords",
      name: place.name,
      country: place.country,
      latitude: place.latitude,
      longitude: place.longitude
    });
    return;
  }

  loadWeather({ type: "city", city: "Lahore" });
})();
