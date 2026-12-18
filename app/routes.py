import math
import re
import sqlite3

from flask import Blueprint, jsonify, render_template, request

from app.database import get_connection, normalize_connection_ids
from app.structures import Graph, LinkedList, Stack

api = Blueprint("api", __name__, url_prefix="/api")
pages = Blueprint("pages", __name__)

stops_by_id = {}
routes_by_id = {}
connection_sources = {}
graph = Graph()
undo_stack = Stack()
redo_stack = Stack()

MAX_NAME_LENGTH = 100
MAX_DESCRIPTION_LENGTH = 255
MAX_DISTANCE_KM = 1000
MAX_ROUTE_STOPS = 50

# Illustrative sample rates for demonstration only.
# These are NOT official transportation fare rates.
FARE_RATES = {
    "regular": {
        "label": "Regular",
        "base_fare": 13.0,
        "included_distance_km": 4.0,
        "per_km_rate": 1.8,
        "discount_percent": 0,
    },
    "student": {
        "label": "Student",
        "base_fare": 13.0,
        "included_distance_km": 4.0,
        "per_km_rate": 1.8,
        "discount_percent": 20,
    },
    "senior": {
        "label": "Senior Citizen",
        "base_fare": 13.0,
        "included_distance_km": 4.0,
        "per_km_rate": 1.8,
        "discount_percent": 20,
    },
    "pwd": {
        "label": "PWD",
        "base_fare": 13.0,
        "included_distance_km": 4.0,
        "per_km_rate": 1.8,
        "discount_percent": 20,
    },
}
FARE_NOTE = "Sample rates for demonstration only. These are not official transportation fare rates."

# Illustrative PUV fare profiles. Bus values for Route 8/9 are sourced from
# their OpenStreetMap/LTFRB tags; jeepney/tricycle values remain estimates.
PUV_RATES = {
    "bus": {
        "label": "Bus",
        "base_fare": 15.0,
        "included_distance_km": 4.0,
        "per_km_rate": 2.65,
    },
    "jeepney": {
        "label": "Jeepney",
        "base_fare": 13.0,
        "included_distance_km": 4.0,
        "per_km_rate": 1.8,
    },
    "tricycle": {
        "label": "Tricycle (Special Trip / Pakyaw)",
        "base_fare": 45.0,
        "minimum_fare": 45.0,
        "maximum_fare": 60.0,
        "included_distance_km": 3.0,
        "per_km_rate": 10.0,
        "special_trip": True,
    },
}
PUV_NOTE = (
    "Bus rates for Route 8/9 reflect OSM/LTFRB route tags. Jeepney rates are "
    "illustrative estimates. Tricycle special trips use ₱45.00–₱60.00 for the "
    "first 3 km, plus ₱10.00 per succeeding kilometer."
)

# Bus is limited to routes with an OSM route=bus classification. Estimated
# Bulacan and Santa Maria corridors are left to jeepney/tricycle estimates.
def allowed_puv_types(route):
    configured = route.get("puv_types", "")
    if configured:
        types = [item for item in configured.split(",") if item in PUV_RATES]
        if types:
            return types

    route_name = route["name"].lower()
    if "route 8:" in route_name or "route 9:" in route_name:
        return ["bus", "tricycle"]
    if route["id"] in {3, 4, 5} or "bulacan" in route_name:
        return ["jeepney"]
    return ["jeepney", "tricycle"]


def load_structures(clear_history=True):
    stops_by_id.clear()
    routes_by_id.clear()
    connection_sources.clear()
    graph.clear()
    if clear_history:
        undo_stack.clear()
        redo_stack.clear()

    conn = get_connection()
    try:
        for row in conn.execute("SELECT id, name, description FROM stops ORDER BY id"):
            stops_by_id[row["id"]] = dict(row)
            graph.add_vertex(row["id"])

        for row in conn.execute(
            "SELECT stop_a_id, stop_b_id, distance_km, distance_source FROM connections"
        ):
            graph.add_edge(row["stop_a_id"], row["stop_b_id"], row["distance_km"])
            connection_sources[(row["stop_a_id"], row["stop_b_id"])] = row["distance_source"]

        for row in conn.execute("SELECT id, name, description, puv_types FROM routes ORDER BY id"):
            routes_by_id[row["id"]] = {**dict(row), "stops": LinkedList()}

        for row in conn.execute(
            "SELECT route_id, stop_id FROM route_stops ORDER BY route_id, position"
        ):
            routes_by_id[row["route_id"]]["stops"].append(row["stop_id"])
    finally:
        conn.close()


def success(data=None, message=None, status=200):
    body = {"success": True}
    if message is not None:
        body["message"] = message
    if data is not None:
        body["data"] = data
    return jsonify(body), status


def error(message, status):
    return jsonify({"success": False, "error": message}), status


def get_json_object():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise ValueError("Request body must be a JSON object.")
    return payload


