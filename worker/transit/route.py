import array
import csv
import datetime
import heapq
import io
import json
import math
import pathlib
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree
import zipfile

UNREACHABLE = 65535
DETAIL_THREADS = 1
FIRST_SEGMENT_MAX_M = 150
FIRST_SEGMENT_EXITS = 4
EXIT_SEPARATOR = "#exit"
FALLBACK_SEPARATOR = "#fallback"
BARRIER_RAILWAYS = frozenset({"rail", "light_rail", "subway"})
BARRIER_HIGHWAYS = frozenset({"motorway", "motorway_link", "trunk", "trunk_link"})
BARRIER_WATERWAYS = frozenset({"river", "canal"})
MATRIX_ORIGIN_BATCH = 1000
GRID_STEP_DEGREES = 0.002
WALKABLE_BARRIERS = frozenset({"block", "bollard", "planter", "jersey_barrier"})
OPEN_ACCESS = frozenset({"yes", "true", "designated", "permissive", "official", "public", "unknown"})
NO_THROUGH_ACCESS = frozenset(
    {"private", "destination", "customers", "customer", "delivery", "agricultural", "forestry", "resident", "residents"}
)
CLOSED_ACCESS = frozenset(
    {"no", "false", "restricted", "prohibited", "license", "emergency", "dismount", "use_sidepath"}
)
NOT_WALKABLE_HIGHWAYS = frozenset(
    {"motorway", "motorway_link", "construction", "proposed", "abandoned", "raceway", "bus_guideway", "escape"}
)
OPL_ESCAPE = re.compile(r"%([0-9a-fA-F]+)%")
OPL_WAY_NODE = re.compile(r"n(\d+)x(-?[\d.]+)y(-?[\d.]+)")


