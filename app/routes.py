import math
import sqlite3

from flask import Blueprint, jsonify, render_template, request

from app.database import get_connection, normalize_connection_ids
from app.structures import Graph, LinkedList, Stack

api = Blueprint("api", __name__, url_prefix="/api")
pages = Blueprint("pages", __name__)

stops_by_id = {}
routes_by_id = {}
graph = Graph()
undo_stack = Stack()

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


def load_structures():
    stops_by_id.clear()
    routes_by_id.clear()
    graph.clear()
    undo_stack.clear()

    conn = get_connection()
    try:
        for row in conn.execute("SELECT id, name, description FROM stops ORDER BY id"):
            stops_by_id[row["id"]] = dict(row)
            graph.add_vertex(row["id"])

        for row in conn.execute("SELECT stop_a_id, stop_b_id, distance_km FROM connections"):
            graph.add_edge(row["stop_a_id"], row["stop_b_id"], row["distance_km"])

        for row in conn.execute("SELECT id, name, description FROM routes ORDER BY id"):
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
    return {**stop, "connection_count": len(graph.neighbors(stop["id"]))}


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


def read_route_fields():
    payload = get_json_object()

    name = payload.get("name")
    description = payload.get("description", "")
    stop_ids = payload.get("stop_ids")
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
    return name, description, stop_ids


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
    return {
        "id": route["id"],
        "name": route["name"],
        "description": route["description"],
        "stop_ids": stop_ids,
        "stops": [{"id": stop_id, "name": stops_by_id[stop_id]["name"]} for stop_id in stop_ids],
        "unconnected_pairs": find_unconnected_pairs(route),
    }


def route_snapshot(route):
    return {
        "id": route["id"],
        "name": route["name"],
        "description": route["description"],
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
            "SELECT id, stop_a_id, stop_b_id, distance_km FROM connections WHERE id = ?",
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
    undo_stack.push({"action": "add_stop", "stop": dict(stop)})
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

    undo_stack.push({"action": "edit_stop", "before": dict(stop)})
    stop["name"] = name
    stop["description"] = description
    return success(stop_view(stop), "Stop updated.")


@api.route("/stops/<int:stop_id>", methods=["DELETE"])
def delete_stop(stop_id):
    stop = stops_by_id.get(stop_id)
    if stop is None:
        return error("Stop not found.", 404)

    affected_routes = [
        route_snapshot(route)
        for route in routes_by_id.values()
        if route["stops"].contains(stop_id)
    ]
    for route in affected_routes:
        if len(route["stop_ids"]) <= 2:
            return error(
                f'Deleting this stop would leave the route "{route["name"]}" '
                "with fewer than 2 stops. Edit or delete that route first.",
                409,
            )

    conn = get_connection()
    try:
        with conn:
            rows = conn.execute(
                "SELECT id, stop_a_id, stop_b_id, distance_km FROM connections "
                "WHERE stop_a_id = ? OR stop_b_id = ?",
                (stop_id, stop_id),
            ).fetchall()
            for route in affected_routes:
                remaining_stop_ids = [
                    route_id for route_id in route["stop_ids"] if route_id != stop_id
                ]
                save_route_stops(conn, route["id"], remaining_stop_ids)
            conn.execute("DELETE FROM stops WHERE id = ?", (stop_id,))
    except sqlite3.IntegrityError:
        return error("This stop is still used by a route.", 409)
    finally:
        conn.close()

    graph.remove_vertex(stop_id)
    del stops_by_id[stop_id]
    for route in affected_routes:
        routes_by_id[route["id"]]["stops"] = LinkedList.from_list(
            [route_id for route_id in route["stop_ids"] if route_id != stop_id]
        )
    undo_stack.push(
        {
            "action": "delete_stop",
            "stop": dict(stop),
            "connections": [dict(row) for row in rows],
            "routes": affected_routes,
        }
    )
    return success(message="Stop deleted.")


@api.route("/connections", methods=["GET"])
def list_connections():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id, stop_a_id, stop_b_id, distance_km FROM connections ORDER BY id"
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
    }
    graph.add_edge(stop_a_id, stop_b_id, distance_km)
    undo_stack.push({"action": "add_connection", "connection": dict(connection)})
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
                "UPDATE connections SET distance_km = ? WHERE id = ?",
                (distance_km, connection_id),
            )
    finally:
        conn.close()

    undo_stack.push({"action": "edit_connection", "before": dict(connection)})
    connection["distance_km"] = distance_km
    graph.add_edge(connection["stop_a_id"], connection["stop_b_id"], distance_km)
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
    undo_stack.push({"action": "delete_connection", "connection": dict(connection)})
    return success(message="Connection deleted.")


@api.route("/routes", methods=["GET"])
def list_routes():
    return success([route_view(routes_by_id[route_id]) for route_id in sorted(routes_by_id)])