def read_stop_fields():
    payload = get_json_object()

    name = payload.get("name")
    description = payload.get("description", "")
    if description is None:
        description = ""

    if not isinstance(name, str) or not name.strip():
        raise ValueError("Stop name is required.")
    if not isinstance(description, str):
        raise ValueError("Description must be text.")

    name = name.strip()
    description = description.strip()
    if len(name) > MAX_NAME_LENGTH:
        raise ValueError(f"Stop name must be at most {MAX_NAME_LENGTH} characters.")
    if len(description) > MAX_DESCRIPTION_LENGTH:
        raise ValueError(f"Description must be at most {MAX_DESCRIPTION_LENGTH} characters.")
    return name, description


def stop_view(stop):
    neighbor_ids = graph.neighbors(stop["id"])
    connected_stop_names = sorted(
        (stops_by_id[neighbor_id]["name"] for neighbor_id in neighbor_ids),
        key=str.casefold,
    )
    return {
        **stop,
        "connection_count": len(connected_stop_names),
        "connected_stop_names": connected_stop_names,
    }


def read_stop_id(payload, key, label):
    value = payload.get(key)
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{label} is required.")
    if value not in stops_by_id:
        raise ValueError(f"{label} does not exist.")
    return value


def read_distance(payload):
    value = payload.get("distance_km")
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("Distance must be a number.")
    if not math.isfinite(value) or value <= 0:
        raise ValueError("Distance must be greater than 0.")
    if value > MAX_DISTANCE_KM:
        raise ValueError(f"Distance must be at most {MAX_DISTANCE_KM} km.")
    distance = round(value, 2)
    if distance <= 0:
        raise ValueError("Distance must be at least 0.01 km.")
    return distance


def coordinates_from_description(description):
    match = re.search(r"coordinates (-?[0-9]+\.[0-9]+), (-?[0-9]+\.[0-9]+)", description)
    if match is None:
        return None
    return float(match.group(1)), float(match.group(2))


def estimated_distance_between_stops(first_stop, second_stop):
    first_coordinates = coordinates_from_description(first_stop["description"])
    second_coordinates = coordinates_from_description(second_stop["description"])
    if first_coordinates is None or second_coordinates is None:
        return None

    earth_radius_km = 6371.0
    first_latitude, first_longitude = map(math.radians, first_coordinates)
    second_latitude, second_longitude = map(math.radians, second_coordinates)
    latitude_delta = second_latitude - first_latitude
    longitude_delta = second_longitude - first_longitude
    haversine = (
        math.sin(latitude_delta / 2) ** 2
        + math.cos(first_latitude)
        * math.cos(second_latitude)
        * math.sin(longitude_delta / 2) ** 2
    )
    straight_line_km = 2 * earth_radius_km * math.asin(math.sqrt(haversine))
    return round(straight_line_km * 1.25, 2)


def preview_route_connections(stop_ids):
    existing = []
    estimates = []
    unresolved = []
    for stop_a_id, stop_b_id in zip(stop_ids, stop_ids[1:]):
        first_stop = stops_by_id[stop_a_id]
        second_stop = stops_by_id[stop_b_id]
        pair = {
            "stop_a_id": stop_a_id,
            "stop_b_id": stop_b_id,
            "stop_a_name": first_stop["name"],
            "stop_b_name": second_stop["name"],
        }
        distance = graph.get_distance(stop_a_id, stop_b_id)
        if distance is not None:
            existing.append({**pair, "distance_km": distance})
            continue

        estimate = estimated_distance_between_stops(first_stop, second_stop)
        if estimate is None or estimate <= 0:
            unresolved.append(pair)
        else:
            estimates.append({**pair, "distance_km": estimate})
    return {"existing_connections": existing, "estimates": estimates, "unresolved": unresolved}


def add_estimated_connections(conn, stop_ids):
    added = []
    for estimate in preview_route_connections(stop_ids)["estimates"]:
        stop_a_id, stop_b_id = normalize_connection_ids(
            estimate["stop_a_id"], estimate["stop_b_id"]
        )
        existing = conn.execute(
            "SELECT id FROM connections WHERE stop_a_id = ? AND stop_b_id = ?",
            (stop_a_id, stop_b_id),
        ).fetchone()
        if existing:
            continue
        cursor = conn.execute(
            "INSERT INTO connections "
            "(stop_a_id, stop_b_id, distance_km, distance_source) VALUES (?, ?, ?, 'estimated')",
            (stop_a_id, stop_b_id, estimate["distance_km"]),
        )
        added.append({
            "id": cursor.lastrowid,
            "stop_a_id": stop_a_id,
            "stop_b_id": stop_b_id,
            "distance_km": estimate["distance_km"],
            "distance_source": "estimated",
        })
    return added