def read_points(path):
    points = []
    with open(path, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            point = {"id": row["id"], "lng": float(row["lng"]), "lat": float(row["lat"])}
            for extra in ("link_max_m", "radius_m"):
                if row.get(extra):
                    point[extra] = float(row[extra])
            points.append(point)
    return points


def departure_at(date, clock):
    hours, minutes = (int(part) for part in clock.split(":"))
    year, month, day = (int(part) for part in date.split("-"))
    return datetime.datetime(year, month, day, hours, minutes)


def minutes_of(value):
    if value is None:
        return 0.0
    if isinstance(value, datetime.timedelta):
        return value.total_seconds() / 60
    if hasattr(value, "total_seconds"):
        return value.total_seconds() / 60
    number = float(value)
    return 0.0 if math.isnan(number) else number


def is_walk(mode):
    return str(mode).upper().endswith("WALK")


def summarize_itinerary(legs):
    walk = sum(minutes_of(leg["travel_time"]) for leg in legs if is_walk(leg["transport_mode"]))
    transit = [leg for leg in legs if not is_walk(leg["transport_mode"])]
    wait = sum(minutes_of(leg["wait_time"]) for leg in transit)
    ride = sum(minutes_of(leg["travel_time"]) for leg in transit)
    main = max(transit, key=lambda leg: minutes_of(leg["travel_time"]), default=None)
    return {
        "walk_minutes": round(walk, 1),
        "wait_minutes": round(wait, 1),
        "ride_minutes": round(ride, 1),
        "transfers": max(0, len(transit) - 1),
        "route_id": "" if main is None or main.get("route_id") is None else str(main["route_id"]),
        "total": walk + wait + ride,
    }


def best_legs(options):
    candidates = [legs for legs in options if legs]
    return min(candidates, key=lambda legs: summarize_itinerary(legs)["total"], default=None)


def best_itinerary(options):
    legs = best_legs(options)
    return None if legs is None else summarize_itinerary(legs)


def walking_legs(options):
    return best_legs(
        [legs for legs in options if all(is_walk(leg["transport_mode"]) for leg in legs)]
    )


def leg_coordinates(geometry):
    if geometry is None:
        return []
    points = []
    for part in getattr(geometry, "geoms", [geometry]):
        for coordinate in part.coords:
            point = [round(coordinate[0], 5), round(coordinate[1], 5)]
            if not points or points[-1] != point:
                points.append(point)
    return points if len(points) > 1 else []


def leg_rows(origin, destination, trip, legs):
    rows = []
    for leg in legs or []:
        coordinates = leg_coordinates(leg.get("geometry"))
        if not coordinates:
            continue
        walk = is_walk(leg["transport_mode"])
        rows.append(
            (
                origin,
                destination,
                trip,
                len(rows),
                "walk" if walk else "transit",
                "" if walk or leg.get("route_id") is None else str(leg["route_id"]),
                json.dumps(coordinates, separators=(",", ":")),
            )
        )
    return rows


def encode_minutes(value):
    if value is None:
        return UNREACHABLE
    number = float(value)
    if math.isnan(number) or number < 0 or number >= UNREACHABLE:
        return UNREACHABLE
    return int(round(number))


def matrix_slots(order, owners):
    position = {identifier: index for index, identifier in enumerate(order)}
    return {
        candidate: (position[owner], offset)
        for candidate, (owner, offset) in owners.items()
        if owner in position
    }


def empty_matrix(size):
    return array.array("H", [UNREACHABLE]) * (size * size)


def fold_into_matrix(cells, size, slots, times):
    for origin, destination, minutes in times:
        start = slots.get(origin)
        end = slots.get(destination)
        if start is None or end is None or minutes is None:
            continue
        value = encode_minutes(float(minutes) + (start[1] + end[1]))
        index = start[0] * size + end[0]
        if value < cells[index]:
            cells[index] = value


def matrix_bytes(cells, size):
    for index in range(size):
        cells[index * size + index] = 0
    if sys.byteorder == "little":
        cells.byteswap()
    return cells.tobytes()


def encode_matrix(order, times):
    size = len(order)
    cells = empty_matrix(size)
    fold_into_matrix(cells, size, matrix_slots(order, {key: (key, 0.0) for key in order}), times)
    return matrix_bytes(cells, size)


def opl_text(value):
    return OPL_ESCAPE.sub(lambda match: chr(int(match.group(1), 16)), value)


def opl_tags(field):
    tags = {}
    for item in field.split(","):
        if "=" in item:
            key, value = item.split("=", 1)
            tags[opl_text(key)] = opl_text(value)
    return tags


def parse_opl_line(line):
    fields = line.rstrip("\n").split(" ")
    entity = {"kind": fields[0][0], "id": fields[0][1:], "tags": {}, "nodes": []}
    for field in fields[1:]:
        if not field:
            continue
        marker, value = field[0], field[1:]
        if marker == "v":
            entity["version"] = int(value)
        elif marker == "T":
            entity["tags"] = opl_tags(value)
        elif marker == "x" and value:
            entity["lng"] = float(value)
        elif marker == "y" and value:
            entity["lat"] = float(value)
        elif marker == "N" and value:
            for reference in value.split(","):
                match = OPL_WAY_NODE.fullmatch(reference)
                if match:
                    entity["nodes"].append((match.group(1), float(match.group(2)), float(match.group(3))))
    return entity


def pedestrian_access(tags):
    for key in ("foot", "access"):
        value = tags.get(key, "").strip().lower()
        if value in OPEN_ACCESS:
            return "open"
        if value in NO_THROUGH_ACCESS:
            return "no_through"
        if value in CLOSED_ACCESS:
            return "closed"
    return "open"


def way_access(tags):
    highway = tags.get("highway")
    if highway is None or highway in NOT_WALKABLE_HIGHWAYS:
        return "closed"
    return pedestrian_access(tags)


def opens_barrier(tags):
    return (
        tags.get("barrier") in WALKABLE_BARRIERS
        and "foot" not in tags
        and pedestrian_access(tags) != "open"
    )


def meters_between(a, b):
    scale = 111320 * math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((b[0] - a[0]) * scale, (b[1] - a[1]) * 110540)


def project_on_segment(point, a, b):
    scale = 111320 * math.cos(math.radians(point[1]))
    ax, ay = (a[0] - point[0]) * scale, (a[1] - point[1]) * 110540
    bx, by = (b[0] - point[0]) * scale, (b[1] - point[1]) * 110540
    dx, dy = bx - ax, by - ay
    length = dx * dx + dy * dy
    share = 0.0 if length == 0 else min(1.0, max(0.0, -(ax * dx + ay * dy) / length))
    x, y = ax + share * dx, ay + share * dy
    return (point[0] + x / scale, point[1] + y / 110540), math.hypot(x, y)


def grid_key(lng, lat):
    return (math.floor(lng / GRID_STEP_DEGREES), math.floor(lat / GRID_STEP_DEGREES))


def is_level_crossing_free(tags):
    return tags.get("bridge", "no") == "no" and tags.get("tunnel", "no") == "no"


def is_walk_barrier(tags):
    if not is_level_crossing_free(tags):
        return False
    return (
        tags.get("railway") in BARRIER_RAILWAYS
        or tags.get("highway") in BARRIER_HIGHWAYS
        or tags.get("waterway") in BARRIER_WATERWAYS
    )


def street_key(entity):
    name = entity["tags"].get("name", "").strip().lower()
    return f"name:{name}" if name else f"way:{entity['id']}"


def build_street_graph(entities):
    blocked = set()
    coordinates = {}
    edges = []
    streets = []
    barriers = []
    for entity in entities:
        if entity["kind"] == "n" and pedestrian_access(entity["tags"]) != "open":
            blocked.add(entity["id"])
        elif entity["kind"] == "w":
            points = [tuple(node[1:]) for node in entity["nodes"]]
            if is_walk_barrier(entity["tags"]):
                barriers.extend(zip(points, points[1:]))
            access = way_access(entity["tags"])
            if access == "closed":
                continue
            for (a, *a_point), (b, *b_point) in zip(entity["nodes"], entity["nodes"][1:]):
                coordinates[a] = tuple(a_point)
                coordinates[b] = tuple(b_point)
                edges.append((a, b, meters_between(a_point, b_point), access == "open"))
                streets.append(street_key(entity))
    adjacency = {}
    for a, b, length, is_open in edges:
        adjacency.setdefault(a, []).append((b, length))
        adjacency.setdefault(b, []).append((a, length))
    return {
        "coordinates": coordinates,
        "edges": edges,
        "streets": streets,
        "adjacency": adjacency,
        "blocked": blocked,
        "main": main_component(edges, blocked),
        "grid": edge_grid(edges, coordinates),
        "barriers": barriers,
        "barrier_grid": segment_grid(barriers),
    }


def main_component(edges, blocked):
    parent = {}

    def root(node):
        parent.setdefault(node, node)
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    for a, b, _, is_open in edges:
        if is_open and a not in blocked and b not in blocked:
            parent[root(a)] = root(b)
    sizes = {}
    for node in list(parent):
        sizes[root(node)] = sizes.get(root(node), 0) + 1
    if not sizes:
        return set()
    largest = max(sizes, key=sizes.get)
    return {node for node in parent if root(node) == largest}


def edge_grid(edges, coordinates):
    grid = {}
    for index, (a, b, _, _) in enumerate(edges):
        (ax, ay), (bx, by) = grid_key(*coordinates[a]), grid_key(*coordinates[b])
        for x in range(min(ax, bx), max(ax, bx) + 1):
            for y in range(min(ay, by), max(ay, by) + 1):
                grid.setdefault((x, y), []).append(index)
    return grid


def segment_grid(segments):
    grid = {}
    for index, (a, b) in enumerate(segments):
        (ax, ay), (bx, by) = grid_key(*a), grid_key(*b)
        for x in range(min(ax, bx), max(ax, bx) + 1):
            for y in range(min(ay, by), max(ay, by) + 1):
                grid.setdefault((x, y), []).append(index)
    return grid


def nearby_edges(graph, point):
    x, y = grid_key(*point)
    seen = set()
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for index in graph["grid"].get((x + dx, y + dy), []):
                if index not in seen:
                    seen.add(index)
                    yield index


def nearest_edge(graph, point, max_m=FIRST_SEGMENT_MAX_M):
    best = None
    for index in nearby_edges(graph, point):
        a, b, _, _ = graph["edges"][index]
        projected, distance = project_on_segment(
            point, graph["coordinates"][a], graph["coordinates"][b]
        )
        if distance <= max_m and (best is None or distance < best[2]):
            best = (index, projected, distance)
    return best


def orientation(p, q, r):
    value = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return 0 if abs(value) < 1e-15 else (1 if value > 0 else -1)


def segments_cross(p1, p2, q1, q2):
    first = orientation(p1, p2, q1), orientation(p1, p2, q2)
    second = orientation(q1, q2, p1), orientation(q1, q2, p2)
    return 0 not in first and 0 not in second and first[0] != first[1] and second[0] != second[1]


def crosses_barrier(graph, start, end):
    (ax, ay), (bx, by) = grid_key(*start), grid_key(*end)
    seen = set()
    for x in range(min(ax, bx), max(ax, bx) + 1):
        for y in range(min(ay, by), max(ay, by) + 1):
            for index in graph["barrier_grid"].get((x, y), []):
                if index in seen:
                    continue
                seen.add(index)
                if segments_cross(start, end, *graph["barriers"][index]):
                    return True
    return False


def fallback_points(graph, point, streets, max_m):
    main = graph["main"]
    coordinates = graph["coordinates"]
    nearest = {}
    for index in nearby_edges(graph, point):
        a, b, _, is_open = graph["edges"][index]
        if not is_open or (a not in main and b not in main):
            continue
        projected, distance = project_on_segment(point, coordinates[a], coordinates[b])
        street = graph["streets"][index]
        if distance > max_m or (street in nearest and nearest[street][1] <= distance):
            continue
        if crosses_barrier(graph, point, projected):
            continue
        nearest[street] = (projected, distance)
    ranked = sorted(nearest.items(), key=lambda item: (item[1][1], item[0]))[:streets]
    return [
        {"street": street, "lng": projected[0], "lat": projected[1], "distance_m": round(distance, 1)}
        for street, (projected, distance) in ranked
    ]


def first_segment_exits(graph, point, link_max_m=FIRST_SEGMENT_MAX_M, snap_max_m=FIRST_SEGMENT_MAX_M):
    found = nearest_edge(graph, point, snap_max_m)
    if found is None:
        return []
    index, projected, snap_m = found
    a, b, _, is_open = graph["edges"][index]
    main = graph["main"]
    if is_open and (a in main or b in main):
        return []
    coordinates = graph["coordinates"]
    distance = {
        a: snap_m + meters_between(projected, coordinates[a]),
        b: snap_m + meters_between(projected, coordinates[b]),
    }
    previous = {a: None, b: None}
    queue = [(distance[a], a), (distance[b], b)]
    heapq.heapify(queue)
    exits = []
    while queue and len(exits) < FIRST_SEGMENT_EXITS:
        walked, node = heapq.heappop(queue)
        if walked > distance.get(node, math.inf) or walked > link_max_m:
            continue
        if node in main:
            path = []
            step = node
            while step is not None:
                path.append(list(coordinates[step]))
                step = previous[step]
            exits.append(
                {
                    "lng": path[0][0],
                    "lat": path[0][1],
                    "link_m": round(walked, 1),
                    "path": [list(point), list(projected), *reversed(path)],
                }
            )
            continue
        for neighbour, length in graph["adjacency"].get(node, []):
            reached = walked + length
            if reached < distance.get(neighbour, math.inf):
                distance[neighbour] = reached
                previous[neighbour] = node
                heapq.heappush(queue, (reached, neighbour))
    return exits


def read_areas(path):
    if not path:
        return None
    data = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
    polygons = []
    for feature in data.get("features", []):
        geometry = feature.get("geometry") or {}
        if geometry.get("type") == "Polygon":
            polygons.append(geometry["coordinates"])
        elif geometry.get("type") == "MultiPolygon":
            polygons.extend(geometry["coordinates"])
    grid = {}
    for index, rings in enumerate(polygons):
        xs = [x for x, _ in rings[0]]
        ys = [y for _, y in rings[0]]
        (ax, ay), (bx, by) = grid_key(min(xs), min(ys)), grid_key(max(xs), max(ys))
        for x in range(ax, bx + 1):
            for y in range(ay, by + 1):
                grid.setdefault((x, y), []).append(index)
    return {"polygons": polygons, "grid": grid}


def inside_ring(point, ring):
    hit = False
    for (xi, yi), (xj, yj) in zip(ring, ring[-1:] + ring[:-1]):
        if (yi > point[1]) != (yj > point[1]) and point[0] < (xj - xi) * (point[1] - yi) / (yj - yi) + xi:
            hit = not hit
    return hit


def inside_areas(areas, point):
    for index in areas["grid"].get(grid_key(*point), []):
        rings = areas["polygons"][index]
        if inside_ring(point, rings[0]) and not any(inside_ring(point, hole) for hole in rings[1:]):
            return True
    return False


def path_within(areas, path):
    if areas is None:
        return False
    points = [tuple(step) for step in path]
    middles = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(points, points[1:])]
    return all(inside_areas(areas, point) for point in [*points, *middles])


