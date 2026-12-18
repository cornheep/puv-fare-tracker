import os
import sqlite3
import tempfile
import unittest

from app import database
from reset_santa_maria_data import (
    MINIMAL_ROUTE_IDS,
    REAL_STOPS,
    coordinates_from_description,
    estimated_connection_rows,
    reset_database,
)


class SantaMariaBulacanResetTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_database_path = database.DATABASE_PATH
        self.database_path = os.path.join(self.temp_dir.name, "reset-test.db")

    def tearDown(self):
        database.DATABASE_PATH = self.original_database_path
        self.temp_dir.cleanup()

    def test_real_reset_inserts_mapped_bulacan_stops_without_inferred_rows(self):
        reset_database(self.database_path, "real")
        conn = database.get_connection()
        try:
            stops = conn.execute("SELECT id, name FROM stops ORDER BY id").fetchall()
            connection_count = conn.execute("SELECT COUNT(*) FROM connections").fetchone()[0]
            route_count = conn.execute("SELECT COUNT(*) FROM routes").fetchone()[0]
        finally:
            conn.close()

        self.assertEqual(len(stops), len(REAL_STOPS))
        self.assertEqual(stops[23]["name"], "Tumana")
        self.assertEqual(stops[24]["name"], "Santa Maria Public Transport Terminal")
        self.assertEqual(stops[50]["name"], "Norzagaray Town Hall")
        self.assertEqual(stops[-1]["name"], "San Jose del Monte City Hall")
        self.assertEqual(connection_count, 0)
        self.assertEqual(route_count, 0)

    def test_estimate_reset_adds_bulacan_connections_and_routes(self):
        reset_database(self.database_path, "estimate")
        conn = database.get_connection()
        try:
            stop_count = conn.execute("SELECT COUNT(*) FROM stops").fetchone()[0]
            connection_count = conn.execute("SELECT COUNT(*) FROM connections").fetchone()[0]
            estimated_count = conn.execute(
                "SELECT COUNT(*) FROM connections WHERE distance_source = 'estimated'"
            ).fetchone()[0]
            route_count = conn.execute("SELECT COUNT(*) FROM routes").fetchone()[0]
        finally:
            conn.close()

        self.assertEqual(stop_count, len(REAL_STOPS))
        self.assertGreater(connection_count, 0)
        self.assertEqual(estimated_count, connection_count)
        self.assertEqual(route_count, 8)

    def test_minimal_reset_seeds_only_coordinate_based_local_routes(self):
        reset_database(self.database_path, "minimal")
        conn = database.get_connection()
        try:
            stop_count = conn.execute("SELECT COUNT(*) FROM stops").fetchone()[0]
            connection_rows = conn.execute(
                "SELECT stop_a_id, stop_b_id, distance_km, distance_source "
                "FROM connections ORDER BY stop_a_id, stop_b_id"
            ).fetchall()
            route_ids = tuple(
                row[0] for row in conn.execute("SELECT id FROM routes ORDER BY id")
            )
            route_stop_count = conn.execute(
                "SELECT COUNT(*) FROM route_stops"
            ).fetchone()[0]
        finally:
            conn.close()

        self.assertEqual(stop_count, len(REAL_STOPS))
        self.assertEqual(route_ids, MINIMAL_ROUTE_IDS)
        self.assertEqual(len(connection_rows), len(estimated_connection_rows(MINIMAL_ROUTE_IDS)))
        self.assertGreater(route_stop_count, 0)
        self.assertTrue(all(row[3] == "estimated" and row[2] > 0 for row in connection_rows))

    def test_estimated_connections_are_normalized_and_positive(self):
        for stop_a_id, stop_b_id, distance_km in estimated_connection_rows():
            self.assertLess(stop_a_id, stop_b_id)
            self.assertGreater(distance_km, 0)
        self.assertEqual(
            coordinates_from_description("Mapped; coordinates -14.5, -120.25."),
            (-14.5, -120.25),
        )

    def test_existing_connections_table_migrates_with_manual_source(self):
        legacy_path = os.path.join(self.temp_dir.name, "legacy.db")
        with sqlite3.connect(legacy_path) as conn:
            conn.execute(
                "CREATE TABLE connections (id INTEGER PRIMARY KEY, stop_a_id INTEGER, "
                "stop_b_id INTEGER, distance_km REAL)"
            )
            conn.execute(
                "INSERT INTO connections VALUES (1, 1, 2, 2.5)"
            )

        database.DATABASE_PATH = legacy_path
        conn = database.get_connection()
        try:
            row = conn.execute(
                "SELECT distance_source FROM connections WHERE id = 1"
            ).fetchone()
        finally:
            conn.close()
        self.assertEqual(row["distance_source"], "manual")


if __name__ == "__main__":
    unittest.main()
