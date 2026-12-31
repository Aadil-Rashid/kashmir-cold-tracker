"""Tests for the daily data job. No network: a fake fetch() stands in for the weather service."""
import json
import sys
import tempfile
import unittest
from datetime import date, datetime, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import update_data as job  # noqa: E402

AREAS = [
    {"id": "town", "name": "Town", "district": "Ganderbal", "latitude": 34.2, "longitude": 74.7, "elevation": 1600},
    {"id": "high", "name": "High", "district": "Ganderbal", "latitude": 34.3, "longitude": 75.2, "elevation": 2700},
]


def at(text):
    return datetime.fromisoformat(text).replace(tzinfo=job.IST)


def fake_service(now, shift=0.0, hole=None):
    """Answers like Open-Meteo. Every night is coldest at 06:00: -(day of month) + shift."""
    def fetch(url, params):
        if "start_date" in params:
            first, last = params["start_date"], params["end_date"]
        else:
            first = now.date() - timedelta(days=params.get("past_days", 0))
            last = now.date() + timedelta(days=params["forecast_days"] - 1)
        days = job.days_between(first, last)
        hours = [f"{d}T{h:02d}:00" for d in days for h in range(24)]
        temps = [-float(d.day) + shift if h == 6 else 5.0 for d in days for h in range(24)]
        if hole in hours:
            temps[hours.index(hole)] = None
        n = len(hours)
        answer = {
            "hourly": {"time": hours, "temperature_2m": temps, "snowfall": [0.0] * n, "weather_code": [0] * n,
                       "precipitation_probability": [10] * n, "us_aqi": [80] * n},
            "daily": {"time": [str(d) for d in days], "temperature_2m_max": [8.0] * len(days),
                      "temperature_2m_min": [0.0] * len(days), "snowfall_sum": [0.0] * len(days),
                      "precipitation_sum": [0.0] * len(days), "weather_code": [0] * len(days),
                      "sunrise": [f"{d}T07:35" for d in days], "sunset": [f"{d}T17:30" for d in days]},
        }
        return [answer] * len(params["latitude"].split(","))
    return fetch


class NightDefinition(unittest.TestCase):
    def test_runs_from_six_in_the_evening_to_nine_in_the_morning(self):
        hours = job.night_hours(date(2027, 1, 1))
        self.assertEqual((hours[0], hours[-1], len(hours)), ("2026-12-31T18:00", "2027-01-01T09:00", 16))

    def test_low_ignores_hours_outside_the_window(self):
        temps = dict.fromkeys(job.night_hours(date(2026, 12, 30)), -2.0)
        temps.update({"2026-12-29T17:00": -9.0, "2026-12-30T10:00": -9.0, "2026-12-30T09:00": -3.0})
        self.assertEqual(job.night_low(temps, date(2026, 12, 30)), -3.0)

    def test_a_missing_hour_gives_no_value_instead_of_a_guess(self):
        temps = dict.fromkeys(job.night_hours(date(2026, 12, 30)), -2.0)
        temps["2026-12-30T03:00"] = None
        self.assertIsNone(job.night_low(temps, date(2026, 12, 30)))

    def test_last_night_is_only_a_finished_night(self):
        self.assertEqual(job.last_finished_night(at("2026-12-30T08:59")), date(2026, 12, 29))
        self.assertEqual(job.last_finished_night(at("2026-12-30T09:00")), date(2026, 12, 30))
        self.assertEqual(job.last_finished_night(at("2026-12-30T23:00")), date(2026, 12, 30))


class Seasons(unittest.TestCase):
    def test_edges_of_winter(self):
        self.assertIsNone(job.season_of(date(2026, 10, 31)))
        self.assertEqual(job.season_of(date(2026, 11, 1))[2], "2026-27")
        self.assertEqual(job.season_of(date(2027, 3, 31))[2], "2026-27")
        self.assertIsNone(job.season_of(date(2027, 4, 1)))

    def test_a_known_value_is_never_replaced_by_nothing(self):
        season = {"areas": {"a": {"2026-12-01": {"low": -1.0, "high": 5.0, "snow": 0.0}}}}
        job.merge_season(season, "a", {"2026-12-01": {"low": -2.0, "high": None, "snow": None}})
        self.assertEqual(season["areas"]["a"], {"2026-12-01": {"low": -2.0, "high": 5.0, "snow": 0.0}})