def link_points(graph, points, snap_max_m=FIRST_SEGMENT_MAX_M, link_max_m=FIRST_SEGMENT_MAX_M, areas=None):
    links = {}
    for point in points:
        exits = [
            exit
            for exit in first_segment_exits(
                graph,
                (point["lng"], point["lat"]),
                max(point.get("link_max_m", link_max_m), link_max_m),
                snap_max_m,
            )
            if exit["link_m"] <= link_max_m or path_within(areas, exit["path"])
        ]
        if exits:
            links[point["id"]] = exits
    return links


def stop_grid(stops):
    grid = {}
    for stop in stops:
        if stop.get("radius_m", 0) > 0:
            grid.setdefault(grid_key(stop["lng"], stop["lat"]), []).append(stop)
    return grid


def has_served_stop_within(grid, point, within_m):
    x, y = grid_key(point["lng"], point["lat"])
    reach = max(1, math.ceil(within_m / 150))
    origin = (point["lng"], point["lat"])
    for dx in range(-reach, reach + 1):
        for dy in range(-reach, reach + 1):
            for stop in grid.get((x + dx, y + dy), []):
                if meters_between(origin, (stop["lng"], stop["lat"])) <= within_m:
                    return True
    return False


def reaches_served_stop(walks, radius_by_stop, per_minute):
    return any(
        minutes * per_minute <= radius_by_stop.get(stop, 0) for stop, minutes in walks
    )


