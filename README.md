# WeatherNow 🌤️

A live weather dashboard built with HTML, CSS and vanilla JavaScript — no frameworks, no libraries and no API key.
SkillMe Full Stack Engineer internship project, built over four weeks.

**Live link:** https://weathernow7-4.pages.dev/ *(placeholder — replace with the final deployed link)*

**Screenshot:** *(placeholder — add a screenshot of the dashboard here, for example `![WeatherNow screenshot](screenshot.png)`)*

## Week 4 — Saved Cities, Responsive Polish & Deploy (Final Release)

### Saved cities
- A **Save city** button beside the city name; the star fills (★) and the label changes to **Saved**.
- Saved cities are stored in `localStorage` (name, country, latitude, longitude), written on every change and loaded on page open.
- Chips are real buttons; one click loads weather from the stored coordinates with no geocoding.
- Each chip has its own separate remove button (never a button inside a button) with a 5-second **Undo** toast.
- No duplicates: coordinates are compared rounded to 2 decimals. The chip of the city on screen is highlighted.
- Friendly empty state: “Save a city and it will wait for you here.”

### Memory
- The last successfully loaded city, the °C/°F unit and the day/night choice are remembered. First visit loads Lahore.
- Every `localStorage` read/write is wrapped in `try/catch`, and stored data is validated — broken entries are ignored and can never break the page.

### Smart extras
- **One-line daily summary** built from real data (condition, rain chance, temperature range), e.g. “Rain likely today, carry an umbrella.”
- **Share button** copies a link with the city's name and coordinates; opening it loads that city. URL values are validated before use.
- **Today chart:** 24 CSS bars for today's hours, all fitting the card without scrolling. Current, warmest and coldest hours are highlighted; tap or focus a bar to read its value. Negative temperatures hang below the zero line correctly.

### Installable PWA + offline
- `manifest.webmanifest`, icons and a service worker (`sw.js`), all with relative paths so it works from a subfolder on GitHub Pages, Netlify or Cloudflare Pages.
- The service worker is network-first, so updates are never stuck in cache.
- Offline, the app opens with the last saved weather and a clear “Offline, last updated at …” label. Old data is never presented as live.

### Motion and design
- Gentle page-load stagger (under 1 second), city-change fade, 4px card hover lift, button hover/press/spinner, star pop, chip slide-in/shrink-away, and sections that fade in once on scroll.
- Only `transform` and `opacity` animate, with `cubic-bezier(0.22, 1, 0.36, 1)` easing. Hover movement is disabled on touch screens and `prefers-reduced-motion` is respected. No custom cursor.
- One 8px spacing scale, consistent radius/shadows, large current temperature, favicon, meta description and theme-color.

### Mobile and accessibility
- Tested at 320, 375, 768, 1024 and 1440px with no horizontal page scrolling.
- Below 600px the 7-day forecast becomes a vertical list; saved chips wrap; the hourly strip scrolls only inside its own box.
- Touch targets at least 44px, long city names wrap, semantic landmarks, one `h1`, skip link, logical Tab order, visible focus rings, `aria-label` on icon buttons, `aria-pressed` on toggles, `aria-live` status messages, sensible focus after removing a chip, and readable contrast in every weather mood, day and night.

### From earlier weeks (still included)
Live Open-Meteo weather for any city, geolocation, hourly strip with temperature curve, conditions grid, sunrise–sunset arc, 7-day range bars, city mood colours, rain/snow/fog/thunderstorm effects, skeleton loading, friendly errors with Retry, 10-second timeout, request cancellation, °C/°F and day/night toggles.

## How to run

Open `index.html` in any browser, or serve the folder with any static host (GitHub Pages, Netlify, Cloudflare Pages) — including from a subfolder. No build step and no API key are needed. An internet connection is required for live weather; after the first visit the app shell and last weather work offline.

## What I learned

- Rendering real API data with plain JavaScript: fetch, async/await, mapping JSON into a shape the UI understands, and handling loading, error and empty states honestly.
- Weather codes, timezones (showing the city's local time, not mine), and why `AbortController` matters when searches race each other.
- `localStorage` done safely: validate everything you read back, wrap it in `try/catch`, and never trust stored or URL text — `textContent` everywhere.
- Accessibility is design: focus order, `aria-pressed`, live regions, 44px touch targets and reduced-motion support.
- Turning a page into an installable PWA with a network-first service worker, and labelling offline data honestly instead of pretending it is live.
- Small details carry the polish: range bars, a sun arc, a temperature curve, and calm motion with one easing curve.

## Credit

Weather data by [Open-Meteo.com](https://open-meteo.com/).