def read_route_fields():
    payload = get_json_object()

    name = payload.get("name")
    description = payload.get("description", "")
    stop_ids = payload.get("stop_ids")
    puv_types = payload.get("puv_types")
    puv_types_text = ""
    if description is None:
        description = ""

    if not isinstance(name, str) or not name.strip():
        raise ValueError("Route name is required.")
    if not isinstance(description, str):
        raise ValueError("Description must be text.")

    name = name.strip()
    description = description.strip()
    if len(name) > MAX_NAME_LENGTH:
        raise ValueError(f"Route name must be at most {MAX_NAME_LENGTH} characters.")
    if len(description) > MAX_DESCRIPTION_LENGTH:
        raise ValueError(f"Description must be at most {MAX_DESCRIPTION_LENGTH} characters.")

    if not isinstance(stop_ids, list):
        raise ValueError("Select the stops of the route.")
    if len(stop_ids) < 2:
        raise ValueError("A route needs at least 2 stops.")
    if len(stop_ids) > MAX_ROUTE_STOPS:
        raise ValueError(f"A route can have at most {MAX_ROUTE_STOPS} stops.")
    for stop_id in stop_ids:
        if isinstance(stop_id, bool) or not isinstance(stop_id, int):
            raise ValueError("The route contains an invalid stop.")
        if stop_id not in stops_by_id:
            raise ValueError(f"Stop #{stop_id} does not exist.")
    if len(set(stop_ids)) != len(stop_ids):
        raise ValueError("A stop can appear only once in a route.")
    if puv_types is not None:
        if not isinstance(puv_types, list):
            raise ValueError("PUV types must be a list.")
        if not puv_types:
            raise ValueError("Select at least one PUV type for the route.")
        if len(set(puv_types)) != len(puv_types):
            raise ValueError("PUV types cannot be duplicated.")
        for puv_type in puv_types:
            if puv_type not in PUV_RATES:
                raise ValueError("The route contains an invalid PUV type.")
        puv_types_text = ",".join(puv_types)
    return name, description, stop_ids, puv_types_text


def find_unconnected_pairs(route):
    pairs = []
    previous = None
    for stop_id in route["stops"]:
        if previous is not None and not graph.has_edge(previous, stop_id):
            pairs.append(f'{stops_by_id[previous]["name"]} - {stops_by_id[stop_id]["name"]}')
        previous = stop_id
    return pairs


def route_view(route):
    stop_ids = route["stops"].to_list()
    estimated_pairs = []
    for stop_a_id, stop_b_id in zip(stop_ids, stop_ids[1:]):
        normalized_pair = normalize_connection_ids(stop_a_id, stop_b_id)
        if connection_sources.get(normalized_pair) == "estimated":
            estimated_pairs.append(
                f'{stops_by_id[stop_a_id]["name"]} - {stops_by_id[stop_b_id]["name"]}'
            )
    return {
        "id": route["id"],
        "name": route["name"],
        "description": route["description"],
        "puv_types": allowed_puv_types(route),
        "stop_ids": stop_ids,
        "stops": [{"id": stop_id, "name": stops_by_id[stop_id]["name"]} for stop_id in stop_ids],
        "unconnected_pairs": find_unconnected_pairs(route),
        "estimated_pairs": estimated_pairs,
        "allowed_vehicle_types": allowed_puv_types(route),
    }


def route_snapshot(route):
    return {
        "id": route["id"],
        "name": route["name"],
        "description": route["description"],
        "puv_types": route.get("puv_types", ""),
        "stop_ids": route["stops"].to_list(),
    }


def save_route_stops(conn, route_id, stop_ids):
    conn.execute("DELETE FROM route_stops WHERE route_id = ?", (route_id,))
    conn.executemany(
        "INSERT INTO route_stops (route_id, stop_id, position) VALUES (?, ?, ?)",
        [(route_id, stop_id, position) for position, stop_id in enumerate(stop_ids, start=1)],
    )


def fetch_connection(connection_id):
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id, stop_a_id, stop_b_id, distance_km, distance_source "
            "FROM connections WHERE id = ?",
            (connection_id,),
        ).fetchone()
    finally:
        conn.close()
    return dict(row) if row else None


def connection_view(connection):
    return {
        **connection,
        "stop_a_name": stops_by_id[connection["stop_a_id"]]["name"],
        "stop_b_name": stops_by_id[connection["stop_b_id"]]["name"],
    }


@pages.route("/")
def home():
    return render_template("index.html")


@pages.route("/stops")
def stops_page():
    return render_template("stops.html")


@pages.route("/connections")
def connections_page():
    return render_template("connections.html")


@pages.route("/routes")
def routes_page():
    return render_template("routes.html")


@pages.route("/fare")
def fare_page():
    return render_template("fare.html")


@pages.route("/about")
def about_page():
    return render_template("about.html")


@api.route("/status")
def status():
    edge_count = sum(len(neighbors) for neighbors in graph.adjacency.values()) // 2
    return jsonify(
        {
            "success": True,
            "data": {
                "stops": len(stops_by_id),
                "connections": edge_count,
                "routes": len(routes_by_id),
                "undo_history": undo_stack.size(),
                "can_undo": not undo_stack.is_empty(),
                "can_redo": not redo_stack.is_empty(),
                "redo_history": redo_stack.size(),
                "route_stop_ids": {
                    route["name"]: route["stops"].to_list()
                    for route in routes_by_id.values()
                },
            },
        }
    )


@api.route("/stops", methods=["GET"])
def list_stops():
    stops = [stop_view(stops_by_id[stop_id]) for stop_id in sorted(stops_by_id)]
    return success(stops)