@api.route("/routes", methods=["POST"])
def create_route():
    try:
        name, description, stop_ids = read_route_fields()
    except ValueError as problem:
        return error(str(problem), 400)

    conn = get_connection()
    try:
        with conn:
            cursor = conn.execute(
                "INSERT INTO routes (name, description) VALUES (?, ?)", (name, description)
            )
            route_id = cursor.lastrowid
            save_route_stops(conn, route_id, stop_ids)
    except sqlite3.IntegrityError:
        return error("A route with that name already exists.", 409)
    finally:
        conn.close()

    route = {
        "id": route_id,
        "name": name,
        "description": description,
        "stops": LinkedList.from_list(stop_ids),
    }
    routes_by_id[route_id] = route
    undo_stack.push({"action": "create_route", "route": route_snapshot(route)})
    return success(route_view(route), "Route created.", 201)


@api.route("/routes/<int:route_id>", methods=["PUT"])
def edit_route(route_id):
    route = routes_by_id.get(route_id)
    if route is None:
        return error("Route not found.", 404)

    try:
        name, description, stop_ids = read_route_fields()
    except ValueError as problem:
        return error(str(problem), 400)

    conn = get_connection()
    try:
        with conn:
            conn.execute(
                "UPDATE routes SET name = ?, description = ? WHERE id = ?",
                (name, description, route_id),
            )
            save_route_stops(conn, route_id, stop_ids)
    except sqlite3.IntegrityError:
        return error("A route with that name already exists.", 409)
    finally:
        conn.close()

    undo_stack.push({"action": "edit_route", "before": route_snapshot(route)})
    route["name"] = name
    route["description"] = description
    route["stops"] = LinkedList.from_list(stop_ids)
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

    undo_stack.push({"action": "delete_route", "route": route_snapshot(route)})
    del routes_by_id[route_id]
    return success(message="Route deleted.")


@api.route("/undo", methods=["POST"])
def undo():
    action = undo_stack.pop()
    if action is None:
        return error("There is no action to undo.", 409)

    action_type = action["action"]
    affected = []
    if action_type.endswith("stop"):
        affected = ["stops", "connections", "routes", "fare"]
    elif action_type.endswith("connection"):
        affected = ["connections", "fare"]
    elif action_type in {"create_route", "edit_route", "delete_route"}:
        affected = ["routes", "fare"]

    conn = None
    try:
        conn = get_connection()
        with conn:
            if action_type == "add_stop":
                stop = action["stop"]
                conn.execute("DELETE FROM stops WHERE id = ?", (stop["id"],))
                description = f'Added stop "{stop["name"]}"'
            elif action_type == "edit_stop":
                stop = action["before"]
                conn.execute(
                    "UPDATE stops SET name = ?, description = ? WHERE id = ?",
                    (stop["name"], stop["description"], stop["id"]),
                )
                description = f'Edited stop "{stop["name"]}"'
            elif action_type == "delete_stop":
                stop = action["stop"]
                conn.execute(
                    "INSERT INTO stops (id, name, description) VALUES (?, ?, ?)",
                    (stop["id"], stop["name"], stop["description"]),
                )
                conn.executemany(
                    "INSERT INTO connections (id, stop_a_id, stop_b_id, distance_km) "
                    "VALUES (?, ?, ?, ?)",
                    [
                        (row["id"], row["stop_a_id"], row["stop_b_id"], row["distance_km"])
                        for row in action["connections"]
                    ],
                )
                for route in action.get("routes", []):
                    save_route_stops(conn, route["id"], route["stop_ids"])
                description = f'Deleted stop "{stop["name"]}"'
            elif action_type == "add_connection":
                connection = action["connection"]
                conn.execute("DELETE FROM connections WHERE id = ?", (connection["id"],))
                description = (
                    f'Added connection #{connection["id"]} '
                    f'between stops #{connection["stop_a_id"]} and #{connection["stop_b_id"]}'
                )
            elif action_type == "edit_connection":
                connection = action["before"]
                conn.execute(
                    "UPDATE connections SET distance_km = ? WHERE id = ?",
                    (connection["distance_km"], connection["id"]),
                )
                description = f'Edited connection #{connection["id"]}'
            elif action_type == "delete_connection":
                connection = action["connection"]
                conn.execute(
                    "INSERT INTO connections (id, stop_a_id, stop_b_id, distance_km) "
                    "VALUES (?, ?, ?, ?)",
                    (
                        connection["id"],
                        connection["stop_a_id"],
                        connection["stop_b_id"],
                        connection["distance_km"],
                    ),
                )
                description = f'Deleted connection #{connection["id"]}'
            elif action_type == "create_route":
                route = action["route"]
                conn.execute("DELETE FROM routes WHERE id = ?", (route["id"],))
                description = f'Created route "{route["name"]}"'
            elif action_type == "edit_route":
                route = action["before"]
                conn.execute(
                    "UPDATE routes SET name = ?, description = ? WHERE id = ?",
                    (route["name"], route["description"], route["id"]),
                )
                save_route_stops(conn, route["id"], route["stop_ids"])
                description = f'Edited route "{route["name"]}"'
            elif action_type == "delete_route":
                route = action["route"]
                conn.execute(
                    "INSERT INTO routes (id, name, description) VALUES (?, ?, ?)",
                    (route["id"], route["name"], route["description"]),
                )
                save_route_stops(conn, route["id"], route["stop_ids"])
                description = f'Deleted route "{route["name"]}"'
            else:
                raise ValueError(f"Unsupported undo action: {action_type}")
    except sqlite3.IntegrityError as problem:
        undo_stack.push(action)
        return error(f"Could not undo this action because of a data conflict: {problem}", 409)
    except (sqlite3.Error, ValueError) as problem:
        undo_stack.push(action)
        return error(f"Could not undo this action: {problem}", 500)
    finally:
        if conn is not None:
            conn.close()

    if action_type == "add_stop":
        stop_id = action["stop"]["id"]
        graph.remove_vertex(stop_id)
        stops_by_id.pop(stop_id, None)
    elif action_type == "edit_stop":
        stops_by_id[action["before"]["id"]].update(
            name=action["before"]["name"], description=action["before"]["description"]
        )
    elif action_type == "delete_stop":
        stop = action["stop"]
        stops_by_id[stop["id"]] = dict(stop)
        graph.add_vertex(stop["id"])
        for connection in action["connections"]:
            graph.add_edge(
                connection["stop_a_id"], connection["stop_b_id"], connection["distance_km"]
            )
        for route in action.get("routes", []):
            routes_by_id[route["id"]]["stops"] = LinkedList.from_list(route["stop_ids"])
    elif action_type in {"add_connection", "delete_connection", "edit_connection"}:
        connection = action.get("connection", action.get("before"))
        if action_type == "add_connection":
            graph.remove_edge(connection["stop_a_id"], connection["stop_b_id"])
        else:
            graph.add_edge(
                connection["stop_a_id"], connection["stop_b_id"], connection["distance_km"]
            )
    elif action_type == "create_route":
        routes_by_id.pop(action["route"]["id"], None)
    elif action_type == "edit_route":
        route = action["before"]
        routes_by_id[route["id"]].update(
            name=route["name"],
            description=route["description"],
            stops=LinkedList.from_list(route["stop_ids"]),
        )
    elif action_type == "delete_route":
        route = action["route"]
        routes_by_id[route["id"]] = {
            "id": route["id"],
            "name": route["name"],
            "description": route["description"],
            "stops": LinkedList.from_list(route["stop_ids"]),
        }

    return success(
        {"action": description, "affected": affected},
        f"Undid: {description}.",
    )


