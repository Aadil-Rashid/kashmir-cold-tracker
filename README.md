# Kashmir Cold Tracker

A phone-first website that shows how cold it gets at night in each area of Kashmir, and what to do to stay safe.
Plain HTML, CSS and JavaScript on GitHub Pages. No server, no database, no build step, no API key.

## Run it on your computer

You need Python 3.9 or newer. Nothing to install.

```
python3 -m http.server 8000
```

Open <http://localhost:8000>. Offline mode is switched off on `localhost` so your edits always show. To test it, open <http://127.0.0.1:8000> instead.

Run the tests (the second line needs Node 20 or newer):

```
python3 -m unittest discover -s tests
node --test tests/
```

## Add an area

1. Find the place on Google Maps, right-click it and copy the two numbers.
2. Add one line to `data/areas.json`:
   `{"id": "new-place", "name": "New Place", "district": "Ganderbal", "latitude": 34.2, "longitude": 74.8, "elevation": 1600},`
   - `id`: small letters and dashes only, and different from every other id.
   - `district`: spelled exactly like the others. The first area listed for a district is its main town, used for air quality.
   - `elevation`: metres, for information only. The weather service works out its own height.
3. Run the tests, then the data job. The new area's season so far and last winter are filled in by themselves.

## Start the data job by hand

On GitHub: **Actions** > **Update and publish** > **Run workflow**.

On your computer: `python3 scripts/update_data.py` (one to three minutes).

It runs by itself every day at 9:17 AM in Kashmir. GitHub sometimes starts scheduled jobs late. If the weather service fails, the job retries, then stops with a red cross in the Actions tab and keeps the old data.

## Change a limit or a warning text

Everything is in `js/config.js`.

## How it fits together

| File | What it does |
|---|---|
| `scripts/update_data.py` | Fetches the weather and writes everything in `data/` except `areas.json` |
| `data/latest.json` | Every area, as of the last run |
| `data/areas/<id>.json`, `data/summary.json` | The same data in small files, so a phone downloads about 3 KB instead of 280 KB |
| `data/seasons/` | One record per area per night, 1 November to 31 March |
| `js/logic.js` | All the rules: nights, snow, best time, air, day count, records |
| `js/app.js`, `js/district.js` | The two main pages |
| `js/live.js` | Weather for the user's own location, asked directly from Open-Meteo |
| `js/card.js`, `js/charts.js` | The WhatsApp picture and the charts |
| `sw.js` | The offline copy |
| `.github/workflows/publish.yml` | Daily update, tests and publishing |

A night belongs to the date it ends on: 6 PM the day before to 9 AM.

`js/vendor/echarts.min.js` holds only the ECharts parts used here. To rebuild it, bundle `init` from `echarts/core` with `LineChart`, `BarChart`, `GridComponent`, `TooltipComponent`, `MarkLineComponent`, `AriaComponent` and `SVGRenderer`, for example with esbuild (`--bundle --minify --format=esm`).

## Credits

[Weather data by Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Air quality from [CAMS](https://atmosphere.copernicus.eu/) through Open-Meteo. Some locations © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Charts by [Apache ECharts](https://echarts.apache.org/) (Apache License 2.0).