@api.route("/stops", methods=["POST"])
def add_stop():
    try:
        name, description = read_stop_fields()
    except ValueError as problem:
        return error(str(problem), 400)

    conn = get_connection()
    try:
        with conn:
            cursor = conn.execute(
                "INSERT INTO stops (name, description) VALUES (?, ?)", (name, description)
            )
        stop_id = cursor.lastrowid
    except sqlite3.IntegrityError:
        return error("A stop with that name already exists.", 409)
    finally:
        conn.close()

    stop = {"id": stop_id, "name": name, "description": description}
    stops_by_id[stop_id] = stop
    graph.add_vertex(stop_id)
    record_mutation("stop", None, {"stop": dict(stop), "connections": []}, f'Added stop "{name}"')
    return success(stop_view(stop), "Stop added.", 201)


@api.route("/stops/<int:stop_id>", methods=["PUT"])
def edit_stop(stop_id):
    stop = stops_by_id.get(stop_id)
    if stop is None:
        return error("Stop not found.", 404)

    try:
        name, description = read_stop_fields()
    except ValueError as problem:
        return error(str(problem), 400)

    conn = get_connection()
    try:
        with conn:
            conn.execute(
                "UPDATE stops SET name = ?, description = ? WHERE id = ?",
                (name, description, stop_id),
            )
    except sqlite3.IntegrityError:
        return error("A stop with that name already exists.", 409)
    finally:
        conn.close()

    before = {"stop": dict(stop), "connections": []}
    stop["name"] = name
    stop["description"] = description
    record_mutation("stop", before, {"stop": dict(stop), "connections": []}, f'Edited stop "{name}"')
    return success(stop_view(stop), "Stop updated.")


@api.route("/stops/<int:stop_id>", methods=["DELETE"])
def delete_stop(stop_id):
    stop = stops_by_id.get(stop_id)
    if stop is None:
        return error("Stop not found.", 404)

    for route in routes_by_id.values():
        if route["stops"].contains(stop_id):
            return error(
                f'This stop is used by the route "{route["name"]}". '
                "Remove it from the route first.",
                409,
            )

    conn = get_connection()
    try:
        with conn:
            rows = conn.execute(
                "SELECT id, stop_a_id, stop_b_id, distance_km, distance_source FROM connections "
                "WHERE stop_a_id = ? OR stop_b_id = ?",
                (stop_id, stop_id),
            ).fetchall()
            conn.execute("DELETE FROM stops WHERE id = ?", (stop_id,))
    except sqlite3.IntegrityError:
        return error("This stop is still used by a route.", 409)
    finally:
        conn.close()

    graph.remove_vertex(stop_id)
    del stops_by_id[stop_id]
    record_mutation(
        "stop",
        {"stop": dict(stop), "connections": [dict(row) for row in rows]},
        None,
        f'Deleted stop "{stop["name"]}"',
    )
    return success(message="Stop deleted.")


@api.route("/connections", methods=["GET"])
def list_connections():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id, stop_a_id, stop_b_id, distance_km, distance_source "
            "FROM connections ORDER BY id"
        ).fetchall()
    finally:
        conn.close()
    return success([connection_view(dict(row)) for row in rows])


@api.route("/connections", methods=["POST"])
def add_connection():
    try:
        payload = get_json_object()
        stop_a_id = read_stop_id(payload, "stop_a_id", "First stop")
        stop_b_id = read_stop_id(payload, "stop_b_id", "Second stop")
        distance_km = read_distance(payload)
        stop_a_id, stop_b_id = normalize_connection_ids(stop_a_id, stop_b_id)
    except ValueError as problem:
        return error(str(problem), 400)

    conn = get_connection()
    try:
        with conn:
            cursor = conn.execute(
                "INSERT INTO connections (stop_a_id, stop_b_id, distance_km) VALUES (?, ?, ?)",
                (stop_a_id, stop_b_id, distance_km),
            )
        connection_id = cursor.lastrowid
    except sqlite3.IntegrityError:
        return error("These two stops are already connected. Edit the existing connection.", 409)
    finally:
        conn.close()

    connection = {
        "id": connection_id,
        "stop_a_id": stop_a_id,
        "stop_b_id": stop_b_id,
        "distance_km": distance_km,
        "distance_source": "manual",
    }
    graph.add_edge(stop_a_id, stop_b_id, distance_km)
    connection_sources[(stop_a_id, stop_b_id)] = "manual"
    record_mutation("connection", None, dict(connection), f"Added connection #{connection_id}")
    return success(connection_view(connection), "Connection added.", 201)


@api.route("/connections/<int:connection_id>", methods=["PUT"])
def edit_connection(connection_id):
    connection = fetch_connection(connection_id)
    if connection is None:
        return error("Connection not found.", 404)

    try:
        distance_km = read_distance(get_json_object())
    except ValueError as problem:
        return error(str(problem), 400)

    conn = get_connection()
    try:
        with conn:
            conn.execute(
                "UPDATE connections SET distance_km = ?, distance_source = 'manual' WHERE id = ?",
                (distance_km, connection_id),
            )
    finally:
        conn.close()

    before = dict(connection)
    connection["distance_km"] = distance_km
    connection["distance_source"] = "manual"
    graph.add_edge(connection["stop_a_id"], connection["stop_b_id"], distance_km)
    connection_sources[
        normalize_connection_ids(connection["stop_a_id"], connection["stop_b_id"])
    ] = "manual"
    record_mutation("connection", before, dict(connection), f"Edited connection #{connection_id}")
    return success(connection_view(connection), "Distance updated.")


