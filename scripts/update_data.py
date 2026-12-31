#!/usr/bin/env python3
"""Fetches the weather for every area and writes the JSON files the site reads.

Run it from anywhere:  python3 scripts/update_data.py

Files written, all under data/:
  latest.json          everything about every area, as of this run
  seasons/YYYY-YY.json one record per area per night, 1 November to 31 March
  areas/<id>.json      one small file per area, so a phone only downloads its own
  summary.json         last night and tonight for every area (district pages)

Nothing is written until every request has succeeded and every area has passed
validate(), so a failed run leaves the old files exactly as they were.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

IST = timezone(timedelta(hours=5, minutes=30))
DATA = Path(__file__).resolve().parent.parent / "data"

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
PAST_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"  # the same source, for past winters
AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"

# The source of every temperature. GEM was the closest of nine sources to the readings at Srinagar
# airport in November and December 2026, but it missed most snow days there. So snow, rain and sky
# come from Open-Meteo's default choice. js/live.js does the same. After a change here, the next
# run fetches both winters again, because nights from two sources cannot be compared.
MODEL = "gem_seamless"

SKY_HOURLY = "snowfall,precipitation_probability,weather_code"
SKY_DAILY = "snowfall_sum,weather_code,sunrise,sunset"

BATCH = 20            # places per request
HISTORY_DAYS = 30     # nights kept in latest.json
MAX_PAST_DAYS = 92    # the most the forecast service offers
FORECAST_DAYS = 8     # today and the next 7 days
RETRY_WAITS = (5, 20, 65, 65)  # seconds; 65 is long enough for the per-minute limit to reset

NIGHT_START = 18      # the night of date D runs from 18:00 on D-1 ...
NIGHT_END = 9         # ... to 09:00 on D


class DataError(Exception):
    """The weather service failed, or its answer cannot be trusted."""


# ---------- Nights and seasons (no network, covered by tests) ----------

def night_hours(night):
    """The 16 hour labels, 18:00 to 09:00 inclusive, that make up the night of a date."""
    start = datetime(night.year, night.month, night.day) - timedelta(hours=24 - NIGHT_START)
    return [(start + timedelta(hours=i)).strftime("%Y-%m-%dT%H:00")
            for i in range(24 - NIGHT_START + NIGHT_END + 1)]


def night_low(temps, night):
    """Lowest hourly temperature of a night, or None if any hour is missing."""
    values = [temps.get(hour) for hour in night_hours(night)]
    return None if any(v is None for v in values) else tidy(min(values))


def last_finished_night(now):
    """The date of the most recent night that is over."""
    return now.date() if now.hour >= NIGHT_END else now.date() - timedelta(days=1)


def season_of(day):
    """(first night, last night, name) of the winter a date is in, or None outside winter."""
    if day.month >= 11:
        year = day.year
    elif day.month <= 3:
        year = day.year - 1
    else:
        return None
    return date(year, 11, 1), date(year + 1, 3, 31), season_name(year)


def season_name(year):
    return f"{year}-{(year + 1) % 100:02d}"


def days_between(first, last):
    return [first + timedelta(days=i) for i in range((last - first).days + 1)]


def tidy(value, digits=1):
    """Rounds, and turns -0.0 into 0.0."""
    return None if value is None else round(value, digits) + 0.0


def merge_season(season, area_id, records):
    """Adds or updates nights. One record per night; a known value is never replaced by None."""
    nights = season["areas"].setdefault(area_id, {})
    for night, record in records.items():
        old = nights.get(night, {})
        nights[night] = {k: v if v is not None else old.get(k) for k, v in record.items()}
    season["areas"][area_id] = dict(sorted(nights.items()))


# ---------- Turning one answer into one area ----------

def build_area(raw, now):
    """Reads one location's forecast answer. Returns (area record, season records)."""
    hourly, daily = raw["hourly"], raw["daily"]
    temps = dict(zip(hourly["time"], hourly["temperature_2m"]))
    days = {d: {k: daily[k][i] for k in daily if k != "time"} for i, d in enumerate(daily["time"])}
    today, last = now.date(), last_finished_night(now)
    tonight = last + timedelta(days=1)

    def past_high(day):  # today's high is still a forecast, so it is not recorded yet
        return tidy(days[str(day)]["temperature_2m_max"]) if day < today and str(day) in days else None

    history = days_between(last - timedelta(days=HISTORY_DAYS - 1), last)
    first_hour = hourly["time"].index(f"{today}T00:00")
    two_days = slice(first_hour, first_hour + 48)

    area = {
        "lastNight": {"date": str(last), "low": night_low(temps, last)},
        "tonight": {"date": str(tonight), "low": night_low(temps, tonight)},
        "hourly": {
            "start": f"{today}T00:00",
            "temp": [tidy(v) for v in hourly["temperature_2m"][two_days]],
            "snow": [tidy(v, 2) for v in hourly["snowfall"][two_days]],
            "chance": hourly["precipitation_probability"][two_days],
            "code": hourly["weather_code"][two_days],
        },
        "sun": [{"date": str(d), "up": days[str(d)]["sunrise"][11:16], "down": days[str(d)]["sunset"][11:16]}
                for d in (today, today + timedelta(days=1))],
        "week": [{"date": str(d), "low": night_low(temps, d), "high": tidy(days[str(d)]["temperature_2m_max"]),
                  "code": days[str(d)]["weather_code"], "snow": tidy(days[str(d)]["snowfall_sum"], 2)}
                 for d in days_between(today, today + timedelta(days=FORECAST_DAYS - 1))],
        "history": {
            "start": str(history[0]),
            "low": [night_low(temps, d) for d in history],
            "high": [past_high(d) for d in history],
        },
    }

    records = {}
    season = season_of(last)
    if season:
        for text in days:
            d = date.fromisoformat(text)
            if season[0] <= d <= last and night_hours(d)[0] in temps:
                records[text] = {"low": night_low(temps, d), "high": past_high(d),
                                 "snow": tidy(days[text]["snowfall_sum"], 2) if d < today else None}
    return area, records


