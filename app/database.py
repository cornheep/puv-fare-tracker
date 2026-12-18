import os
import sqlite3

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATABASE_PATH = os.environ.get(
    "DATABASE_PATH", os.path.join(BASE_DIR, "instance", "puv_fare_tracker.db")
)

SCHEMA = """
CREATE TABLE IF NOT EXISTS stops (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS connections (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    stop_a_id   INTEGER NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
    stop_b_id   INTEGER NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
    distance_km REAL NOT NULL CHECK (distance_km > 0),
    distance_source TEXT NOT NULL DEFAULT 'manual' CHECK (distance_source IN ('manual', 'estimated')),
    CHECK (stop_a_id < stop_b_id),
    UNIQUE (stop_a_id, stop_b_id)
);

CREATE TABLE IF NOT EXISTS routes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    puv_types   TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS route_stops (
    route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
    stop_id  INTEGER NOT NULL REFERENCES stops(id) ON DELETE RESTRICT,
    position INTEGER NOT NULL CHECK (position >= 1),
    PRIMARY KEY (route_id, position),
    UNIQUE (route_id, stop_id)
);
"""

DROP_ALL = """
DROP TABLE IF EXISTS route_stops;
DROP TABLE IF EXISTS routes;
DROP TABLE IF EXISTS connections;
DROP TABLE IF EXISTS stops;
"""

# Sample data only. Names and distances are made up for demonstration.
SAMPLE_STOPS = [
    (1, "Santa Maria Terminal", "Sample starting terminal"),
    (2, "Poblacion", "Sample town center stop"),
    (3, "Market Area", "Sample market stop"),
    (4, "Town Plaza", "Sample plaza stop"),
    (5, "Highway Junction", "Sample junction stop"),
    (6, "School Gate", "Sample school stop"),
]

# Stored once per pair; normalize_connection_ids() puts the smaller ID first
SAMPLE_CONNECTIONS = [
    (1, 2, 2.5),
    (2, 3, 1.2),
    (3, 4, 1.8),
    (1, 5, 3.0),
    (5, 6, 2.2),
]

SAMPLE_ROUTES = [
    (1, "Terminal to Town Plaza", "Sample route"),
    (2, "Terminal to School Gate", "Sample route"),
]

SAMPLE_ROUTE_STOPS = [
    (1, 1, 1),
    (1, 2, 2),
    (1, 3, 3),
    (1, 4, 4),
    (2, 1, 1),
    (2, 5, 2),
    (2, 6, 3),
]


def normalize_connection_ids(stop_a_id, stop_b_id):
    if stop_a_id == stop_b_id:
        raise ValueError("A stop cannot be connected to itself.")
    return (min(stop_a_id, stop_b_id), max(stop_a_id, stop_b_id))


def get_connection():
    directory = os.path.dirname(DATABASE_PATH)
    if directory:
        os.makedirs(directory, exist_ok=True)
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    routes_table = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='routes'"
    ).fetchone()
    if routes_table:
        route_columns = {row["name"] for row in conn.execute("PRAGMA table_info(routes)")}
        if "puv_types" not in route_columns:
            conn.execute("ALTER TABLE routes ADD COLUMN puv_types TEXT NOT NULL DEFAULT ''")
            conn.commit()
    connections_table = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='connections'"
    ).fetchone()
    if connections_table:
        connection_columns = {row["name"] for row in conn.execute("PRAGMA table_info(connections)")}
        if "distance_source" not in connection_columns:
            conn.execute(
                "ALTER TABLE connections ADD COLUMN distance_source TEXT NOT NULL DEFAULT 'manual'"
            )
            conn.commit()
    return conn


def seed_sample_data(conn):
    connections = [
        (*normalize_connection_ids(a, b), distance)
        for a, b, distance in SAMPLE_CONNECTIONS
    ]
    with conn:
        conn.executemany(
            "INSERT INTO stops (id, name, description) VALUES (?, ?, ?)", SAMPLE_STOPS
        )
        conn.executemany(
            "INSERT INTO connections (stop_a_id, stop_b_id, distance_km) VALUES (?, ?, ?)",
            connections,
        )
        conn.executemany(
            "INSERT INTO routes (id, name, description) VALUES (?, ?, ?)", SAMPLE_ROUTES
        )
        conn.executemany(
            "INSERT INTO route_stops (route_id, stop_id, position) VALUES (?, ?, ?)",
            SAMPLE_ROUTE_STOPS,
        )


def init_db(reset=False):
    conn = get_connection()
    try:
        if reset:
            conn.executescript(DROP_ALL)
        conn.executescript(SCHEMA)
        stop_count = conn.execute("SELECT COUNT(*) FROM stops").fetchone()[0]
        route_count = conn.execute("SELECT COUNT(*) FROM routes").fetchone()[0]
        if stop_count == 0 and route_count == 0:
            seed_sample_data(conn)
    finally:
        conn.close()
