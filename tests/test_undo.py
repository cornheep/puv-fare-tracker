import os
import tempfile
import unittest

from app import create_app
from app import database
from app import routes


class UndoApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_database_path = database.DATABASE_PATH
        database.DATABASE_PATH = os.path.join(self.temp_dir.name, "test.db")
        self.app = create_app()
        self.app.config.update(TESTING=True)
        self.client = self.app.test_client()

    def tearDown(self):
        database.DATABASE_PATH = self.original_database_path
        self.temp_dir.cleanup()

    def request_json(self, method, path, body=None):
        response = self.client.open(path, method=method, json=body)
        return response.status_code, response.get_json()

    def history_size(self):
        return self.client.get("/api/status").get_json()["data"]["undo_history"]

    def redo_size(self):
        return self.client.get("/api/status").get_json()["data"]["redo_history"]

    def test_history_controls_are_rendered_only_on_data_pages(self):
        pages = ["/", "/stops", "/connections", "/routes", "/fare", "/about"]
        history_pages = {"/stops", "/connections", "/routes"}
        for path in pages:
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(b'id="undo-button"' in response.data, path in history_pages)
                self.assertEqual(b'id="redo-button"' in response.data, path in history_pages)

    def test_search_controls_are_rendered_on_directory_pages(self):
        expected = {
            "/stops": b'id="stops-search"',
            "/routes": b'id="routes-search"',
            "/connections": b'id="connections-search"',
        }
        for path, control in expected.items():
            with self.subTest(path=path):
                self.assertIn(control, self.client.get(path).data)

    def test_routes_page_renders_estimate_and_saved_sequence_controls(self):
        response = self.client.get("/routes")
        self.assertIn(b'id="find-saved-sequences"', response.data)
        self.assertIn(b'id="use-path-sequence"', response.data)

    def test_about_page_renders_one_footer_with_its_disclaimer(self):
        response = self.client.get("/about")
        self.assertEqual(response.data.count(b"<footer"), 1)
        self.assertIn(b"Verify details with official transport sources.", response.data)

    def query(self, sql, parameters=()):
        conn = database.get_connection()
        try:
            return conn.execute(sql, parameters).fetchall()
        finally:
            conn.close()

    def test_add_edit_and_delete_stop_undo(self):
        status, result = self.request_json(
            "POST", "/api/stops", {"name": "Undo Stop", "description": "new"}
        )
        self.assertEqual(status, 201)
        stop_id = result["data"]["id"]
        status, result = self.request_json("POST", "/api/undo")
        self.assertEqual(status, 200)
        self.assertIn('Added stop "Undo Stop"', result["message"])
        self.assertFalse(any(row["id"] == stop_id for row in self.query("SELECT id FROM stops")))

        self.request_json(
            "PUT", "/api/stops/1", {"name": "Edited Terminal", "description": "edited"}
        )
        status, _ = self.request_json("POST", "/api/undo")
        self.assertEqual(status, 200)
        stop = self.client.get("/api/stops").get_json()["data"][0]
        self.assertEqual((stop["name"], stop["description"]), ("Santa Maria Terminal", "Sample starting terminal"))

        self.request_json(
            "POST", "/api/stops", {"name": "Stop with edge", "description": "restore"}
        )
        new_stop_id = max(row["id"] for row in self.query("SELECT id FROM stops"))
        self.request_json(
            "POST",
            "/api/connections",
            {"stop_a_id": 1, "stop_b_id": new_stop_id, "distance_km": 4},
        )
        connection_id = max(row["id"] for row in self.query("SELECT id FROM connections"))
        status, _ = self.request_json("DELETE", f"/api/stops/{new_stop_id}")
        self.assertEqual(status, 200)
        status, _ = self.request_json("POST", "/api/undo")
        self.assertEqual(status, 200)
        self.assertEqual(
            dict(self.query("SELECT id, name, description FROM stops WHERE id = ?", (new_stop_id,))[0]),
            {"id": new_stop_id, "name": "Stop with edge", "description": "restore"},
        )
        restored_connection = self.query("SELECT id, stop_a_id, stop_b_id, distance_km FROM connections WHERE id = ?", (connection_id,))[0]
        self.assertEqual(tuple(restored_connection), (connection_id, 1, new_stop_id, 4.0))
        self.assertEqual(routes.graph.get_distance(1, new_stop_id), 4.0)

    def test_add_edit_and_delete_connection_undo(self):
        status, result = self.request_json(
            "POST", "/api/connections", {"stop_a_id": 1, "stop_b_id": 3, "distance_km": 2.4}
        )
        self.assertEqual(status, 201)
        connection_id = result["data"]["id"]
        self.request_json("POST", "/api/undo")
        self.assertFalse(self.query("SELECT id FROM connections WHERE id = ?", (connection_id,)))
        self.assertFalse(routes.graph.has_edge(1, 3))

        self.request_json("PUT", "/api/connections/1", {"distance_km": 8.5})
        self.request_json("POST", "/api/undo")
        self.assertEqual(routes.graph.get_distance(1, 2), 2.5)

        self.request_json("DELETE", "/api/connections/1")
        self.request_json("POST", "/api/undo")
        restored = self.query("SELECT id, stop_a_id, stop_b_id, distance_km FROM connections WHERE id = 1")[0]
        self.assertEqual(tuple(restored), (1, 1, 2, 2.5))
        self.assertEqual(routes.graph.get_distance(1, 2), 2.5)

    def test_add_edit_and_delete_route_undo(self):
        status, result = self.request_json(
            "POST", "/api/routes", {"name": "New route", "description": "new", "stop_ids": [1, 3, 4]}
        )
        self.assertEqual(status, 201)
        route_id = result["data"]["id"]
        self.request_json("POST", "/api/undo")
        self.assertIsNone(routes.routes_by_id.get(route_id))
        self.assertFalse(self.query("SELECT id FROM routes WHERE id = ?", (route_id,)))

        self.request_json(
            "PUT", "/api/routes/1",
            {"name": "Edited route", "description": "edited", "stop_ids": [1, 5, 6],
             "puv_types": ["bus"]},
        )
        self.request_json("POST", "/api/undo")
        restored_route = routes.routes_by_id[1]
        self.assertEqual(restored_route["stops"].to_list(), [1, 2, 3, 4])
        self.assertEqual(restored_route["name"], "Terminal to Town Plaza")
        self.assertEqual(restored_route["puv_types"], "")
        rows = self.query("SELECT stop_id, position FROM route_stops WHERE route_id = 1 ORDER BY position")
        self.assertEqual([tuple(row) for row in rows], [(1, 1), (2, 2), (3, 3), (4, 4)])

        self.request_json("DELETE", "/api/routes/1")
        self.request_json("POST", "/api/undo")
        self.assertEqual(routes.routes_by_id[1]["stops"].to_list(), [1, 2, 3, 4])
        self.assertTrue(self.query("SELECT id FROM routes WHERE id = 1"))

    def test_undo_is_lifo_and_empty_stack_is_reported(self):
        self.request_json("POST", "/api/stops", {"name": "First", "description": ""})
        self.request_json("POST", "/api/stops", {"name": "Second", "description": ""})
        self.request_json("POST", "/api/undo")
        names = {row["name"] for row in self.client.get("/api/stops").get_json()["data"]}
        self.assertIn("First", names)
        self.assertNotIn("Second", names)
        self.request_json("POST", "/api/undo")
        names = {row["name"] for row in self.client.get("/api/stops").get_json()["data"]}
        self.assertNotIn("First", names)
        status, result = self.request_json("POST", "/api/undo")
        self.assertEqual(status, 409)
        self.assertFalse(result["success"])
        self.assertIn("no action", result["error"])

    def test_redo_replays_all_nine_crud_mutation_types(self):
        operations = [
            ("POST", "/api/stops", {"name": "Redo stop", "description": "created"}),
            ("PUT", "/api/stops/1", {"name": "Redo terminal", "description": "edited"}),
        ]
        for method, path, body in operations:
            with self.subTest(method=method, path=path):
                self.assertEqual(self.request_json(method, path, body)[0], 200 if method == "PUT" else 201)
                self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
                self.assertEqual(self.request_json("POST", "/api/redo")[0], 200)

        stop_status, stop_result = self.request_json(
            "POST", "/api/stops", {"name": "Redo deleted stop", "description": "with edge"}
        )
        self.assertEqual(stop_status, 201)
        stop_id = stop_result["data"]["id"]
        self.assertEqual(self.request_json(
            "POST", "/api/connections", {"stop_a_id": 1, "stop_b_id": stop_id, "distance_km": 7}
        )[0], 201)
        self.assertEqual(self.request_json("DELETE", f"/api/stops/{stop_id}")[0], 200)
        self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
        self.assertEqual(self.request_json("POST", "/api/redo")[0], 200)

        connection_operations = [
            ("POST", "/api/connections", {"stop_a_id": 3, "stop_b_id": 6, "distance_km": 9}),
            ("PUT", "/api/connections/1", {"distance_km": 8.5}),
            ("DELETE", "/api/connections/1", None),
        ]
        for method, path, body in connection_operations:
            with self.subTest(method=method, path=path):
                expected = 201 if method == "POST" else 200
                self.assertEqual(self.request_json(method, path, body)[0], expected)
                self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
                self.assertEqual(self.request_json("POST", "/api/redo")[0], 200)

        route_operations = [
            ("POST", "/api/routes", {"name": "Redo route", "description": "created", "stop_ids": [1, 2]}),
            ("PUT", "/api/routes/1", {"name": "Redo edited route", "description": "edited", "stop_ids": [1, 5, 6]}),
            ("DELETE", "/api/routes/1", None),
        ]
        for method, path, body in route_operations:
            with self.subTest(method=method, path=path):
                expected = 201 if method == "POST" else 200
                self.assertEqual(self.request_json(method, path, body)[0], expected)
                self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
                self.assertEqual(self.request_json("POST", "/api/redo")[0], 200)

    def test_alternating_undo_redo_and_new_mutation_invalidation(self):
        self.request_json("POST", "/api/stops", {"name": "First", "description": ""})
        self.request_json("POST", "/api/stops", {"name": "Second", "description": ""})
        self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
        self.assertEqual(self.request_json("POST", "/api/redo")[0], 200)
        self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
        self.assertEqual(self.redo_size(), 1)
        self.assertEqual(self.request_json("POST", "/api/stops", {"name": "Third", "description": ""})[0], 201)
        self.assertEqual(self.redo_size(), 0)
        self.assertEqual(self.request_json("POST", "/api/redo")[0], 409)

    def test_failed_redo_keeps_history_and_database_unchanged(self):
        status, result = self.request_json(
            "POST", "/api/routes", {"name": "Redo conflict", "description": "", "stop_ids": [1, 2]}
        )
        self.assertEqual(status, 201)
        route_id = result["data"]["id"]
        self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
        conn = database.get_connection()
        try:
            with conn:
                conn.execute(
                    "INSERT INTO routes (id, name, description) VALUES (?, ?, ?)",
                    (route_id, "External route", "conflict"),
                )
        finally:
            conn.close()

        history_before = self.redo_size()
        status, result = self.request_json("POST", "/api/redo")
        self.assertEqual(status, 409)
        self.assertFalse(result["success"])
        self.assertEqual(self.redo_size(), history_before)
        self.assertEqual(self.query("SELECT name FROM routes WHERE id = ?", (route_id,))[0]["name"], "External route")

    def test_history_clears_when_app_is_reinitialized(self):
        self.request_json("POST", "/api/stops", {"name": "Session stop", "description": ""})
        self.assertEqual(self.history_size(), 1)
        self.app = create_app()
        self.app.config.update(TESTING=True)
        self.client = self.app.test_client()
        status = self.client.get("/api/status").get_json()["data"]
        self.assertFalse(status["can_undo"])
        self.assertFalse(status["can_redo"])

    def test_route_composition_preserves_order_and_shared_join_once(self):
        first = self.request_json(
            "POST", "/api/routes", {"name": "Composition A", "description": "", "stop_ids": [1, 2, 3]}
        )[1]["data"]["id"]
        second = self.request_json(
            "POST", "/api/routes", {"name": "Composition B", "description": "", "stop_ids": [3, 4]}
        )[1]["data"]["id"]
        history_before = self.history_size()
        route_count_before = len(self.query("SELECT id FROM routes"))

        status, result = self.request_json("POST", "/api/routes/compose", {"route_ids": [first, second]})
        self.assertEqual(status, 200)
        self.assertEqual(result["data"]["stop_ids"], [1, 2, 3, 4])
        self.assertEqual([stop["name"] for stop in result["data"]["stops"]], [
            "Santa Maria Terminal", "Poblacion", "Market Area", "Town Plaza"
        ])
        self.assertEqual(self.history_size(), history_before)
        self.assertEqual(len(self.query("SELECT id FROM routes")), route_count_before)

    def test_route_composition_rejects_bad_order_and_repeated_stops(self):
        first = self.request_json(
            "POST", "/api/routes", {"name": "Join A", "description": "", "stop_ids": [1, 2]}
        )[1]["data"]["id"]
        forward = self.request_json(
            "POST", "/api/routes", {"name": "Join B", "description": "", "stop_ids": [2, 3]}
        )[1]["data"]["id"]
        reverse = self.request_json(
            "POST", "/api/routes", {"name": "Join reverse", "description": "", "stop_ids": [2, 1, 5]}
        )[1]["data"]["id"]

        status, result = self.request_json("POST", "/api/routes/compose", {"route_ids": [forward, first]})
        self.assertEqual(status, 400)
        self.assertIn("previous leg", result["error"])
        status, result = self.request_json("POST", "/api/routes/compose", {"route_ids": [first, reverse]})
        self.assertEqual(status, 400)
        self.assertIn("repeat a stop", result["error"])
        status, result = self.request_json("POST", "/api/routes/compose", {"route_ids": [first]})
        self.assertEqual(status, 400)
        self.assertIn("at least two", result["error"])
        status, result = self.request_json("POST", "/api/routes/compose", {"route_ids": [first, 999]})
        self.assertEqual(status, 404)
        self.assertIn("does not exist", result["error"])

    def test_composition_reports_unconnected_direct_pairs(self):
        first = self.request_json(
            "POST", "/api/routes", {"name": "Gap A", "description": "", "stop_ids": [1, 2]}
        )[1]["data"]["id"]
        second = self.request_json(
            "POST", "/api/routes", {"name": "Gap B", "description": "", "stop_ids": [2, 6]}
        )[1]["data"]["id"]
        status, result = self.request_json("POST", "/api/routes/compose", {"route_ids": [first, second]})
        self.assertEqual(status, 200)
        self.assertEqual(result["data"]["unconnected_pairs"], ["Poblacion - School Gate"])

    def test_route_connection_preview_estimates_only_missing_pairs_without_saving(self):
        self.request_json(
            "PUT", "/api/stops/2",
            {"name": "Poblacion", "description": "Mapped stop; coordinates 14.0000000, 120.0000000."},
        )
        self.request_json(
            "PUT", "/api/stops/4",
            {"name": "Town Plaza", "description": "Mapped stop; coordinates 14.0100000, 120.0000000."},
        )

        status, result = self.request_json(
            "POST", "/api/routes/estimate-connections", {"stop_ids": [1, 2, 4]}
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(result["data"]["existing_connections"]), 1)
        self.assertEqual(result["data"]["existing_connections"][0]["distance_km"], 2.5)
        estimate = result["data"]["estimates"][0]
        self.assertEqual((estimate["stop_a_id"], estimate["stop_b_id"]), (2, 4))
        self.assertGreater(estimate["distance_km"], 0)
        self.assertEqual(result["data"]["unresolved"], [])
        self.assertFalse(self.query("SELECT id FROM connections WHERE stop_a_id = 2 AND stop_b_id = 4"))

    def test_route_connection_preview_reports_pairs_without_coordinates(self):
        status, result = self.request_json(
            "POST", "/api/routes/estimate-connections", {"stop_ids": [1, 3]}
        )
        self.assertEqual(status, 200)
        self.assertEqual(result["data"]["estimates"], [])
        self.assertEqual(len(result["data"]["unresolved"]), 1)

    def test_find_saved_route_sequences_respects_route_direction(self):
        status, result = self.request_json(
            "POST", "/api/routes/find-sequences",
            {"start_stop_id": 1, "end_stop_id": 3},
        )
        self.assertEqual(status, 200)
        candidate = next(
            item for item in result["data"]["candidates"] if item["route_id"] == 1
        )
        self.assertEqual(candidate["stop_ids"], [1, 2, 3])

        status, result = self.request_json(
            "POST", "/api/routes/find-sequences",
            {"start_stop_id": 3, "end_stop_id": 1},
        )
        self.assertEqual(status, 200)
        self.assertEqual(result["data"]["candidates"], [])

    def test_confirmed_route_estimates_are_saved_labeled_and_undone_together(self):
        self.request_json(
            "PUT", "/api/stops/2",
            {"name": "Poblacion", "description": "Mapped stop; coordinates 14.0000000, 120.0000000."},
        )
        self.request_json(
            "PUT", "/api/stops/4",
            {"name": "Town Plaza", "description": "Mapped stop; coordinates 14.0100000, 120.0000000."},
        )
        status, result = self.request_json(
            "POST", "/api/routes",
            {"name": "Estimated route", "description": "", "stop_ids": [1, 2, 4],
             "puv_types": ["jeepney"], "auto_connect": True},
        )
        self.assertEqual(status, 201)
        route_id = result["data"]["id"]
        connection = self.query(
            "SELECT distance_source FROM connections WHERE stop_a_id = 2 AND stop_b_id = 4"
        )[0]
        self.assertEqual(connection["distance_source"], "estimated")
        self.assertEqual(result["data"]["estimated_pairs"], ["Poblacion - Town Plaza"])

        status, fare = self.request_json(
            "POST", "/api/fare/calculate",
            {"route_id": route_id, "category": "regular", "puv_type": "jeepney"},
        )
        self.assertEqual(status, 200)
        self.assertTrue(fare["data"]["has_estimated_segments"])
        self.assertEqual(fare["data"]["segments"][-1]["distance_source"], "estimated")

        status, _ = self.request_json("POST", "/api/undo")
        self.assertEqual(status, 200)
        self.assertNotIn(route_id, routes.routes_by_id)
        self.assertFalse(routes.graph.has_edge(2, 4))
        self.assertFalse(self.query("SELECT id FROM connections WHERE stop_a_id = 2 AND stop_b_id = 4"))

        status, _ = self.request_json("POST", "/api/redo")
        self.assertEqual(status, 200)
        self.assertIn(route_id, routes.routes_by_id)
        restored = self.query(
            "SELECT id, distance_source FROM connections WHERE stop_a_id = 2 AND stop_b_id = 4"
        )[0]
        self.assertEqual(restored["distance_source"], "estimated")
        status, edited = self.request_json(
            "PUT", f"/api/connections/{restored['id']}", {"distance_km": 4.25}
        )
        self.assertEqual(status, 200)
        self.assertEqual(edited["data"]["distance_source"], "manual")
        self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
        restored_source = self.query(
            "SELECT distance_source FROM connections WHERE id = ?", (restored["id"],)
        )[0]["distance_source"]
        self.assertEqual(restored_source, "estimated")

    def test_auto_estimation_saves_route_when_coordinates_are_missing(self):
        status, result = self.request_json(
            "POST", "/api/routes",
            {"name": "Unmapped route", "description": "", "stop_ids": [1, 4],
             "puv_types": ["jeepney"], "auto_connect": True},
        )
        self.assertEqual(status, 201)
        self.assertEqual(result["data"]["unconnected_pairs"], ["Santa Maria Terminal - Town Plaza"])

    def test_failed_crud_preserves_both_history_stacks(self):
        initial = self.history_size()
        self.request_json("POST", "/api/stops", {"name": "Redo remains", "description": ""})
        self.assertEqual(self.request_json("POST", "/api/undo")[0], 200)
        redo_before = self.redo_size()
        self.assertEqual(
            self.request_json("POST", "/api/stops", {"name": "Poblacion", "description": ""})[0],
            409,
        )
        self.assertEqual(
            self.request_json("POST", "/api/connections", {"stop_a_id": 1, "stop_b_id": 1, "distance_km": 2})[0],
            400,
        )
        self.assertEqual(
            self.request_json("POST", "/api/routes", {"name": "", "description": "", "stop_ids": [1, 2]})[0],
            400,
        )
        self.assertEqual(self.history_size(), initial)
        self.assertEqual(self.redo_size(), redo_before)

    def test_failed_undo_keeps_history_and_database_unchanged(self):
        self.request_json("DELETE", "/api/routes/1")
        conn = database.get_connection()
        try:
            with conn:
                conn.execute(
                    "INSERT INTO routes (id, name, description) VALUES (?, ?, ?)",
                    (99, "Terminal to Town Plaza", "external conflict"),
                )
        finally:
            conn.close()

        history_before = self.history_size()
        status, result = self.request_json("POST", "/api/undo")
        self.assertEqual(status, 409)
        self.assertFalse(result["success"])
        self.assertEqual(self.history_size(), history_before)
        self.assertNotIn(1, routes.routes_by_id)
        self.assertFalse(self.query("SELECT id FROM routes WHERE id = 1"))
        self.assertEqual(self.query("SELECT name FROM routes WHERE id = 99")[0]["name"], "Terminal to Town Plaza")

    def test_fare_accepts_bus_and_tricycle_on_route_9(self):
        self.request_json(
            "PUT", "/api/routes/1",
            {"name": "Route 9: Angat-Monumento (Bulacan segment)", "description": "test", "stop_ids": [1, 2, 3, 4], "puv_types": ["bus", "tricycle"]},
        )
        status, result = self.request_json(
            "POST", "/api/fare/calculate",
            {"route_id": 1, "puv_type": "bus", "category": "regular"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(result["data"]["puv_type"], "Bus")

        status, result = self.request_json(
            "POST", "/api/fare/calculate",
            {"route_id": 1, "puv_type": "tricycle", "category": "regular"},
        )
        self.assertEqual(status, 200)
        self.assertTrue(result["data"]["fare_range"])
        self.assertEqual(result["data"]["included_distance_km"], 3.0)
        self.assertEqual(result["data"]["per_km_rate"], 10.0)
        self.assertEqual((result["data"]["minimum_fare"], result["data"]["maximum_fare"]), (70.0, 85.0))

        status, result = self.request_json(
            "POST", "/api/fare/calculate",
            {"route_id": 1, "puv_type": "jeepney", "category": "regular"},
        )
        self.assertEqual(status, 400)
        self.assertIn("not applicable", result["error"])

    def test_route_connection_preview_accepts_negative_coordinates(self):
        self.request_json(
            "PUT", "/api/stops/2",
            {"name": "Poblacion", "description": "Mapped stop; coordinates -14.0000000, -120.0000000."},
        )
        self.request_json(
            "PUT", "/api/stops/4",
            {"name": "Town Plaza", "description": "Mapped stop; coordinates -14.0100000, -120.0000000."},
        )

        status, result = self.request_json(
            "POST", "/api/routes/estimate-connections", {"stop_ids": [1, 2, 4]}
        )
        self.assertEqual(status, 200)
        estimate = next(
            item for item in result["data"]["estimates"]
            if (item["stop_a_id"], item["stop_a_name"]) == (2, "Poblacion")
        )
        self.assertGreater(estimate["distance_km"], 0)
        self.assertEqual(result["data"]["unresolved"], [])