@api.route("/connections/<int:connection_id>", methods=["DELETE"])
def delete_connection(connection_id):
    connection = fetch_connection(connection_id)
    if connection is None:
        return error("Connection not found.", 404)

    conn = get_connection()
    try:
        with conn:
            conn.execute("DELETE FROM connections WHERE id = ?", (connection_id,))
    finally:
        conn.close()

    graph.remove_edge(connection["stop_a_id"], connection["stop_b_id"])
    connection_sources.pop(
        normalize_connection_ids(connection["stop_a_id"], connection["stop_b_id"]), None
    )
    record_mutation("connection", dict(connection), None, f"Deleted connection #{connection_id}")
    return success(message="Connection deleted.")


@api.route("/routes", methods=["GET"])
def list_routes():
    return success([route_view(routes_by_id[route_id]) for route_id in sorted(routes_by_id)])


@api.route("/routes", methods=["POST"])
def create_route():
    try:
        name, description, stop_ids, puv_types_text = read_route_fields()
    except ValueError as problem:
        return error(str(problem), 400)

    auto_connect = request.get_json(silent=True).get("auto_connect") is True
    added_connections = []
    conn = get_connection()
    try:
        with conn:
            cursor = conn.execute(
                "INSERT INTO routes (name, description, puv_types) VALUES (?, ?, ?)", (name, description, puv_types_text)
            )
            route_id = cursor.lastrowid
            save_route_stops(conn, route_id, stop_ids)
            if auto_connect:
                added_connections = add_estimated_connections(conn, stop_ids)
    except sqlite3.IntegrityError:
        return error("A route with that name already exists.", 409)
    finally:
        conn.close()

    route = {
        "id": route_id,
        "name": name,
        "description": description,
        "puv_types": puv_types_text,
        "stops": LinkedList.from_list(stop_ids),
    }
    routes_by_id[route_id] = route
    for connection in added_connections:
        graph.add_edge(connection["stop_a_id"], connection["stop_b_id"], connection["distance_km"])
        connection_sources[(connection["stop_a_id"], connection["stop_b_id"])] = "estimated"
    if added_connections:
        record_mutation(
            "route_connections",
            {"route": None, "connections": []},
            {"route": route_snapshot(route), "connections": added_connections},
            f'Created route "{name}" with estimated connections',
        )
    else:
        record_mutation("route", None, route_snapshot(route), f'Created route "{name}"')
    return success(route_view(route), "Route created.", 201)


@api.route("/routes/<int:route_id>", methods=["PUT"])
def edit_route(route_id):
    route = routes_by_id.get(route_id)
    if route is None:
        return error("Route not found.", 404)

    try:
        name, description, stop_ids, puv_types_text = read_route_fields()
    except ValueError as problem:
        return error(str(problem), 400)

    auto_connect = request.get_json(silent=True).get("auto_connect") is True
    before = route_snapshot(route)
    added_connections = []
    conn = get_connection()
    try:
        with conn:
            conn.execute(
                "UPDATE routes SET name = ?, description = ?, puv_types = ? WHERE id = ?",
                (name, description, puv_types_text, route_id),
            )
            save_route_stops(conn, route_id, stop_ids)
            if auto_connect:
                added_connections = add_estimated_connections(conn, stop_ids)
    except sqlite3.IntegrityError:
        return error("A route with that name already exists.", 409)
    finally:
        conn.close()

    route["name"] = name
    route["description"] = description
    route["stops"] = LinkedList.from_list(stop_ids)
    route["puv_types"] = puv_types_text
    for connection in added_connections:
        graph.add_edge(connection["stop_a_id"], connection["stop_b_id"], connection["distance_km"])
        connection_sources[(connection["stop_a_id"], connection["stop_b_id"])] = "estimated"
    if added_connections:
        record_mutation(
            "route_connections",
            {"route": before, "connections": []},
            {"route": route_snapshot(route), "connections": added_connections},
            f'Edited route "{name}" with estimated connections',
        )
    else:
        record_mutation("route", before, route_snapshot(route), f'Edited route "{name}"')
    return success(route_view(route), "Route updated.")


@api.route("/routes/<int:route_id>", methods=["DELETE"])
def delete_route(route_id):
    route = routes_by_id.get(route_id)
    if route is None:
        return error("Route not found.", 404)

    conn = get_connection()
    try:
        with conn:
            conn.execute("DELETE FROM routes WHERE id = ?", (route_id,))
    finally:
        conn.close()

    record_mutation("route", route_snapshot(route), None, f'Deleted route "{route["name"]}"')
    del routes_by_id[route_id]
    return success(message="Route deleted.")