def fallback_candidates(graph, cell_points, walk_rows, stops, settings, speed_kmh):
    per_minute = speed_kmh * 1000 / 60
    radius_by_stop = {stop["id"]: stop.get("radius_m", 0) for stop in stops}
    walks = {}
    for origin, stop, minutes in walk_rows:
        walks.setdefault(origin, []).append((stop, minutes))
    grid = stop_grid(stops)
    candidates = []
    owners = {}
    chosen = []
    for point in cell_points:
        if reaches_served_stop(walks.get(point["id"], []), radius_by_stop, per_minute):
            continue
        if not has_served_stop_within(grid, point, settings["stop_within_m"]):
            continue
        found = fallback_points(
            graph, (point["lng"], point["lat"]), settings["streets"], settings["max_m"]
        )
        for number, spot in enumerate(found, 1):
            key = f"{point['id']}{FALLBACK_SEPARATOR}{number}"
            offset_m = spot["distance_m"] * settings["detour_factor"]
            candidates.append({"id": key, "lng": spot["lng"], "lat": spot["lat"]})
            owners[key] = (point["id"], offset_m / per_minute)
            chosen.append((point["id"], number, spot["street"], spot["distance_m"], round(offset_m, 1), spot["lng"], spot["lat"]))
    return candidates, owners, chosen


