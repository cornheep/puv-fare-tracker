"""Reset the database with real mapped places or estimated public-route data.

OpenStreetMap route relations 11116999 (Route 9: Angat-Monumento) and 15019318
(Route 8: Angat-Divisoria) list the shared Bulacan platform sequence seeded in
estimate mode. Their source:ref points to LTFRB Memorandum Circular 2020-019.
The route segment distances in estimate mode are approximations, not official
measured mileage or fare data. Place data was checked on 2026-12-01.

OpenStreetMap data is available under the ODbL 1.0:
https://www.openstreetmap.org/copyright
"""

import argparse
import math
import re
import sqlite3
from datetime import datetime
from pathlib import Path

from app import database


SANTA_MARIA_STOPS = (
    (
        1,
        "Santa Maria Public Transport Terminal",
        "Mapped terminal location. OSM way 817956074; "
        "coordinates 14.8175882, 120.9593310. "
        "https://www.openstreetmap.org/way/817956074",
    ),
    (
        2,
        "Santa Maria Municipal Hall",
        "Mapped landmark; not a verified transit stop. OSM way 164587055; "
        "coordinates 14.8193338, 120.9604211. "
        "https://www.openstreetmap.org/way/164587055",
    ),
    (
        3,
        "Santa Maria Public Market",
        "Mapped landmark; not a verified transit stop. OSM way 164581940; "
        "coordinates 14.8220331, 120.9602729. "
        "https://www.openstreetmap.org/way/164581940",
    ),
    (
        4,
        "Minor Basilica of the Immaculate Conception",
        "Mapped landmark; not a verified transit stop. OSM way 353774422; "
        "coordinates 14.8194606, 120.9633226. "
        "https://www.openstreetmap.org/way/353774422",
    ),
    (5, "Norzagaray Rotonda", "Mapped bus stop. OSM node 14028548363; coordinates 14.9053682, 121.0383657."),
    (6, "Partida", "Mapped bus stop. OSM node 14028548378; coordinates 14.8932004, 121.0233562."),
    (7, "Pulong Yantok", "Mapped bus stop. OSM node 14042158915; coordinates 14.8887679, 121.0176945."),
    (8, "Garden Village", "Mapped bus stop. OSM node 14028548372; coordinates 14.8763491, 121.0092223."),
    (9, "City Land Subdivision", "Mapped bus stop. OSM node 14028548370; coordinates 14.8703329, 121.0018502."),
    (10, "Pulong Buhangin", "Mapped bus stop. OSM node 14028548366; coordinates 14.8653847, 120.9954900."),
    (11, "Camella Santa Maria", "Mapped bus stop. OSM node 14028548364; coordinates 14.8594939, 120.9901484."),
    (12, "Caypombo", "Mapped bus stop. OSM node 10298155425; coordinates 14.8472999, 120.9806938."),
    (13, "Guyong", "Mapped bus stop. OSM node 7535900420; coordinates 14.8363027, 120.9759656."),
    (14, "Crossing Caysio", "Mapped bus stop. OSM node 10298155438; coordinates 14.8304792, 120.9631668."),
    (15, "Crossing Santa Clara", "Mapped bus stop. OSM node 7535900422; coordinates 14.8225712, 120.9532792."),
    (16, "Crossing Bagbaguin", "Mapped bus stop. OSM node 7535900423; coordinates 14.8137404, 120.9487438."),
    (17, "Bocaue Exit", "Mapped bus stop. OSM node 7535900426; coordinates 14.8074022, 120.9403612."),
)

ROUTE_STOP_IDS = tuple(range(5, 18))
OSM_ROUTE_URLS = {
    "route_9": "https://www.openstreetmap.org/relation/11116999",
    "route_8": "https://www.openstreetmap.org/relation/15019318",
}


def coordinates_from_description(description):
    match = re.search(
        r"coordinates ([0-9]+\.[0-9]+), ([0-9]+\.[0-9]+)", description
    )
    if match is None:
        return None
    return float(match.group(1)), float(match.group(2))


def estimated_distance_km(first_stop, second_stop):
    """Estimate road distance as 1.25 times the stops' straight-line distance."""
    first_coordinates = coordinates_from_description(first_stop[2])
    second_coordinates = coordinates_from_description(second_stop[2])
    if first_coordinates is None or second_coordinates is None:
        raise ValueError("Every estimated-route stop needs mapped coordinates.")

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


def estimated_connections():
    stops_by_id = {stop[0]: stop for stop in SANTA_MARIA_STOPS}
    return tuple(
        (
            first_stop_id,
            second_stop_id,
            estimated_distance_km(
                stops_by_id[first_stop_id], stops_by_id[second_stop_id]
            ),
        )
        for first_stop_id, second_stop_id in zip(ROUTE_STOP_IDS, ROUTE_STOP_IDS[1:])
    )