def record_mutation(entity, before, after, label):
    undo_stack.push({"entity": entity, "before": before, "after": after, "label": label})
    redo_stack.clear()


def affected_pages(entity):
    if entity == "stop":
        return ["stops", "connections", "routes", "fare"]
    if entity in {"connection", "route_connections"}:
        return ["connections", "routes", "fare"]
    return ["routes", "fare"]


def apply_snapshot(conn, entity, snapshot, record_id):
    if entity == "stop":
        current = stops_by_id.get(record_id)
        if snapshot is None:
            conn.execute("DELETE FROM stops WHERE id = ?", (record_id,))
            return
        stop = snapshot["stop"]
        if current:
            conn.execute(
                "UPDATE stops SET name = ?, description = ? WHERE id = ?",
                (stop["name"], stop["description"], record_id),
            )
        else:
            conn.execute(
                "INSERT INTO stops (id, name, description) VALUES (?, ?, ?)",
                (record_id, stop["name"], stop["description"]),
            )
            conn.executemany(
                "INSERT INTO connections "
                "(id, stop_a_id, stop_b_id, distance_km, distance_source) VALUES (?, ?, ?, ?, ?)",
                [
                    (
                        item["id"],
                        item["stop_a_id"],
                        item["stop_b_id"],
                        item["distance_km"],
                        item.get("distance_source", "manual"),
                    )
                    for item in snapshot["connections"]
                ],
            )
    elif entity == "connection":
        if snapshot is None:
            conn.execute("DELETE FROM connections WHERE id = ?", (record_id,))
        elif fetch_connection(record_id):
            conn.execute(
                "UPDATE connections SET stop_a_id = ?, stop_b_id = ?, distance_km = ?, "
                "distance_source = ? WHERE id = ?",
                (snapshot["stop_a_id"], snapshot["stop_b_id"], snapshot["distance_km"],
                 snapshot.get("distance_source", "manual"), record_id),
            )
        else:
            conn.execute(
                "INSERT INTO connections "
                "(id, stop_a_id, stop_b_id, distance_km, distance_source) VALUES (?, ?, ?, ?, ?)",
                (record_id, snapshot["stop_a_id"], snapshot["stop_b_id"], snapshot["distance_km"],
                 snapshot.get("distance_source", "manual")),
            )
    elif entity == "route":
        if snapshot is None:
            conn.execute("DELETE FROM routes WHERE id = ?", (record_id,))
        else:
            current = routes_by_id.get(record_id)
            if current:
                conn.execute(
                    "UPDATE routes SET name = ?, description = ?, puv_types = ? WHERE id = ?",
                    (snapshot["name"], snapshot["description"],
                     snapshot.get("puv_types", ""), record_id),
                )
            else:
                conn.execute(
                    "INSERT INTO routes (id, name, description, puv_types) VALUES (?, ?, ?, ?)",
                    (record_id, snapshot["name"], snapshot["description"], snapshot.get("puv_types", "")),
                )
            save_route_stops(conn, record_id, snapshot["stop_ids"])
    else:
        raise ValueError(f"Unsupported history entity: {entity}")


def apply_route_connections_snapshot(conn, action, snapshot_key):
    other_key = "after" if snapshot_key == "before" else "before"
    target = action[snapshot_key]
    other = action[other_key]
    target_route = target["route"]
    other_route = other["route"]
    route_id = (target_route or other_route)["id"]

    if target_route is None:
        conn.execute("DELETE FROM routes WHERE id = ?", (route_id,))
    else:
        conn.execute(
            "INSERT INTO routes (id, name, description, puv_types) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET name = excluded.name, "
            "description = excluded.description, puv_types = excluded.puv_types",
            (route_id, target_route["name"], target_route["description"],
             target_route.get("puv_types", "")),
        )
        save_route_stops(conn, route_id, target_route["stop_ids"])

    target_connections = {item["id"]: item for item in target["connections"]}
    other_connections = {item["id"]: item for item in other["connections"]}
    for connection_id in other_connections.keys() - target_connections.keys():
        conn.execute("DELETE FROM connections WHERE id = ?", (connection_id,))
    for connection_id, connection in target_connections.items():
        conn.execute(
            "INSERT INTO connections "
            "(id, stop_a_id, stop_b_id, distance_km, distance_source) VALUES (?, ?, ?, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET stop_a_id = excluded.stop_a_id, "
            "stop_b_id = excluded.stop_b_id, distance_km = excluded.distance_km, "
            "distance_source = excluded.distance_source",
            (connection_id, connection["stop_a_id"], connection["stop_b_id"],
             connection["distance_km"], connection.get("distance_source", "estimated")),
        )


