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

    def test_undo_button_is_rendered_only_on_routes_page(self):
        pages = ["/", "/stops", "/connections", "/routes", "/fare", "/about"]
        for path in pages:
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                has_undo_button = b'id="undo-button"' in response.data
                self.assertEqual(has_undo_button, path == "/routes")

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

    def test_delete_stop_removes_route_references_and_undo_restores_them(self):
        status, result = self.request_json("DELETE", "/api/stops/1")

        self.assertEqual(status, 200)
        self.assertFalse(self.query("SELECT id FROM stops WHERE id = 1"))
        self.assertEqual(routes.routes_by_id[1]["stops"].to_list(), [2, 3, 4])
        self.assertEqual(routes.routes_by_id[2]["stops"].to_list(), [5, 6])
        self.assertFalse(self.query("SELECT stop_id FROM route_stops WHERE stop_id = 1"))

        status, _ = self.request_json("POST", "/api/undo")

        self.assertEqual(status, 200)
        self.assertEqual(routes.routes_by_id[1]["stops"].to_list(), [1, 2, 3, 4])
        self.assertEqual(routes.routes_by_id[2]["stops"].to_list(), [1, 5, 6])
        self.assertEqual(
            [tuple(row) for row in self.query(
                "SELECT route_id, stop_id, position FROM route_stops "
                "WHERE route_id IN (1, 2) ORDER BY route_id, position"
            )],
            [(1, 1, 1), (1, 2, 2), (1, 3, 3), (1, 4, 4), (2, 1, 1), (2, 5, 2), (2, 6, 3)],
        )

    def test_stop_delete_is_blocked_if_it_would_leave_route_with_one_stop(self):
        self.request_json(
            "POST",
            "/api/routes",
            {"name": "Two-stop route", "description": "", "stop_ids": [1, 2]},
        )
        initial_history = self.history_size()

        status, result = self.request_json("DELETE", "/api/stops/1")

        self.assertEqual(status, 409)
        self.assertIn('route "Two-stop route"', result["error"])
        self.assertEqual(self.history_size(), initial_history)
        self.assertTrue(self.query("SELECT id FROM stops WHERE id = 1"))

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
            "PUT", "/api/routes/1", {"name": "Edited route", "description": "edited", "stop_ids": [1, 5, 6]}
        )
        self.request_json("POST", "/api/undo")
        restored_route = routes.routes_by_id[1]
        self.assertEqual(restored_route["stops"].to_list(), [1, 2, 3, 4])
        self.assertEqual(restored_route["name"], "Terminal to Town Plaza")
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

    def test_failed_crud_does_not_add_undo_history(self):
        initial = self.history_size()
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


if __name__ == "__main__":
    unittest.main()