def candidate_points(points, links, speed_kmh):
    per_minute = speed_kmh * 1000 / 60
    candidates = []
    owners = {}
    exits = {}
    for point in points:
        candidates.append(point)
        owners[point["id"]] = (point["id"], 0.0)
        for number, exit in enumerate(links.get(point["id"], []), 1):
            key = f"{point['id']}{EXIT_SEPARATOR}{number}"
            candidates.append({"id": key, "lng": exit["lng"], "lat": exit["lat"]})
            owners[key] = (point["id"], exit["link_m"] / per_minute)
            exits[key] = exit
    return candidates, owners, exits


def fastest(rows, owners):
    best = {}
    for origin, target, value in rows:
        minutes = math.nan if value is None else float(value)
        if math.isnan(minutes):
            continue
        owner, offset = owners[origin]
        key = (owner, target)
        total = minutes + offset
        if key not in best or total < best[key][0]:
            best[key] = (total, origin)
    return best


def owned_itineraries(rows, legs, owners, exits):
    chosen = {}
    for row in rows:
        owner, offset = owners[row[0]]
        key = (owner, row[1])
        total = row[2] + offset + row[3] + row[4]
        if key not in chosen or total < chosen[key][0]:
            chosen[key] = (total, row)
    itineraries = [
        (owner, destination, round(row[2] + owners[row[0]][1], 1), *row[3:])
        for (owner, destination), (_, row) in chosen.items()
    ]
    picked = {(row[0], row[1]): owner for (owner, _), (_, row) in chosen.items()}
    owned_legs = [
        (picked[(leg[0], leg[1])], *leg) for leg in legs if (leg[0], leg[1]) in picked
    ]
    return itineraries, with_link_path(owned_legs, exits)


def with_link_path(legs, exits):
    linked = []
    shift = {}
    for owner, candidate, destination, trip, sequence, mode, route_id, coordinates in legs:
        exit = exits.get(candidate)
        key = (owner, destination, trip)
        if exit is not None and sequence == 0:
            if mode == "walk":
                coordinates = json.dumps(
                    exit["path"] + json.loads(coordinates)[1:], separators=(",", ":")
                )
            else:
                path = json.dumps(exit["path"], separators=(",", ":"))
                linked.append((owner, destination, trip, 0, "walk", "", path))
                shift[key] = 1
        linked.append(
            (owner, destination, trip, sequence + shift.get(key, 0), mode, route_id, coordinates)
        )
    return linked