def apply_history(source, destination, operation):
    action = source.peek()
    if action is None:
        return error(f"There is no action to {operation}.", 409)

    snapshot_key = "before" if operation == "undo" else "after"
    snapshot = action[snapshot_key]
    entity = action["entity"]
    record_id = (snapshot or action["before"] or action["after"])
    if entity == "route_connections":
        route_data = record_id["route"] or action["after"]["route"] or action["before"]["route"]
        record_id = route_data["id"]
    elif entity == "stop":
        record_id = record_id["stop"]["id"]
    else:
        record_id = record_id["id"]

    conn = get_connection()
    try:
        with conn:
            if entity == "route_connections":
                apply_route_connections_snapshot(conn, action, snapshot_key)
            else:
                apply_snapshot(conn, entity, snapshot, record_id)
    except sqlite3.IntegrityError as problem:
        return error(f"Could not {operation} this action because of a data conflict: {problem}", 409)
    except (sqlite3.Error, ValueError) as problem:
        return error(f"Could not {operation} this action: {problem}", 500)
    finally:
        conn.close()

    source.pop()
    destination.push(action)
    load_structures(clear_history=False)
    verb = "Undid" if operation == "undo" else "Redid"
    return success(
        {"action": action["label"], "affected": affected_pages(entity)},
        f"{verb}: {action['label']}.",
    )


@api.route("/undo", methods=["POST"])
def undo():
    return apply_history(undo_stack, redo_stack, "undo")


@api.route("/redo", methods=["POST"])
def redo():
    return apply_history(redo_stack, undo_stack, "redo")


@api.route("/routes/compose", methods=["POST"])
def compose_routes():
    try:
        payload = get_json_object()
    except ValueError as problem:
        return error(str(problem), 400)
    route_ids = payload.get("route_ids")
    if not isinstance(route_ids, list) or len(route_ids) < 2:
        return error("Select at least two saved route legs.", 400)
    if any(isinstance(route_id, bool) or not isinstance(route_id, int) for route_id in route_ids):
        return error("The selected routes contain an invalid route ID.", 400)

    composed = []
    for route_id in route_ids:
        route = routes_by_id.get(route_id)
        if route is None:
            return error(f"Route #{route_id} does not exist.", 404)
        leg = route["stops"].to_list()
        if composed and composed[-1] != leg[0]:
            return error(
                f'Route "{route["name"]}" must start at the previous leg\'s final stop '
                f'({stops_by_id[composed[-1]]["name"]}).', 400,
            )
        composed.extend(leg[1:] if composed else leg)
        if len(set(composed)) != len(composed):
            return error("Composed routes cannot repeat a stop.", 400)
        if len(composed) > MAX_ROUTE_STOPS:
            return error(f"A route can have at most {MAX_ROUTE_STOPS} stops.", 400)

    return success({
        "stop_ids": composed,
        "stops": [{"id": stop_id, "name": stops_by_id[stop_id]["name"]} for stop_id in composed],
        "unconnected_pairs": [
            f'{stops_by_id[left]["name"]} - {stops_by_id[right]["name"]}'
            for left, right in zip(composed, composed[1:]) if not graph.has_edge(left, right)
        ],
    })


@api.route("/routes/estimate-connections", methods=["POST"])
def estimate_route_connections():
    try:
        payload = get_json_object()
    except ValueError as problem:
        return error(str(problem), 400)
    stop_ids = payload.get("stop_ids")
    if not isinstance(stop_ids, list) or len(stop_ids) < 2:
        return error("A route needs at least 2 stops.", 400)
    if len(stop_ids) > MAX_ROUTE_STOPS:
        return error(f"A route can have at most {MAX_ROUTE_STOPS} stops.", 400)
    if any(isinstance(stop_id, bool) or not isinstance(stop_id, int) for stop_id in stop_ids):
        return error("The route contains an invalid stop.", 400)
    if any(stop_id not in stops_by_id for stop_id in stop_ids):
        return error("The route contains a stop that does not exist.", 400)
    if len(set(stop_ids)) != len(stop_ids):
        return error("A stop can appear only once in a route.", 400)
    return success(preview_route_connections(stop_ids))


@api.route("/routes/find-sequences", methods=["POST"])
def find_saved_route_sequences():
    try:
        payload = get_json_object()
    except ValueError as problem:
        return error(str(problem), 400)
    start_stop_id = payload.get("start_stop_id")
    end_stop_id = payload.get("end_stop_id")
    for stop_id, label in ((start_stop_id, "Starting stop"), (end_stop_id, "Ending stop")):
        if isinstance(stop_id, bool) or not isinstance(stop_id, int):
            return error(f"{label} is required.", 400)
        if stop_id not in stops_by_id:
            return error(f"{label} does not exist.", 400)
    if start_stop_id == end_stop_id:
        return error("Choose two different stops.", 400)

    candidates = []
    for route in routes_by_id.values():
        stop_ids = route["stops"].to_list()
        if start_stop_id not in stop_ids or end_stop_id not in stop_ids:
            continue
        start_index = stop_ids.index(start_stop_id)
        end_index = stop_ids.index(end_stop_id)
        if start_index >= end_index:
            continue
        sequence = stop_ids[start_index:end_index + 1]
        candidates.append({
            "route_id": route["id"],
            "route_name": route["name"],
            "stop_ids": sequence,
            "stops": [
                {"id": stop_id, "name": stops_by_id[stop_id]["name"]}
                for stop_id in sequence
            ],
        })
    candidates.sort(key=lambda candidate: (len(candidate["stop_ids"]), candidate["route_name"].casefold()))
    return success({"candidates": candidates})