ESTIMATED_ROUTES = (
    (
        1,
        "Route 9: Angat-Monumento (Bulacan segment)",
        "Mapped OSM route relation 11116999; this is its listed Bulacan stop "
        "segment, not the complete route. Segment distances are estimates "
        "(straight-line distance x 1.25), not official mileage. "
        "Source: " + OSM_ROUTE_URLS["route_9"],
    ),
    (
        2,
        "Route 8: Angat-Divisoria (Bulacan segment)",
        "Mapped OSM route relation 15019318; this is its listed Bulacan stop "
        "segment, not the complete route. Segment distances are estimates "
        "(straight-line distance x 1.25), not official mileage. "
        "Source: " + OSM_ROUTE_URLS["route_8"],
    ),
)

ESTIMATED_ROUTE_STOPS = tuple(
    (route_id, stop_id, position)
    for route_id in (1, 2)
    for position, stop_id in enumerate(ROUTE_STOP_IDS, start=1)
)


def backup_database(database_path):
    """Create a consistent SQLite backup beside the database, if it exists."""
    if not database_path.exists():
        return None

    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup_path = database_path.with_name(
        f"{database_path.stem}.backup-{timestamp}{database_path.suffix}"
    )
    suffix = 1
    while backup_path.exists():
        backup_path = database_path.with_name(
            f"{database_path.stem}.backup-{timestamp}-{suffix}{database_path.suffix}"
        )
        suffix += 1

    with sqlite3.connect(database_path) as source:
        with sqlite3.connect(backup_path) as destination:
            source.backup(destination)
    return backup_path


def reset_database(database_path, dataset="real"):
    """Replace existing rows with the selected dataset and reset its IDs."""
    if dataset not in {"real", "estimate"}:
        raise ValueError("dataset must be 'real' or 'estimate'.")

    database_path = Path(database_path).expanduser().resolve()
    database_path.parent.mkdir(parents=True, exist_ok=True)
    database.DATABASE_PATH = str(database_path)

    connection = database.get_connection()
    try:
        connection.executescript(database.SCHEMA)
        with connection:
            connection.execute("DELETE FROM route_stops")
            connection.execute("DELETE FROM routes")
            connection.execute("DELETE FROM connections")
            connection.execute("DELETE FROM stops")
            connection.execute(
                "DELETE FROM sqlite_sequence "
                "WHERE name IN ('stops', 'connections', 'routes')"
            )
            connection.executemany(
                "INSERT INTO stops (id, name, description) VALUES (?, ?, ?)",
                SANTA_MARIA_STOPS,
            )
            if dataset == "estimate":
                connection.executemany(
                    "INSERT INTO connections (stop_a_id, stop_b_id, distance_km) "
                    "VALUES (?, ?, ?)",
                    estimated_connections(),
                )
                connection.executemany(
                    "INSERT INTO routes (id, name, description) VALUES (?, ?, ?)",
                    ESTIMATED_ROUTES,
                )
                connection.executemany(
                    "INSERT INTO route_stops (route_id, stop_id, position) "
                    "VALUES (?, ?, ?)",
                    ESTIMATED_ROUTE_STOPS,
                )
    finally:
        connection.close()

    return database_path


def prompt_for_dataset():
    print("Choose a dataset:")
    print("1. Real mapped stops only; no connections or routes")
    print("2. Estimate Route 8 and Route 9 segments with estimated distances")
    while True:
        choice = input("Enter 1 or 2 [1]: ").strip().lower()
        if choice in {"", "1", "real"}:
            return "real"
        if choice in {"2", "estimate"}:
            return "estimate"
        print("Please enter 1 for real data or 2 for estimate data.")


def main():
    parser = argparse.ArgumentParser(
        description="Back up and reset the database with mapped Santa Maria "
        "places or estimated public-route data."
    )
    parser.add_argument(
        "--dataset",
        choices=("real", "estimate"),
        default=None,
        help="real mapped stops only, or mapped routes with estimated distances "
        "(prompted when omitted)",
    )
    parser.add_argument(
        "--database",
        default=database.DATABASE_PATH,
        help="database file to reset (default: DATABASE_PATH or the app default)",
    )
    args = parser.parse_args()
    dataset = args.dataset or prompt_for_dataset()

    database_path = Path(args.database).expanduser().resolve()
    if dataset == "real":
        data_summary = "mapped places/stops only; no connections or routes"
    else:
        data_summary = (
            "mapped Route 8 and Route 9 Bulacan stop sequences with estimated "
            "connection distances"
        )
    print(f"Database to reset: {database_path}")
    print(f"Selected dataset: {dataset} ({data_summary})")
    if input("This replaces all stops, connections, and routes. Continue? [y/N] ").strip().lower() not in {"y", "yes"}:
        print("Reset cancelled.")
        return 1

    backup_path = backup_database(database_path)
    reset_database(database_path, dataset)

    if backup_path is not None:
        print(f"Backup created: {backup_path}")
    print(f"Inserted {len(SANTA_MARIA_STOPS)} mapped stops with IDs 1-{len(SANTA_MARIA_STOPS)}.")
    if dataset == "estimate":
        print("Inserted 2 mapped route segments and estimated distances for the Bulacan corridor.")
        print("Routes are partial segments; distances are approximate and fares are not included.")
    else:
        print("Connections and routes are empty in real mode; no distances are inferred.")
    print("OpenStreetMap contributors, ODbL 1.0: https://www.openstreetmap.org/copyright")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