def osm_change(nodes):
    root = xml.etree.ElementTree.Element("osmChange", version="0.6", generator="propertyscore")
    modify = xml.etree.ElementTree.SubElement(root, "modify")
    for node in nodes:
        element = xml.etree.ElementTree.SubElement(
            modify,
            "node",
            id=node["id"],
            version=str(node.get("version", 0) + 1),
            lat=repr(node["lat"]),
            lon=repr(node["lng"]),
        )
        for key, value in sorted({**node["tags"], "foot": "yes"}.items()):
            xml.etree.ElementTree.SubElement(element, "tag", k=key, v=value)
    return xml.etree.ElementTree.tostring(root, encoding="unicode")


def read_street_entities(osm_pbf, work_dir):
    streets = work_dir / "streets.osm.pbf"
    subprocess.run(
        ["osmium", "tags-filter", str(osm_pbf), "w/highway", "w/railway", "w/waterway",
         "n/barrier", "n/access", "n/foot",
         "-o", str(streets), "--overwrite"],
        check=True,
        capture_output=True,
    )
    located = subprocess.Popen(
        ["osmium", "add-locations-to-ways", str(streets), "-f", "opl", "-o", "-"],
        stdout=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    for line in located.stdout:
        if line[0] in "nw":
            yield parse_opl_line(line)
    if located.wait() != 0:
        raise RuntimeError("osmium add-locations-to-ways failed")


def prepare_walk_network(osm_pbf, output_dir):
    entities = list(read_street_entities(osm_pbf, output_dir))
    opened = [entity for entity in entities if entity["kind"] == "n" and opens_barrier(entity["tags"])]
    for entity in opened:
        entity["tags"] = {**entity["tags"], "foot": "yes"}
    graph = build_street_graph(entities)
    walk_pbf = str(osm_pbf)
    if opened:
        change = output_dir / "walkable-barriers.osc"
        change.write_text(osm_change(opened), encoding="utf-8")
        walk_pbf = str(output_dir / "walk.osm.pbf")
        subprocess.run(
            ["osmium", "apply-changes", str(osm_pbf), str(change), "-o", walk_pbf, "--overwrite"],
            check=True,
            capture_output=True,
        )
    barriers = {}
    for entity in opened:
        barriers[entity["tags"]["barrier"]] = barriers.get(entity["tags"]["barrier"], 0) + 1
    return walk_pbf, graph, barriers


def has_rows(handle):
    handle.readline()
    return any(line.strip() for line in handle)


def gtfs_tables(source):
    if source.is_dir():
        for file in sorted(source.glob("*.txt")):
            yield file.name, lambda file=file: open(file, "rb")
        return
    with zipfile.ZipFile(source) as archive:
        for entry in sorted(archive.infolist(), key=lambda item: item.filename):
            name = pathlib.PurePosixPath(entry.filename).name
            if entry.is_dir() or not name.endswith(".txt"):
                continue
            yield name, lambda entry=entry: archive.open(entry)


def fill_empty_transfer_types(raw):
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline="")))
    if not rows or "transfer_type" not in rows[0]:
        return raw
    column = rows[0].index("transfer_type")
    for row in rows[1:]:
        if len(row) > column and not row[column].strip():
            row[column] = "0"
    output = io.StringIO(newline="")
    csv.writer(output, lineterminator="\n").writerows(rows)
    return output.getvalue().encode("utf-8")


def prepare_gtfs(paths, output_dir):
    prepared = []
    for index, path in enumerate(paths):
        archive = output_dir / f"gtfs-{index}.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
            for name, open_table in gtfs_tables(pathlib.Path(path)):
                with open_table() as table:
                    if not has_rows(table):
                        continue
                with open_table() as table, bundle.open(name, "w") as target:
                    if name == "transfers.txt":
                        target.write(fill_empty_transfer_types(table.read()))
                    else:
                        shutil.copyfileobj(table, target)
        prepared.append(str(archive))
    return prepared


def write_rows(path, header, rows):
    with open(path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)


def frame(points):
    import geopandas
    import shapely

    return geopandas.GeoDataFrame(
        {"id": [point["id"] for point in points]},
        geometry=[shapely.Point(point["lng"], point["lat"]) for point in points],
        crs="EPSG:4326",
    )


