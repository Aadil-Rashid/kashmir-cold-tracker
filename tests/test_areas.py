"""Checks data/areas.json, so a typo in a new entry is caught before the daily job runs."""
import json
import re
import unittest
from collections import Counter
from pathlib import Path

AREAS = json.loads((Path(__file__).parent.parent / "data" / "areas.json").read_text("utf-8"))
DISTRICTS = {
    "Ganderbal", "Srinagar", "Budgam", "Baramulla", "Bandipora",
    "Kupwara", "Pulwama", "Shopian", "Kulgam", "Anantnag",
}
FIELDS = {"id", "name", "district", "latitude", "longitude", "elevation"}


class AreasFile(unittest.TestCase):
    def test_every_entry_has_exactly_the_expected_fields(self):
        for area in AREAS:
            self.assertEqual(set(area), FIELDS, area)

    def test_ids_are_unique_and_url_safe(self):
        repeated = [i for i, n in Counter(a["id"] for a in AREAS).items() if n > 1]
        self.assertEqual(repeated, [])
        for area in AREAS:
            self.assertRegex(area["id"], re.compile(r"^[a-z]+(-[a-z]+)*$"))

    def test_all_ten_districts_are_covered_and_spelled_right(self):
        self.assertEqual({a["district"] for a in AREAS}, DISTRICTS)

    def test_coordinates_are_inside_kashmir(self):
        for area in AREAS:
            self.assertTrue(33.4 <= area["latitude"] <= 34.8, area)
            self.assertTrue(73.7 <= area["longitude"] <= 75.6, area)
            self.assertTrue(1000 <= area["elevation"] <= 4000, area)

    def test_no_two_areas_share_a_point(self):
        points = Counter((a["latitude"], a["longitude"]) for a in AREAS)
        self.assertEqual([p for p, n in points.items() if n > 1], [])


if __name__ == "__main__":
    unittest.main()