def validate(area_id, area):
    """Stops the run rather than saving an area with holes in it."""
    problems = []
    for key in ("lastNight", "tonight"):
        if area[key]["low"] is None:
            problems.append(f"{key} has no low")
    for key in ("temp", "snow", "chance", "code"):
        values = area["hourly"][key]
        if len(values) != 48 or any(v is None for v in values):
            problems.append(f"hourly {key} is incomplete")
    if any(v is None for v in area["history"]["low"]):
        problems.append("history has gaps")
    if any(day["low"] is None or day["high"] is None for day in area["week"]):
        problems.append("the 7-day forecast is incomplete")
    if problems:
        raise DataError(f"{area_id}: {', '.join(problems)}")


# ---------- Network ----------

def fetch(url, params):
    """GET with retries. Slows down when the service says the free limit is nearly used."""
    full = f"{url}?{urllib.parse.urlencode(params, safe=',/')}"
    for wait in (*RETRY_WAITS, None):
        try:
            with urllib.request.urlopen(full, timeout=60) as response:
                answer = json.load(response)
                pace(response.headers)
                return answer if isinstance(answer, list) else [answer]
        except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError) as error:
            if isinstance(error, urllib.error.HTTPError) and error.code == 400:
                raise DataError(f"request refused: {error.read().decode()[:300]}") from error
            if wait is None:
                raise DataError(f"{url} still failing after {len(RETRY_WAITS)} retries: {error}") from error
            print(f"  {error}; trying again in {wait} s", flush=True)
            time.sleep(wait)


def pace(headers):
    try:
        left, cost = float(headers["X-RateLimit-Remaining"]), float(headers["X-RateLimit-Cost"])
        reset = float(headers["X-RateLimit-Reset"]) - time.time()
    except (KeyError, TypeError, ValueError):
        time.sleep(10)  # no limit information: go slowly
        return
    if left < cost * 1.5:
        pause = min(max(reset, 0) + 2, 65)
        print(f"  near the free limit, waiting {pause:.0f} s", flush=True)
        time.sleep(pause)
    else:
        time.sleep(1)


def fetch_places(url, places, params):
    """One answer per place, in order."""
    answers = []
    for i in range(0, len(places), BATCH):
        batch = places[i:i + BATCH]
        got = fetch(url, {"latitude": ",".join(str(p["latitude"]) for p in batch),
                          "longitude": ",".join(str(p["longitude"]) for p in batch),
                          "timezone": "Asia/Kolkata", **params})
        if len(got) != len(batch):
            raise DataError(f"asked for {len(batch)} places, got {len(got)}")
        answers += got
        print(f"  {len(answers)}/{len(places)}", flush=True)
    return answers


# ---------- Files ----------

def read_json(path, default):
    return json.loads(path.read_text("utf-8")) if path.exists() else default


def write_all(files):
    """Writes every file to a temporary name first, then swaps them all in."""
    ready = []
    for path, content in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")) + "\n", "utf-8")
        ready.append((temporary, path))
    for temporary, path in ready:
        os.replace(temporary, path)


def read_season(name):
    """The saved winter, or an empty one if there is none or it came from another weather source."""
    empty = {"season": name, "source": MODEL, "areas": {}}
    saved = read_json(DATA / "seasons" / f"{name}.json", empty)
    return saved if saved.get("source") == MODEL else empty