@api.route("/fare/categories", methods=["GET"])
def fare_categories():
    categories = [
        {"key": key, "label": rates["label"], "discount_percent": rates["discount_percent"]}
        for key, rates in FARE_RATES.items()
    ]
    return success({"categories": categories, "note": FARE_NOTE})


@api.route("/fare/calculate", methods=["POST"])
def calculate_fare():
    try:
        payload = get_json_object()
    except ValueError as problem:
        return error(str(problem), 400)

    route_id = payload.get("route_id")
    category_key = payload.get("category")
    if isinstance(route_id, bool) or not isinstance(route_id, int):
        return error("Select a route.", 400)
    if not isinstance(category_key, str) or category_key not in FARE_RATES:
        return error("Select a valid passenger category.", 400)

    route = routes_by_id.get(route_id)
    if route is None:
        return error("Route not found.", 404)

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
                }
            )
        previous = stop_id
    if not segments:
        return error("This route needs at least two stops.", 422)

    rates = FARE_RATES[category_key]
    total_distance = round(sum(segment["distance_km"] for segment in segments), 2)
    chargeable_distance = max(0, total_distance - rates["included_distance_km"])
    extra_charge = chargeable_distance * rates["per_km_rate"]
    raw_fare = rates["base_fare"] + extra_charge
    final_fare = raw_fare * (1 - rates["discount_percent"] / 100)

    return success(
        {
            "route_name": route["name"],
            "category": rates["label"],
            "segments": segments,
            "total_distance_km": total_distance,
            "base_fare": rates["base_fare"],
            "included_distance_km": rates["included_distance_km"],
            "chargeable_distance_km": round(chargeable_distance, 2),
            "per_km_rate": rates["per_km_rate"],
            "extra_charge": round(extra_charge, 2),
            "raw_fare": round(raw_fare, 2),
            "discount_percent": rates["discount_percent"],
            "discount_amount": round(raw_fare - final_fare, 2),
            "final_fare": round(final_fare, 2),
            "note": FARE_NOTE,
        }
    )