def detailed_itineraries(network, origins, destinations, job, transit_modes, max_time, speed):
    import r5py

    rows = []
    paths = []
    r5py.DetailedItineraries.NUM_THREADS = DETAIL_THREADS
    detailed = r5py.DetailedItineraries(
        network,
        origins=frame(origins),
        destinations=frame(destinations),
        departure=departure_at(job["date"], job["detail_departure"]),
        transport_modes=[*transit_modes, r5py.TransportMode.WALK],
        max_time=max_time,
        speed_walking=speed,
        max_public_transport_rides=job["max_rides"],
        force_all_to_all=True,
    )
    options = {}
    for row in detailed.itertuples():
        if row.transport_mode is None:
            continue
        key = (row.from_id, row.to_id)
        options.setdefault(key, {}).setdefault(row.option, []).append(
            {
                "transport_mode": row.transport_mode,
                "travel_time": row.travel_time,
                "wait_time": row.wait_time,
                "route_id": row.route_id,
                "geometry": getattr(row, "geometry", None),
            }
        )
    for (origin, destination), by_option in options.items():
        summary = best_itinerary(by_option.values())
        if summary is None:
            continue
        paths.extend(leg_rows(origin, destination, "best", best_legs(by_option.values())))
        paths.extend(leg_rows(origin, destination, "walk", walking_legs(by_option.values())))
        rows.append(
            (
                origin,
                destination,
                summary["walk_minutes"],
                summary["wait_minutes"],
                summary["ride_minutes"],
                summary["transfers"],
                summary["route_id"],
            )
        )
    return rows, paths


def remove_stale_street_stores(cache_dir):
    for stale in pathlib.Path(cache_dir).glob("*.mapdb*"):
        stale.unlink(missing_ok=True)


def remove_stale_input_links(cache_dir, inputs):
    for path in inputs:
        (pathlib.Path(cache_dir) / pathlib.Path(path).name).unlink(missing_ok=True)