@api.route("/fare/categories", methods=["GET"])
def fare_categories():
    categories = [
        {"key": key, "label": rates["label"], "discount_percent": rates["discount_percent"]}
        for key, rates in FARE_RATES.items()
    ]
    puv_types = [
        {"key": key, "label": rates["label"], "base_fare": rates["base_fare"]}
        for key, rates in PUV_RATES.items()
    ]
    return success({"categories": categories, "puv_types": puv_types, "note": PUV_NOTE})


@api.route("/fare/calculate", methods=["POST"])
def calculate_fare():
    try:
        payload = get_json_object()
    except ValueError as problem:
        return error(str(problem), 400)

    route_id = payload.get("route_id")
    category_key = payload.get("category")
    puv_type = payload.get("puv_type")
    if isinstance(route_id, bool) or not isinstance(route_id, int):
        return error("Select a route.", 400)
    if not isinstance(category_key, str) or category_key not in FARE_RATES:
        return error("Select a valid passenger category.", 400)
    if not isinstance(puv_type, str) or puv_type not in PUV_RATES:
        return error("Select a valid PUV type.", 400)

    route = routes_by_id.get(route_id)
    if route is None:
        return error("Route not found.", 404)
    if puv_type not in allowed_puv_types(route):
        return error(
            f'{PUV_RATES[puv_type]["label"]} is not applicable to this route.',
            400,
        )

    segments = []
    previous = None
    for stop_id in route["stops"]:
        if previous is not None:
            distance = graph.get_distance(previous, stop_id)
            if distance is None:
                return error(
                    f'No connection is registered between "{stops_by_id[previous]["name"]}" '
                    f'and "{stops_by_id[stop_id]["name"]}". Add it on the Connections page.',
                    422,
                )
            segments.append(
                {
                    "from": stops_by_id[previous]["name"],
                    "to": stops_by_id[stop_id]["name"],
                    "distance_km": distance,
                    "distance_source": connection_sources.get(
                        normalize_connection_ids(previous, stop_id), "manual"
                    ),
                }
            )
        previous = stop_id
    if not segments:
        return error("This route needs at least two stops.", 422)

    puv_rates = PUV_RATES[puv_type]
    passenger_rates = FARE_RATES[category_key]
    total_distance = round(sum(segment["distance_km"] for segment in segments), 2)
    chargeable_distance = max(0, total_distance - puv_rates["included_distance_km"])
    extra_charge = chargeable_distance * puv_rates["per_km_rate"]
    raw_fare = puv_rates["base_fare"] + extra_charge
    final_fare = raw_fare * (1 - passenger_rates["discount_percent"] / 100)

    if puv_rates.get("special_trip"):
        succeeding_distance = max(0, round(total_distance - puv_rates["included_distance_km"], 2))
        succeeding_charge = round(succeeding_distance * puv_rates["per_km_rate"], 2)
        minimum_fare = round(puv_rates["minimum_fare"] + succeeding_charge, 2)
        maximum_fare = round(puv_rates["maximum_fare"] + succeeding_charge, 2)
        return success(
            {
                "route_name": route["name"],
                "category": passenger_rates["label"],
                "puv_type": puv_rates["label"],
                "segments": segments,
                "has_estimated_segments": any(
                    segment["distance_source"] == "estimated" for segment in segments
                ),
                "total_distance_km": total_distance,
                "base_fare": puv_rates["minimum_fare"],
                "maximum_base_fare": puv_rates["maximum_fare"],
                "minimum_fare": minimum_fare,
                "maximum_fare": maximum_fare,
                "included_distance_km": puv_rates["included_distance_km"],
                "chargeable_distance_km": succeeding_distance,
                "per_km_rate": puv_rates["per_km_rate"],
                "extra_charge": succeeding_charge,
                "raw_fare": minimum_fare,
                "discount_percent": 0,
                "discount_amount": 0,
                "final_fare": minimum_fare,
                "fare_range": True,
                "note": "Special trip / pakyaw: ₱45.00–₱60.00 for the first 3 km, plus ₱10.00 per succeeding kilometer. Final pricing may vary by agreement with the driver.",
            }
        )

    return success(
        {
            "route_name": route["name"],
            "category": passenger_rates["label"],
            "puv_type": puv_rates["label"],
            "segments": segments,
            "has_estimated_segments": any(
                segment["distance_source"] == "estimated" for segment in segments
            ),
            "total_distance_km": total_distance,
            "base_fare": puv_rates["base_fare"],
            "included_distance_km": puv_rates["included_distance_km"],
            "chargeable_distance_km": round(chargeable_distance, 2),
            "per_km_rate": puv_rates["per_km_rate"],
            "extra_charge": round(extra_charge, 2),
            "raw_fare": round(raw_fare, 2),
            "discount_percent": passenger_rates["discount_percent"],
            "discount_amount": round(raw_fare - final_fare, 2),
            "final_fare": round(final_fare, 2),
            "note": FARE_NOTE,
        }
    )