def past_days_needed(season_data, areas, season, last):
    """How far back to ask: 30 nights for the chart, more if the season file has gaps."""
    days = HISTORY_DAYS + 1
    if season:
        for night in days_between(season[0], last):
            if any(season_data["areas"].get(a["id"], {}).get(str(night), {}).get("low") is None for a in areas):
                days = max(days, (last - night).days + 2)
                break
    return min(days, MAX_PAST_DAYS)


def fetch_forecast(areas, past):
    """One answer per area: temperatures from MODEL, snow and sky from the default source."""
    span = {"past_days": past, "forecast_days": FORECAST_DAYS}
    temps = fetch_places(FORECAST_URL, areas, {
        "hourly": "temperature_2m", "daily": "temperature_2m_max", "models": MODEL, **span})
    skies = fetch_places(FORECAST_URL, areas, {"hourly": SKY_HOURLY, "daily": SKY_DAILY, **span})
    for area, temp, sky in zip(areas, temps, skies):
        if any(temp[part]["time"] != sky[part]["time"] for part in ("hourly", "daily")):
            raise DataError(f"{area['id']}: the two weather sources cover different times")
    return [{part: {**sky[part], **temp[part]} for part in ("hourly", "daily")} for temp, sky in zip(temps, skies)]


def fetch_last_winter(areas, first, last):
    """Lows for a whole past winter, {area id: {date: {"low": x}}}."""
    answers = fetch_places(PAST_URL, areas, {
        "hourly": "temperature_2m", "models": MODEL, "start_date": first - timedelta(days=1), "end_date": last})
    result = {}
    for area, raw in zip(areas, answers):
        temps = dict(zip(raw["hourly"]["time"], raw["hourly"]["temperature_2m"]))
        result[area["id"]] = {str(d): {"low": night_low(temps, d)} for d in days_between(first, last)}
        if all(r["low"] is None for r in result[area["id"]].values()):
            raise DataError(f"{area['id']}: no temperatures for last winter")
    return result


def season_lows(season_data, area_id, first, last):
    nights = season_data["areas"].get(area_id, {})
    return {"start": str(first), "low": [nights.get(str(d), {}).get("low") for d in days_between(first, last)]}


def main(now=None):
    now = now or datetime.now(IST)
    areas = json.loads((DATA / "areas.json").read_text("utf-8"))
    last = last_finished_night(now)
    season = season_of(last)
    files = {}

    current = previous = None
    if season:
        first, end, name = season
        current = read_season(name)
        old_name = season_name(first.year - 1)
        old_first, old_end = date(first.year - 1, 11, 1), date(first.year, 3, 31)
        previous = read_season(old_name)
        missing = [a for a in areas if a["id"] not in previous["areas"]]
        if missing:
            print(f"Last winter for {len(missing)} areas (only fetched once)", flush=True)
            previous["areas"].update(fetch_last_winter(missing, old_first, old_end))
            files[DATA / "seasons" / f"{old_name}.json"] = previous

    past = past_days_needed(current, areas, season, last)
    print(f"Weather for {len(areas)} areas, {past} days back", flush=True)
    answers = fetch_forecast(areas, past)

    towns = {}  # the first area listed for a district is its main town
    for area in areas:
        towns.setdefault(area["district"], area)
    print("Air quality for each district", flush=True)
    air = {}
    for district, raw in zip(towns, fetch_places(AIR_URL, list(towns.values()),
                                                 {"hourly": "us_aqi", "forecast_days": 2})):
        air[district] = {"start": raw["hourly"]["time"][0], "aqi": raw["hourly"]["us_aqi"][:48]}
        if all(v is None for v in air[district]["aqi"]):
            raise DataError(f"{district}: no air quality values")

    updated = now.isoformat(timespec="minutes")
    latest = {"updated": updated, "districts": air, "areas": {}}
    summary = {"updated": updated, "lastNight": str(last), "tonight": str(last + timedelta(days=1)), "areas": {}}
    for area, raw in zip(areas, answers):
        record, nights = build_area(raw, now)
        validate(area["id"], record)
        latest["areas"][area["id"]] = record
        summary["areas"][area["id"]] = [record["lastNight"]["low"], record["tonight"]["low"]]
        page = {"updated": updated, "id": area["id"], **record, "air": air[area["district"]]}
        if season:
            merge_season(current, area["id"], nights)
            page["season"] = season_lows(current, area["id"], first, last)
            page["lastWinter"] = season_lows(previous, area["id"], old_first, old_end)
        files[DATA / "areas" / f"{area['id']}.json"] = page

    files[DATA / "latest.json"] = latest
    files[DATA / "summary.json"] = summary
    if season:
        files[DATA / "seasons" / f"{season[2]}.json"] = current
    write_all(files)
    print(f"Saved {len(areas)} areas, updated {updated}")


if __name__ == "__main__":
    try:
        main()
    except DataError as error:
        print(f"FAILED, old files kept: {error}", file=sys.stderr)
        sys.exit(1)