class WholeJob(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.data = Path(folder.name)
        (self.data / "areas.json").write_text(json.dumps(AREAS))
        for patch in (mock.patch.object(job, "DATA", self.data), mock.patch("builtins.print")):
            patch.start()
            self.addCleanup(patch.stop)

    def run_job(self, when, **kwargs):
        with mock.patch.object(job, "fetch", side_effect=fake_service(at(when), **kwargs)) as fetch:
            job.main(at(when))
        return fetch

    def load(self, name):
        return json.loads((self.data / name).read_text())

    def test_first_run_fills_the_season_from_the_first_of_november(self):
        self.run_job("2026-12-30T09:17")
        nights = self.load("seasons/2026-27.json")["areas"]["town"]
        self.assertEqual((min(nights), max(nights), len(nights)), ("2026-11-01", "2026-12-30", 60))
        self.assertTrue(all(n["low"] is not None for n in nights.values()))
        self.assertEqual(len(self.load("seasons/2025-26.json")["areas"]["town"]), 151)

    def test_forecasts_are_not_saved_as_records(self):
        self.run_job("2026-12-30T09:17")
        today = self.load("seasons/2026-27.json")["areas"]["town"]["2026-12-30"]
        self.assertEqual(today, {"low": -30.0, "high": None, "snow": None})
        self.assertIsNone(self.load("areas/town.json")["history"]["high"][-1])

    def test_running_twice_updates_the_night_without_a_duplicate(self):
        self.run_job("2026-12-30T09:17")
        self.run_job("2026-12-30T15:00", shift=-1.0)
        nights = self.load("seasons/2026-27.json")["areas"]["town"]
        self.assertEqual(len(nights), 60)
        self.assertEqual(nights["2026-12-30"]["low"], -31.0)

    def test_next_day_adds_one_night_and_completes_the_day_before(self):
        self.run_job("2026-12-30T09:17")
        self.run_job("2026-12-31T09:17")
        nights = self.load("seasons/2026-27.json")["areas"]["town"]
        self.assertEqual(len(nights), 61)
        self.assertEqual(nights["2026-12-30"]["high"], 8.0)

    def test_last_winter_is_fetched_only_once(self):
        def archive_calls(fetch):
            return sum(c.args[0] == job.PAST_URL for c in fetch.call_args_list)
        self.assertEqual(archive_calls(self.run_job("2026-12-30T09:17")), 1)
        self.assertEqual(archive_calls(self.run_job("2026-12-31T09:17")), 0)

    def test_a_new_weather_source_replaces_both_winters(self):
        with mock.patch.object(job, "MODEL", "old_source"):
            self.run_job("2026-12-30T09:17", shift=-9.0)
        fetch = self.run_job("2026-12-30T15:00")
        for url, params in (c.args for c in fetch.call_args_list):
            if "temperature_2m" in params["hourly"]:
                self.assertEqual(params["models"], job.MODEL, url)
            else:
                self.assertNotIn("models", params)
        for name, nights in (("2026-27", 60), ("2025-26", 151)):
            season = self.load(f"seasons/{name}.json")
            self.assertEqual((season["source"], len(season["areas"]["town"])), (job.MODEL, nights))
        self.assertEqual(self.load("seasons/2026-27.json")["areas"]["town"]["2026-11-05"]["low"], -5.0)

    def test_failures_leave_the_old_files_untouched(self):
        self.run_job("2026-12-30T09:17")
        before = {p: p.read_bytes() for p in self.data.rglob("*.json")}
        with self.assertRaises(job.DataError):  # one missing hour in tonight's forecast
            self.run_job("2026-12-31T09:17", hole="2027-01-01T03:00")
        with mock.patch.object(job, "fetch", side_effect=job.DataError("down")), self.assertRaises(job.DataError):
            job.main(at("2026-12-31T09:17"))
        self.assertEqual({p: p.read_bytes() for p in self.data.rglob("*.json")}, before)

    def test_outside_winter_the_job_still_works(self):
        self.run_job("2026-07-10T09:17")
        self.assertFalse((self.data / "seasons").exists())
        self.assertNotIn("season", self.load("areas/town.json"))


class Retries(unittest.TestCase):
    def test_gives_up_after_the_last_retry(self):
        with mock.patch("urllib.request.urlopen", side_effect=TimeoutError("slow")) as call, \
                mock.patch("time.sleep"), mock.patch("builtins.print"), self.assertRaises(job.DataError):
            job.fetch(job.FORECAST_URL, {"latitude": "34"})
        self.assertEqual(call.call_count, len(job.RETRY_WAITS) + 1)


if __name__ == "__main__":
    unittest.main()