def run(job):
    import r5py
    from r5py.util.config import Config

    output_dir = pathlib.Path(job["output_dir"])
    output_dir.mkdir(parents=True, exist_ok=True)
    remove_stale_street_stores(Config().CACHE_DIR)
    gtfs = prepare_gtfs(job["gtfs"], output_dir)
    walk_pbf, street_graph, opened_barriers = prepare_walk_network(job["osm_pbf"], output_dir)
    remove_stale_input_links(Config().CACHE_DIR, [walk_pbf, *gtfs])
    network = r5py.TransportNetwork(walk_pbf, gtfs)
    speed = job["walk_speed_kmh"]
    cell_points = read_points(job["origins"])
    walk_link = job.get("walk_link") or {}
    links = link_points(
        street_graph,
        cell_points,
        walk_link.get("snap_max_m", FIRST_SEGMENT_MAX_M),
        walk_link.get("private_max_m", FIRST_SEGMENT_MAX_M),
        read_areas(walk_link.get("residential_areas")),
    )
    origins, owners, exits = candidate_points(cell_points, links, speed)
    stops = read_points(job["stops"])
    destinations = read_points(job["destinations"])
    write_rows(
        output_dir / "walk_links.csv",
        ["origin_id", "exit", "link_m", "lng", "lat"],
        [
            (key, number, exit["link_m"], exit["lng"], exit["lat"])
            for key, point_exits in links.items()
            for number, exit in enumerate(point_exits, 1)
        ],
    )
    window_start = departure_at(job["date"], job["window_start"])
    window = datetime.timedelta(minutes=job["window_minutes"])
    max_time = datetime.timedelta(minutes=job["max_minutes"])
    transit_modes = [getattr(r5py.TransportMode, mode) for mode in job["transport_modes"]]
    transit_options = {
        "departure": window_start,
        "departure_time_window": window,
        "transport_modes": [*transit_modes, r5py.TransportMode.WALK],
        "max_time": max_time,
        "speed_walking": speed,
        "max_public_transport_rides": job["max_rides"],
    }

    def walk_to_stops(points):
        walk = r5py.TravelTimeMatrix(
            network,
            origins=frame(points),
            destinations=frame(stops),
            transport_modes=[r5py.TransportMode.WALK],
            departure=window_start,
            max_time=datetime.timedelta(minutes=job["stop_walk_max_minutes"]),
            speed_walking=speed,
        )
        return [(row.from_id, row.to_id, row.travel_time) for row in walk.itertuples()]

    def nearest_stops(rows):
        return [
            (origin, stop, round(minutes, 1))
            for (origin, stop), (minutes, _) in fastest(rows, owners).items()
            if minutes <= job["stop_walk_max_minutes"]
        ]

    walk_rows = []
    fallback_rows = []
    if stops:
        raw_walks = walk_to_stops(origins)
        walk_rows = nearest_stops(raw_walks)
        if job.get("origin_fallback"):
            extra, extra_owners, fallback_rows = fallback_candidates(
                street_graph, cell_points, walk_rows, stops, job["origin_fallback"], speed
            )
            if extra:
                owners.update(extra_owners)
                origins = [*origins, *extra]
                walk_rows = nearest_stops([*raw_walks, *walk_to_stops(extra)])
    write_rows(output_dir / "walk_stops.csv", ["origin_id", "stop_id", "minutes"], walk_rows)
    write_rows(
        output_dir / "walk_fallbacks.csv",
        ["origin_id", "point", "street", "distance_m", "offset_m", "lng", "lat"],
        fallback_rows,
    )
    (output_dir / "walk_network.json").write_text(
        json.dumps(
            {
                "opened_barriers": opened_barriers,
                "linked_origins": len(links),
                "fallback_origins": len({row[0] for row in fallback_rows}),
            }
        ),
        encoding="utf-8",
    )

    destination_rows = []
    itinerary_rows = []
    leg_path_rows = []
    if destinations:
        transit = r5py.TravelTimeMatrix(
            network,
            origins=frame(origins),
            destinations=frame(destinations),
            **transit_options,
        )
        walking = r5py.TravelTimeMatrix(
            network,
            origins=frame(origins),
            destinations=frame(destinations),
            transport_modes=[r5py.TransportMode.WALK],
            departure=window_start,
            max_time=max_time,
            speed_walking=speed,
        )
        walked = fastest(
            ((row.from_id, row.to_id, row.travel_time) for row in walking.itertuples()), owners
        )
        travelled = fastest(
            ((row.from_id, row.to_id, row.travel_time) for row in transit.itertuples()), owners
        )
        for point in cell_points:
            for destination in destinations:
                key = (point["id"], destination["id"])
                destination_rows.append(
                    (
                        point["id"],
                        destination["id"],
                        round(travelled[key][0], 1) if key in travelled else "",
                        round(walked[key][0], 1) if key in walked else "",
                    )
                )
        if job["itineraries"]:
            candidate_rows, candidate_legs = detailed_itineraries(
                network, origins, destinations, job, transit_modes, max_time, speed
            )
            itinerary_rows, leg_path_rows = owned_itineraries(
                candidate_rows, candidate_legs, owners, exits
            )
    write_rows(
        output_dir / "destinations.csv",
        ["origin_id", "destination_id", "transit_minutes", "walk_minutes"],
        destination_rows,
    )
    write_rows(
        output_dir / "itineraries.csv",
        [
            "origin_id",
            "destination_id",
            "walk_minutes",
            "wait_minutes",
            "ride_minutes",
            "transfers",
            "route_id",
        ],
        itinerary_rows,
    )
    write_rows(
        output_dir / "itinerary_legs.csv",
        ["origin_id", "destination_id", "trip", "sequence", "mode", "route_id", "coordinates"],
        leg_path_rows,
    )

    if job["matrix"]:
        order = [point["id"] for point in cell_points]
        size = len(order)
        slots = matrix_slots(order, owners)
        cells = empty_matrix(size)
        targets = frame(origins)
        for first in range(0, len(origins), MATRIX_ORIGIN_BATCH):
            batch = r5py.TravelTimeMatrix(
                network,
                origins=frame(origins[first : first + MATRIX_ORIGIN_BATCH]),
                destinations=targets,
                **transit_options,
            )
            fold_into_matrix(
                cells,
                size,
                slots,
                ((row.from_id, row.to_id, row.travel_time) for row in batch.itertuples()),
            )
            del batch
        (output_dir / "matrix.bin").write_bytes(matrix_bytes(cells, size))


def main(arguments):
    if len(arguments) != 2:
        print("usage: route.py <job.json>", file=sys.stderr)
        return 2
    with open(arguments[1], encoding="utf-8") as handle:
        job = json.load(handle)
    sys.argv = [arguments[0], *job.get("r5py_arguments", [])]
    run(job)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
