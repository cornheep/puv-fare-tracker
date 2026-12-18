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
    (1, "Bagbaguin", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553184; coordinates 14.8173505, 120.9581454. https://www.openstreetmap.org/relation/19553184"),
    (2, "Balasing", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553185; coordinates 14.8498016, 121.0027045. https://www.openstreetmap.org/relation/19553185"),
    (3, "Buenavista", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553186; coordinates 14.7963649, 120.9818568. https://www.openstreetmap.org/relation/19553186"),
    (4, "Bulac", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553187; coordinates 14.8380640, 121.0226107. https://www.openstreetmap.org/relation/19553187"),
    (5, "Camangyanan", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553188; coordinates 14.7973296, 120.9710725. https://www.openstreetmap.org/relation/19553188"),
    (6, "Catmon", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553189; coordinates 14.8295782, 121.0040617. https://www.openstreetmap.org/relation/19553189"),
    (7, "Cay Pombo", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553190; coordinates 14.8524993, 120.9774665. https://www.openstreetmap.org/relation/19553190"),
    (8, "Caysio", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553191; coordinates 14.8441730, 120.9683495. https://www.openstreetmap.org/relation/19553191"),
    (9, "Guyong", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553192; coordinates 14.8364400, 120.9766353. https://www.openstreetmap.org/relation/19553192"),
    (10, "Lalakhan", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19553193; coordinates 14.8148813, 120.9465122. https://www.openstreetmap.org/relation/19553193"),
    (11, "Mag-asawang Sapa", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556048; coordinates 14.8786226, 120.9831019. https://www.openstreetmap.org/relation/19556048"),
    (12, "Mahabang Parang", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556049; coordinates 14.7903755, 120.9624556. https://www.openstreetmap.org/relation/19556049"),
    (13, "Manggahan", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19532883; coordinates 14.8521005, 120.9569825. https://www.openstreetmap.org/relation/19532883"),
    (14, "Parada", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556050; coordinates 14.8108268, 120.9855753. https://www.openstreetmap.org/relation/19556050"),
    (15, "Poblacion", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556051; coordinates 14.8197695, 120.9625961. https://www.openstreetmap.org/relation/19556051"),
    (16, "Pulong Buhangin", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556052; coordinates 14.8649744, 120.9956390. https://www.openstreetmap.org/relation/19556052"),
    (17, "San Gabriel", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556053; coordinates 14.8055871, 120.9588584. https://www.openstreetmap.org/relation/19556053"),
    (18, "San Jose Patag", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556054; coordinates 14.8263371, 120.9808069. https://www.openstreetmap.org/relation/19556054"),
    (19, "San Vicente", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556055; coordinates 14.8069734, 121.0038564. https://www.openstreetmap.org/relation/19556055"),
    (20, "Santa Clara", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556056; coordinates 14.8226998, 120.9505514. https://www.openstreetmap.org/relation/19556056"),
    (21, "Santa Cruz", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556057; coordinates 14.8416544, 120.9565771. https://www.openstreetmap.org/relation/19556057"),
    (22, "Silangan", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556058; coordinates 14.8871232, 120.9876112. https://www.openstreetmap.org/relation/19556058"),
    (23, "Tabing Bakod", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556059; coordinates 14.8016547, 120.9539822. https://www.openstreetmap.org/relation/19556059"),
    (24, "Tumana", "Mapped Santa Maria barangay boundary; not a verified transit stop. OSM relation 19556060; coordinates 14.8124717, 120.9730783. https://www.openstreetmap.org/relation/19556060"),

    (25, "Santa Maria Public Transport Terminal", "Mapped terminal location. OSM way 817956074; coordinates 14.8175882, 120.9593310. https://www.openstreetmap.org/way/817956074"),
    (26, "Santa Maria Municipal Hall", "Mapped landmark; not a verified transit stop. OSM way 164587055; coordinates 14.8193338, 120.9604211. https://www.openstreetmap.org/way/164587055"),
    (27, "Santa Maria Public Market", "Mapped landmark; not a verified transit stop. OSM way 164581940; coordinates 14.8220331, 120.9602729. https://www.openstreetmap.org/way/164581940"),
    (28, "Minor Basilica of the Immaculate Conception", "Mapped landmark; not a verified transit stop. OSM way 353774422; coordinates 14.8194606, 120.9633226. https://www.openstreetmap.org/way/353774422"),
    (29, "Santa Maria Water District", "Mapped government utility office; not a verified transit stop. OSM node 5087935835; coordinates 14.8194446, 120.9619879. https://www.openstreetmap.org/node/5087935835"),
    (30, "Santa Maria Fire Station", "Mapped fire station; not a verified transit stop. OSM node 875797594; coordinates 14.8193586, 120.9617890. https://www.openstreetmap.org/node/875797594"),
    (31, "Puregold Santa Maria", "Mapped supermarket; not a verified transit stop. OSM node 10298130752; coordinates 14.8132676, 120.9492330. https://www.openstreetmap.org/node/10298130752"),
    (32, "Bagbaguin Elementary School", "Mapped school; not a verified transit stop. OSM way 164585108; coordinates 14.8189112, 120.9557415. https://www.openstreetmap.org/way/164585108"),
    (33, "Fortunato F. Halili National Agricultural School", "Mapped school; not a verified transit stop. OSM way 915391675; coordinates 14.8345137, 120.9788411. https://www.openstreetmap.org/way/915391675"),
    (34, "Caypombo National Agricultural School Annex", "Mapped school annex; not a verified transit stop. OSM way 788770101; coordinates 14.8516949, 120.9793768. https://www.openstreetmap.org/way/788770101"),
    (35, "Pulong Buhangin National High School", "Mapped school; not a verified transit stop. OSM way 678581271; coordinates 14.8640650, 120.9975514. https://www.openstreetmap.org/way/678581271"),
    (36, "Parada Elementary School", "Mapped school; not a verified transit stop. OSM way 788765127; coordinates 14.8102465, 120.9866216. https://www.openstreetmap.org/way/788765127"),
    (37, "Jose Juan Serapio Elementary School", "Mapped school; not a verified transit stop. OSM relation 21494149; coordinates 14.8291818, 121.0016465. https://www.openstreetmap.org/relation/21494149"),

    (38, "Norzagaray Rotonda", "Mapped bus stop. OSM node 14028548363; coordinates 14.9053682, 121.0383657."),
    (39, "Partida", "Mapped bus stop. OSM node 14028548378; coordinates 14.8932004, 121.0233562."),
    (40, "Pulong Yantok", "Mapped bus stop. OSM node 14042158915; coordinates 14.8887679, 121.0176945."),
    (41, "Garden Village", "Mapped bus stop. OSM node 14028548372; coordinates 14.8763491, 121.0092223."),
    (42, "City Land Subdivision", "Mapped bus stop. OSM node 14028548370; coordinates 14.8703329, 121.0018502."),
    (43, "Pulong Buhangin Bus Stop", "Mapped bus stop. OSM node 14028548366; coordinates 14.8653847, 120.9954900."),
    (44, "Camella Santa Maria", "Mapped bus stop. OSM node 14028548364; coordinates 14.8594939, 120.9901484."),
    (45, "Caypombo Bus Stop", "Mapped bus stop. OSM node 10298155425; coordinates 14.8472999, 120.9806938."),
    (46, "Guyong Bus Stop", "Mapped bus stop. OSM node 7535900420; coordinates 14.8363027, 120.9759656."),
    (47, "Crossing Caysio", "Mapped bus stop. OSM node 10298155438; coordinates 14.8304792, 120.9631668."),
    (48, "Crossing Santa Clara", "Mapped bus stop. OSM node 7535900422; coordinates 14.8225712, 120.9532792."),
    (49, "Crossing Bagbaguin", "Mapped bus stop. OSM node 7535900423; coordinates 14.8137404, 120.9487438."),
    (50, "Bocaue Exit", "Mapped bus stop. OSM node 7535900426; coordinates 14.8074022, 120.9403612."),
)

ROUTE_STOP_IDS = tuple(range(38, 51))
OSM_ROUTE_URLS = {
    "route_9": "https://www.openstreetmap.org/relation/11116999",
    "route_8": "https://www.openstreetmap.org/relation/15019318",
}

# OpenStreetMap-mapped municipal/city government landmarks across Bulacan.
# These are real place locations, not verified PUV stop locations or official
# transport terminals. OSM way/node IDs are included in the descriptions.
BULACAN_STOPS = (
    (51, "Norzagaray Town Hall", "Mapped town hall; not a verified transit stop. OSM way 118250854; coordinates 14.9049657, 121.0423280. https://www.openstreetmap.org/way/118250854"),
    (52, "Angat Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM node 1573518547; coordinates 14.9279194, 121.0285324. https://www.openstreetmap.org/node/1573518547"),
    (53, "Doña Remedios Trinidad Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 184706603; coordinates 14.9706795, 121.0645987. https://www.openstreetmap.org/way/184706603"),
    (54, "San Ildefonso Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 120904479; coordinates 15.0780438, 120.9426781. https://www.openstreetmap.org/way/120904479"),
    (55, "San Rafael Town Hall", "Mapped town hall; not a verified transit stop. OSM way 162818587; coordinates 14.9828622, 120.9277849. https://www.openstreetmap.org/way/162818587"),
    (56, "San Miguel Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 317309958; coordinates 15.1404135, 120.9773919. https://www.openstreetmap.org/way/317309958"),
    (57, "Bustos Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 316341741; coordinates 14.9536887, 120.9188861. https://www.openstreetmap.org/way/316341741"),
    (58, "Baliwag City Hall Annex", "Mapped city hall annex; not a verified transit stop. OSM way 1419490803; coordinates 14.9595606, 120.8996219. https://www.openstreetmap.org/way/1419490803"),
    (59, "Pulilan Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 161060638; coordinates 14.9013042, 120.8490623. https://www.openstreetmap.org/way/161060638"),
    (60, "Plaridel Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 300726854; coordinates 14.8868791, 120.8599798. https://www.openstreetmap.org/way/300726854"),
    (61, "Bulakan Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 123742515; coordinates 14.7941820, 120.8787166. https://www.openstreetmap.org/way/123742515"),
    (62, "Calumpit Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 150914460; coordinates 14.9139647, 120.7647515. https://www.openstreetmap.org/way/150914460"),
    (63, "Hagonoy Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 131167211; coordinates 14.8360487, 120.7341346. https://www.openstreetmap.org/way/131167211"),
    (64, "Paombong Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 301004675; coordinates 14.8360784, 120.7880877. https://www.openstreetmap.org/way/301004675"),
    (65, "Malolos City Hall", "Mapped city hall; not a verified transit stop. OSM way 944298506; coordinates 14.8608804, 120.8101744. https://www.openstreetmap.org/way/944298506"),
    (66, "Guiguinto Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 301182307; coordinates 14.8274919, 120.8789287. https://www.openstreetmap.org/way/301182307"),
    (67, "Balagtas Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 1209626640; coordinates 14.8202066, 120.9015585. https://www.openstreetmap.org/way/1209626640"),
    (68, "Bocaue Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 303432155; coordinates 14.7938766, 120.9429744. https://www.openstreetmap.org/way/303432155"),
    (69, "Pandi Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 330451275; coordinates 14.8655378, 120.9582854. https://www.openstreetmap.org/way/330451275"),
    (70, "Marilao Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM way 597412998; coordinates 14.7740955, 120.9591688. https://www.openstreetmap.org/way/597412998"),
    (71, "Meycauayan City Hall", "Mapped city hall; not a verified transit stop. OSM way 164559021; coordinates 14.7749080, 120.9986284. https://www.openstreetmap.org/way/164559021"),
    (72, "Obando Municipal Hall", "Mapped municipal hall; not a verified transit stop. OSM node 5150923312; coordinates 14.7113802, 120.9355373. https://www.openstreetmap.org/node/5150923312"),
    (73, "San Jose del Monte City Hall", "Mapped city hall; not a verified transit stop. OSM way 672810521; coordinates 14.8103246, 121.0477906. https://www.openstreetmap.org/way/672810521"),
)

REAL_STOPS = SANTA_MARIA_STOPS + BULACAN_STOPS
BULACAN_ROUTE_STOP_IDS = tuple(range(51, 74))


def coordinates_from_description(description):
    match = re.search(
        r"coordinates (-?[0-9]+\.[0-9]+), (-?[0-9]+\.[0-9]+)", description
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


def estimated_connections(stop_ids=None):
    stop_ids = ROUTE_STOP_IDS if stop_ids is None else tuple(stop_ids)
    stops_by_id = {stop[0]: stop for stop in REAL_STOPS}
    return tuple(
        (
            min(first_stop_id, second_stop_id),
            max(first_stop_id, second_stop_id),
            estimated_distance_km(
                stops_by_id[first_stop_id], stops_by_id[second_stop_id]
            ),
        )
        for first_stop_id, second_stop_id in zip(stop_ids, stop_ids[1:])
    )


def estimated_connection_rows(route_ids=None):
    """Build unique estimated connections for selected route sequences."""
    unique_connections = {}
    selected_route_ids = (
        ESTIMATED_ROUTE_SEQUENCES if route_ids is None else route_ids
    )
    for route_id in selected_route_ids:
        stop_ids = ESTIMATED_ROUTE_SEQUENCES[route_id]
        for stop_a_id, stop_b_id, distance_km in estimated_connections(stop_ids):
            unique_connections[(stop_a_id, stop_b_id)] = distance_km
    return tuple(
        (stop_a_id, stop_b_id, distance_km)
        for (stop_a_id, stop_b_id), distance_km in sorted(unique_connections.items())
    )


ESTIMATED_ROUTE_SEQUENCES = {
    1: ROUTE_STOP_IDS,
    2: ROUTE_STOP_IDS,
    3: (51, 52, 53, 54, 55, 57, 58, 59),
    4: (73, 69, 68, 70, 71, 72, 67, 66, 65),
    5: (65, 64, 63, 62, 61, 60, 59, 58, 57),
    6: (25, 15, 26, 27, 28, 29, 30, 31, 32, 1, 10, 49, 23, 17, 14, 24, 12, 3, 5, 13, 20, 48),
    7: (25, 15, 18, 8, 7, 45, 9, 46, 16, 43, 2, 11, 22, 19, 6, 4, 21),
    8: (25, 31, 26, 27, 28, 29, 30, 32, 33, 34, 35, 36, 37),
}

MINIMAL_ROUTE_IDS = (1, 2, 6, 7, 8)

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
    (
        3,
        "Bulacan North-Central Corridor (estimated)",
        "Estimated sequence between mapped municipal/city halls. Distances use "
        "straight-line distance x 1.25 and are not official PUV routes or mileage.",
    ),
    (
        4,
        "Bulacan NLEX Corridor (estimated)",
        "Estimated sequence linking mapped halls along the southern/eastern "
        "Bulacan corridor. Distances are approximate, not official route data.",
    ),
    (
        5,
        "Bulacan Southwest Corridor (estimated)",
        "Estimated sequence between mapped southwestern Bulacan halls. Distances "
        "are approximate and are not official fares or measured route mileage.",
    ),
    (
        6,
        "Santa Maria Western and South-Central (estimated)",
        "Estimated local sequence across mapped Santa Maria barangays and landmarks. "
        "Distances are straight-line-derived approximations, not official PUV routes, "
        "measured mileage, or fares.",
    ),
    (
        7,
        "Santa Maria East-North Corridor (estimated)",
        "Estimated sequence across eastern and northern Santa Maria mapped places. "
        "Distances are straight-line-derived approximations, not official PUV routes "
        "or fares.",
    ),
    (
        8,
        "Santa Maria Civic and School Corridor (estimated)",
        "Estimated sequence linking mapped Santa Maria civic places and schools. "
        "It is not a verified school route and distances are approximate.",
    ),
)

ESTIMATED_ROUTE_STOPS = tuple(
    (route_id, stop_id, position)
    for route_id, stop_ids in ESTIMATED_ROUTE_SEQUENCES.items()
    for position, stop_id in enumerate(stop_ids, start=1)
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
    if dataset not in {"real", "estimate", "minimal"}:
        raise ValueError("dataset must be 'real', 'estimate', or 'minimal'.")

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
                REAL_STOPS,
            )
            if dataset in {"estimate", "minimal"}:
                route_ids = (
                    tuple(ESTIMATED_ROUTE_SEQUENCES)
                    if dataset == "estimate"
                    else MINIMAL_ROUTE_IDS
                )
                connection.executemany(
                    "INSERT INTO connections "
                    "(stop_a_id, stop_b_id, distance_km, distance_source) "
                    "VALUES (?, ?, ?, 'estimated')",
                    estimated_connection_rows(route_ids),
                )
                connection.executemany(
                    "INSERT INTO routes (id, name, description) VALUES (?, ?, ?)",
                    (route for route in ESTIMATED_ROUTES if route[0] in route_ids),
                )
                connection.executemany(
                    "INSERT INTO route_stops (route_id, stop_id, position) "
                    "VALUES (?, ?, ?)",
                    (row for row in ESTIMATED_ROUTE_STOPS if row[0] in route_ids),
                )
    finally:
        connection.close()

    return database_path


def prompt_for_dataset():
    print("Choose a dataset:")
    print("1. Real mapped Bulacan places/stops only; no connections or routes")
    print("2. Estimate all Route 8/9, Santa Maria, and Bulacan corridors")
    print("3. Minimal coordinate routes: Route 8/9 and Santa Maria corridors")
    while True:
        choice = input("Enter 1, 2, or 3 [1]: ").strip().lower()
        if choice in {"", "1", "real"}:
            return "real"
        if choice in {"2", "estimate"}:
            return "estimate"
        if choice in {"3", "minimal"}:
            return "minimal"
        print("Please enter 1 for real, 2 for estimate, or 3 for minimal data.")


def main():
    parser = argparse.ArgumentParser(
        description="Back up and reset the database with mapped Santa Maria "
        "and Bulacan places or estimated route data."
    )
    parser.add_argument(
        "--dataset",
        choices=("real", "estimate", "minimal"),
        default=None,
        help="real mapped stops only, or mapped routes with estimated distances "
        "(prompted when omitted); minimal keeps Route 8/9 and Santa Maria corridors",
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
        data_summary = "mapped Santa Maria and Bulacan places/stops; no connections or routes"
    elif dataset == "estimate":
        data_summary = (
            "mapped OSM Route 8/9 Bulacan segments, estimated Santa Maria local "
            "corridors, and estimated Bulacan corridors with straight-line-derived distances"
        )
    else:
        data_summary = (
            "all mapped places with Route 8/9 Bulacan segments and Santa Maria local "
            "corridors using coordinate-derived distances"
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
    print(f"Inserted {len(REAL_STOPS)} mapped places/stops with IDs 1-{len(REAL_STOPS)}.")
    if dataset == "estimate":
        print("Inserted 8 route sequences: 2 mapped OSM segments, 3 Bulacan corridors, and 3 Santa Maria local corridors.")
        print("All corridor distances are approximate; fares are not included and routes are not official.")
    elif dataset == "minimal":
        print("Inserted 5 route sequences: 2 mapped OSM segments and 3 Santa Maria local corridors.")
        print("Distances use coordinate estimates (straight-line distance x 1.25); routes are approximate, not official.")
    else:
        print("Connections and routes are empty in real mode; no distances are inferred.")
    print("OpenStreetMap contributors, ODbL 1.0: https://www.openstreetmap.org/copyright")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
