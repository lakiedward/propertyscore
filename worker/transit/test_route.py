import datetime
import json
import math
import pathlib
import tempfile
import unittest
import zipfile

import route


class SummarizeItineraryTest(unittest.TestCase):
    def test_splits_walking_waiting_and_riding(self):
        legs = [
            {"transport_mode": "WALK", "travel_time": datetime.timedelta(minutes=3), "wait_time": None, "route_id": None},
            {"transport_mode": "TRAM", "travel_time": datetime.timedelta(minutes=9), "wait_time": datetime.timedelta(minutes=4), "route_id": "1"},
            {"transport_mode": "BUS", "travel_time": datetime.timedelta(minutes=5), "wait_time": datetime.timedelta(minutes=2), "route_id": "33"},
            {"transport_mode": "TransportMode.WALK", "travel_time": datetime.timedelta(minutes=2), "wait_time": None, "route_id": None},
        ]
        summary = route.summarize_itinerary(legs)
        self.assertEqual(summary["walk_minutes"], 5.0)
        self.assertEqual(summary["wait_minutes"], 6.0)
        self.assertEqual(summary["ride_minutes"], 14.0)
        self.assertEqual(summary["transfers"], 1)
        self.assertEqual(summary["route_id"], "1")

    def test_walking_only_has_no_route(self):
        summary = route.summarize_itinerary(
            [{"transport_mode": "WALK", "travel_time": datetime.timedelta(minutes=7), "wait_time": None, "route_id": None}]
        )
        self.assertEqual((summary["transfers"], summary["route_id"]), (0, ""))

    def test_best_itinerary_is_the_shortest_option(self):
        slow = [{"transport_mode": "WALK", "travel_time": datetime.timedelta(minutes=30), "wait_time": None, "route_id": None}]
        fast = [{"transport_mode": "TRAM", "travel_time": datetime.timedelta(minutes=10), "wait_time": datetime.timedelta(minutes=5), "route_id": "8"}]
        self.assertEqual(route.best_itinerary([slow, fast])["route_id"], "8")
        self.assertIsNone(route.best_itinerary([]))

    def test_leg_rows_keep_the_path_of_each_leg(self):
        class Line:
            def __init__(self, coords):
                self.coords = coords

        legs = [
            {"transport_mode": "WALK", "travel_time": datetime.timedelta(minutes=3), "wait_time": None, "route_id": None, "geometry": Line([(21.2257001, 45.7537001), (21.2257001, 45.7537001), (21.2301, 45.7551)])},
            {"transport_mode": "TRAM", "travel_time": datetime.timedelta(minutes=9), "wait_time": datetime.timedelta(minutes=2), "route_id": 8, "geometry": Line([(21.2301, 45.7551), (21.25, 45.76)])},
            {"transport_mode": "WALK", "travel_time": datetime.timedelta(minutes=1), "wait_time": None, "route_id": None, "geometry": None},
        ]
        self.assertEqual(
            route.leg_rows("address", "gara", "best", legs),
            [
                ("address", "gara", "best", 0, "walk", "", "[[21.2257,45.7537],[21.2301,45.7551]]"),
                ("address", "gara", "best", 1, "transit", "8", "[[21.2301,45.7551],[21.25,45.76]]"),
            ],
        )
        self.assertEqual(route.leg_rows("address", "gara", "walk", None), [])

    def test_walking_legs_ignore_options_that_ride(self):
        walk = [{"transport_mode": "WALK", "travel_time": datetime.timedelta(minutes=30), "wait_time": None, "route_id": None}]
        ride = [{"transport_mode": "TRAM", "travel_time": datetime.timedelta(minutes=10), "wait_time": None, "route_id": "8"}]
        self.assertIs(route.walking_legs([ride, walk]), walk)
        self.assertIsNone(route.walking_legs([ride]))


class EncodeMatrixTest(unittest.TestCase):
    def test_writes_big_endian_minutes_in_origin_order(self):
        data = route.encode_matrix(
            ["a", "b"],
            [("a", "b", 17.4), ("b", "a", math.nan), ("a", "zzz", 3)],
        )
        values = [int.from_bytes(data[index : index + 2], "big") for index in range(0, len(data), 2)]
        self.assertEqual(values, [0, 17, route.UNREACHABLE, 0])

    def test_rejects_out_of_range_minutes(self):
        self.assertEqual(route.encode_minutes(None), route.UNREACHABLE)
        self.assertEqual(route.encode_minutes(-1), route.UNREACHABLE)
        self.assertEqual(route.encode_minutes(70000), route.UNREACHABLE)


class PrepareGtfsTest(unittest.TestCase):
    def test_bundles_a_directory_and_an_archive_without_empty_tables(self):
        with tempfile.TemporaryDirectory() as folder:
            base = pathlib.Path(folder)
            feed = base / "feed"
            feed.mkdir()
            (feed / "stops.txt").write_text("stop_id\ns1\n", encoding="utf-8")
            (feed / "frequencies.txt").write_text("trip_id,start_time\n", encoding="utf-8")
            official = base / "official.zip"
            with zipfile.ZipFile(official, "w") as source:
                source.writestr("routes.txt", "route_id\nr1\n")
                source.writestr("frequencies.txt", "trip_id,start_time\n\n")
            prepared = route.prepare_gtfs([str(feed), str(official)], base)
            self.assertEqual(prepared, [str(base / "gtfs-0.zip"), str(base / "gtfs-1.zip")])
            with zipfile.ZipFile(prepared[0]) as bundle:
                self.assertEqual(bundle.namelist(), ["stops.txt"])
            with zipfile.ZipFile(prepared[1]) as bundle:
                self.assertEqual(bundle.namelist(), ["routes.txt"])
                self.assertEqual(bundle.read("routes.txt"), b"route_id\nr1\n")


class FillEmptyTransferTypesTest(unittest.TestCase):
    def test_empty_transfer_types_become_recommended_transfers(self):
        with tempfile.TemporaryDirectory() as folder:
            base = pathlib.Path(folder)
            feed = base / "feed"
            feed.mkdir()
            (feed / "transfers.txt").write_text(
                "from_stop_id,to_stop_id,transfer_type\na,b,\nc,d,2\n", encoding="utf-8"
            )
            (feed / "stops.txt").write_text("stop_id\ns1\n", encoding="utf-8")
            prepared = route.prepare_gtfs([str(feed)], base)
            with zipfile.ZipFile(prepared[0]) as bundle:
                self.assertEqual(
                    bundle.read("transfers.txt"),
                    b"from_stop_id,to_stop_id,transfer_type\na,b,0\nc,d,2\n",
                )
                self.assertEqual(bundle.read("stops.txt"), b"stop_id\ns1\n")

    def test_a_transfers_table_without_the_column_is_copied_as_is(self):
        with tempfile.TemporaryDirectory() as folder:
            base = pathlib.Path(folder)
            feed = base / "feed"
            feed.mkdir()
            (feed / "transfers.txt").write_text("from_stop_id,to_stop_id\na,b\n", encoding="utf-8")
            prepared = route.prepare_gtfs([str(feed)], base)
            with zipfile.ZipFile(prepared[0]) as bundle:
                self.assertEqual(bundle.read("transfers.txt"), b"from_stop_id,to_stop_id\na,b\n")


class RemoveStaleStreetStoresTest(unittest.TestCase):
    def test_removes_street_stores_and_keeps_cached_networks(self):
        with tempfile.TemporaryDirectory() as folder:
            cache = pathlib.Path(folder)
            for name in ["a.mapdb", "a.mapdb.p", "a.mapdb.t", "a.transport_network"]:
                (cache / name).write_bytes(b"x")
            route.remove_stale_street_stores(cache)
            self.assertEqual([item.name for item in cache.iterdir()], ["a.transport_network"])


class RemoveStaleInputLinksTest(unittest.TestCase):
    def test_drops_links_left_by_an_earlier_job_with_the_same_file_names(self):
        with tempfile.TemporaryDirectory() as folder:
            base = pathlib.Path(folder)
            cache = base / "cache"
            cache.mkdir()
            earlier = base / "timisoara" / "gtfs-0.zip"
            current = base / "bucuresti" / "gtfs-0.zip"
            for archive in [earlier, current]:
                archive.parent.mkdir()
                archive.write_bytes(archive.parent.name.encode())
            (cache / "gtfs-0.zip").symlink_to(earlier)
            (cache / "city.osm.pbf").write_bytes(b"copy")
            (cache / "a.transport_network").write_bytes(b"x")
            route.remove_stale_input_links(cache, [str(base / "city.osm.pbf"), str(current)])
            self.assertEqual([item.name for item in cache.iterdir()], ["a.transport_network"])

    def test_ignores_inputs_without_a_link(self):
        with tempfile.TemporaryDirectory() as folder:
            route.remove_stale_input_links(pathlib.Path(folder), [str(pathlib.Path(folder) / "gtfs-0.zip")])
            self.assertEqual(list(pathlib.Path(folder).iterdir()), [])


class DepartureTest(unittest.TestCase):
    def test_combines_the_reference_date_and_clock(self):
        self.assertEqual(route.departure_at("2026-11-03", "07:45"), datetime.datetime(2026, 11, 3, 7, 45))


def street(identifier, tags, points):
    return {
        "kind": "w",
        "id": identifier,
        "tags": {"highway": "residential", **tags},
        "nodes": [(f"{identifier}-{index}", lng, lat) for index, (lng, lat) in enumerate(points)],
    }


def joined(way, index, node):
    nodes = list(way["nodes"])
    nodes[index] = node
    return {**way, "nodes": nodes}


def neighbourhood(*extra):
    south = street("south", {}, [(26.0 + step / 1000, 44.4) for step in range(11)])
    north = street("north", {}, [(26.0 + step / 1000, 44.402) for step in range(11)])
    west = joined(joined(street("west", {}, [(26.0, 44.4), (26.0, 44.402)]), 0, south["nodes"][0]), 1, north["nodes"][0])
    east = joined(joined(street("east", {}, [(26.01, 44.4), (26.01, 44.402)]), 0, south["nodes"][10]), 1, north["nodes"][10])
    return [south, north, west, east, *extra], south


class PedestrianAccessTest(unittest.TestCase):
    def test_reads_foot_before_access(self):
        self.assertEqual(route.pedestrian_access({"access": "no", "foot": "yes"}), "open")
        self.assertEqual(route.pedestrian_access({"access": "yes", "foot": "private"}), "no_through")
        self.assertEqual(route.pedestrian_access({"access": "customers"}), "no_through")
        self.assertEqual(route.pedestrian_access({"access": "no"}), "closed")
        self.assertEqual(route.pedestrian_access({"foot": "permit", "access": "private"}), "no_through")
        self.assertEqual(route.pedestrian_access({}), "open")

    def test_motorways_are_never_walked(self):
        self.assertEqual(route.way_access({"highway": "motorway"}), "closed")
        self.assertEqual(route.way_access({"highway": "trunk"}), "open")
        self.assertEqual(route.way_access({"building": "yes"}), "closed")


class OpensBarrierTest(unittest.TestCase):
    def test_opens_the_barriers_a_pedestrian_steps_around(self):
        for barrier in ("block", "bollard", "planter", "jersey_barrier"):
            self.assertTrue(route.opens_barrier({"barrier": barrier, "access": "no"}), barrier)
        self.assertTrue(route.opens_barrier({"barrier": "block", "access": "private"}))

    def test_keeps_gates_and_explicit_foot_tags(self):
        for barrier in ("gate", "lift_gate", "sliding_gate", "wicket_gate", "swing_gate", "entrance"):
            self.assertFalse(route.opens_barrier({"barrier": barrier, "access": "no"}), barrier)
        self.assertFalse(route.opens_barrier({"barrier": "block", "access": "no", "foot": "no"}))
        self.assertFalse(route.opens_barrier({"barrier": "block", "access": "no", "foot": "private"}))
        self.assertFalse(route.opens_barrier({"barrier": "bollard"}))

    def test_change_file_adds_foot_with_a_newer_version(self):
        change = route.osm_change(
            [{"id": "7", "version": 3, "lng": 26.1, "lat": 44.4, "tags": {"barrier": "block", "access": "no"}}]
        )
        self.assertIn('<node id="7" version="4" lat="44.4" lon="26.1">', change)
        self.assertIn('<tag k="foot" v="yes" />', change)
        self.assertIn('<tag k="access" v="no" />', change)


class ParseOplTest(unittest.TestCase):
    def test_reads_a_way_with_its_node_locations(self):
        way = route.parse_opl_line(
            "w5 v2 dV c0 t2025-01-01T00:00:00Z i0 u Thighway=service,name=Strada%20%Izvor Nn1x26.1y44.4,n2x26.2y44.5\n"
        )
        self.assertEqual(way["kind"], "w")
        self.assertEqual(way["tags"], {"highway": "service", "name": "Strada Izvor"})
        self.assertEqual(way["nodes"], [("1", 26.1, 44.4), ("2", 26.2, 44.5)])

    def test_reads_a_tagged_node(self):
        node = route.parse_opl_line("n9 v4 dV c0 t2025-01-01T00:00:00Z i0 u Tbarrier=block,access=no x25.98 y44.38\n")
        self.assertEqual((node["kind"], node["id"], node["version"]), ("n", "9", 4))
        self.assertEqual((node["lng"], node["lat"]), (25.98, 44.38))
        self.assertEqual(node["tags"], {"barrier": "block", "access": "no"})


class FirstSegmentTest(unittest.TestCase):
    def test_a_point_by_a_public_street_keeps_its_own_link(self):
        entities, _ = neighbourhood()
        graph = route.build_street_graph(entities)
        self.assertEqual(route.first_segment_exits(graph, (26.0051, 44.3999)), [])

    def test_a_private_alley_leads_to_the_public_street(self):
        entities, south = neighbourhood()
        alley = joined(street("alley", {"highway": "service", "access": "private"}, [(26.005, 44.4), (26.005, 44.4008)]), 0, south["nodes"][5])
        graph = route.build_street_graph([*entities, alley])
        exits = route.first_segment_exits(graph, (26.0052, 44.4008))
        self.assertEqual(len(exits), 1)
        self.assertEqual((exits[0]["lng"], exits[0]["lat"]), (26.005, 44.4))
        self.assertAlmostEqual(exits[0]["link_m"], 104, delta=3)
        self.assertEqual(exits[0]["path"][0], [26.0052, 44.4008])
        self.assertEqual(exits[0]["path"][-1], [26.005, 44.4])

    def test_the_private_way_is_never_part_of_the_public_network(self):
        entities, south = neighbourhood()
        alley = joined(street("alley", {"highway": "service", "access": "private"}, [(26.005, 44.4), (26.005, 44.4008)]), 0, south["nodes"][5])
        graph = route.build_street_graph([*entities, alley])
        self.assertNotIn("alley-1", graph["main"])

    def test_an_alley_longer_than_the_first_segment_gives_no_link(self):
        entities, south = neighbourhood()
        alley = joined(street("alley", {"highway": "service", "access": "private"}, [(26.005, 44.4), (26.005, 44.4016)]), 0, south["nodes"][5])
        graph = route.build_street_graph([*entities, alley])
        self.assertEqual(route.first_segment_exits(graph, (26.0051, 44.4016)), [])

    def test_the_walk_to_the_alley_counts_in_the_first_segment(self):
        entities, south = neighbourhood()
        alley = joined(street("alley", {"highway": "service", "access": "private"}, [(26.005, 44.4), (26.005, 44.4012)]), 0, south["nodes"][5])
        graph = route.build_street_graph([*entities, alley])
        self.assertEqual(len(route.first_segment_exits(graph, (26.0052, 44.4012))), 1)
        self.assertEqual(route.first_segment_exits(graph, (26.0058, 44.4012)), [])

    def test_a_gate_is_crossed_only_as_the_first_segment(self):
        entities, south = neighbourhood()
        gate = {"kind": "n", "id": "gate", "tags": {"barrier": "gate", "access": "private"}, "lng": 26.003, "lat": 44.4005}
        lane = street("lane", {}, [(26.003, 44.4), (26.003, 44.4005), (26.003, 44.401)])
        lane = joined(joined(lane, 0, south["nodes"][3]), 1, ("gate", 26.003, 44.4005))
        graph = route.build_street_graph([gate, *entities, lane])
        self.assertNotIn("lane-2", graph["main"])
        exits = route.first_segment_exits(graph, (26.0031, 44.401))
        self.assertEqual([(item["lng"], item["lat"]) for item in exits], [(26.003, 44.4)])


class PrivateLinkBudgetTest(unittest.TestCase):
    def setUp(self):
        entities, south = neighbourhood()
        alley = joined(street("alley", {"highway": "service", "access": "private"}, [(26.005, 44.4), (26.005, 44.4016)]), 0, south["nodes"][5])
        self.graph = route.build_street_graph([*entities, alley])
        self.point = (26.0051, 44.4016)

    def test_a_longer_budget_reaches_the_street_at_the_end_of_a_long_alley(self):
        self.assertEqual(route.first_segment_exits(self.graph, self.point), [])
        exits = route.first_segment_exits(self.graph, self.point, 250)
        self.assertEqual([(item["lng"], item["lat"]) for item in exits], [(26.005, 44.4)])
        self.assertAlmostEqual(exits[0]["link_m"], 185, delta=3)

    def test_the_street_search_radius_does_not_grow_with_the_budget(self):
        self.assertEqual(route.first_segment_exits(self.graph, (26.0051 + 0.0025, 44.4016), 250), [])

    def areas(self, ring):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "areas.geojson"
            feature = {"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": [ring]}}
            path.write_text(json.dumps({"type": "FeatureCollection", "features": [feature]}), encoding="utf-8")
            return route.read_areas(path)

    def test_a_longer_alley_counts_only_inside_the_residential_areas(self):
        points = [
            {"id": "home", "lng": self.point[0], "lat": self.point[1], "link_max_m": 250.0},
            {"id": "yard", "lng": self.point[0], "lat": self.point[1]},
        ]
        estate = self.areas([[26.004, 44.3995], [26.006, 44.3995], [26.006, 44.402], [26.004, 44.402], [26.004, 44.3995]])
        self.assertEqual(list(route.link_points(self.graph, points, areas=estate)), ["home"])
        self.assertEqual(list(route.link_points(self.graph, points)), [])

    def test_a_longer_alley_leaving_the_residential_area_is_dropped(self):
        point = [{"id": "home", "lng": self.point[0], "lat": self.point[1], "link_max_m": 250.0}]
        half = self.areas([[26.004, 44.4008], [26.006, 44.4008], [26.006, 44.402], [26.004, 44.402], [26.004, 44.4008]])
        self.assertEqual(route.link_points(self.graph, point, areas=half), {})

    def test_a_short_alley_needs_no_residential_area(self):
        entities, south = neighbourhood()
        alley = joined(street("alley", {"highway": "service", "access": "private"}, [(26.005, 44.4), (26.005, 44.4008)]), 0, south["nodes"][5])
        graph = route.build_street_graph([*entities, alley])
        point = [{"id": "home", "lng": 26.0052, "lat": 44.4008, "link_max_m": 250.0}]
        self.assertEqual(list(route.link_points(graph, point)), ["home"])


class ReadPointsTest(unittest.TestCase):
    def test_reads_the_optional_budget_and_radius_columns(self):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "points.csv"
            path.write_text("id,lng,lat,link_max_m,radius_m\na,26.1,44.4,250,\nb,26.2,44.5,,400\n", encoding="utf-8")
            self.assertEqual(
                route.read_points(path),
                [
                    {"id": "a", "lng": 26.1, "lat": 44.4, "link_max_m": 250.0},
                    {"id": "b", "lng": 26.2, "lat": 44.5, "radius_m": 400.0},
                ],
            )


def railway(identifier, points, **tags):
    return {
        "kind": "w",
        "id": identifier,
        "tags": {"railway": "rail", **tags},
        "nodes": [(f"{identifier}-{index}", lng, lat) for index, (lng, lat) in enumerate(points)],
    }


CELL = (26.005, 44.4009)


class FallbackPointsTest(unittest.TestCase):
    def test_projects_the_cell_on_its_nearest_streets(self):
        entities, _ = neighbourhood()
        graph = route.build_street_graph(entities)
        found = route.fallback_points(graph, CELL, 3, 150)
        self.assertEqual([item["street"] for item in found], ["way:south", "way:north"])
        self.assertAlmostEqual(found[0]["lat"], 44.4, places=6)
        self.assertAlmostEqual(found[0]["distance_m"], 99.5, delta=1)

    def test_keeps_only_the_requested_number_of_streets(self):
        entities, _ = neighbourhood()
        graph = route.build_street_graph(entities)
        self.assertEqual([item["street"] for item in route.fallback_points(graph, CELL, 1, 150)], ["way:south"])

    def test_skips_a_street_behind_a_railway(self):
        entities, _ = neighbourhood()
        tracks = railway("tracks", [(25.99, 44.4004), (26.02, 44.4004)])
        graph = route.build_street_graph([*entities, tracks])
        self.assertEqual([item["street"] for item in route.fallback_points(graph, CELL, 3, 150)], ["way:north"])
        self.assertFalse(any(a.startswith("tracks") for a, _, _, _ in graph["edges"]))

    def test_skips_streets_behind_trunk_roads_and_rivers(self):
        entities, _ = neighbourhood()
        trunk = street("trunk", {"highway": "trunk"}, [(25.99, 44.4004), (26.02, 44.4004)])
        river = {**railway("river", [(25.99, 44.4014), (26.02, 44.4014)]), "tags": {"waterway": "river"}}
        graph = route.build_street_graph([*entities, trunk, river])
        self.assertEqual(route.fallback_points(graph, CELL, 3, 150), [])

    def test_a_railway_on_a_bridge_or_in_a_tunnel_is_no_barrier(self):
        entities, _ = neighbourhood()
        viaduct = railway("viaduct", [(25.99, 44.4006), (26.02, 44.4006)], bridge="yes")
        tunnel = railway("tunnel", [(25.99, 44.4014), (26.02, 44.4014)], tunnel="yes")
        graph = route.build_street_graph([*entities, viaduct, tunnel])
        streets = [item["street"] for item in route.fallback_points(graph, CELL, 3, 150)]
        self.assertEqual(streets, ["way:south", "way:north"])

    def test_ignores_private_alleys_and_streets_beyond_the_limit(self):
        entities, south = neighbourhood()
        alley = joined(street("alley", {"highway": "service", "access": "private"}, [(26.005, 44.4), (26.005, 44.4012)]), 0, south["nodes"][5])
        graph = route.build_street_graph([*entities, alley])
        self.assertEqual([item["street"] for item in route.fallback_points(graph, CELL, 3, 110)], ["way:south"])

    def test_streets_with_the_same_name_count_once(self):
        entities, _ = neighbourhood()
        named = [{**way, "tags": {**way["tags"], "name": "Strada Lungă"}} if way["id"] in ("south", "north") else way for way in entities]
        graph = route.build_street_graph(named)
        self.assertEqual([item["street"] for item in route.fallback_points(graph, CELL, 3, 150)], ["name:strada lungă"])


class FallbackCandidatesTest(unittest.TestCase):
    settings = {"stop_within_m": 200, "streets": 3, "max_m": 150, "detour_factor": 1.3}

    def setUp(self):
        entities, _ = neighbourhood()
        self.graph = route.build_street_graph(entities)
        self.cell = {"id": "c", "lng": CELL[0], "lat": CELL[1]}
        self.stop = {"id": "s", "lng": 26.006, "lat": 44.4, "radius_m": 400.0}

    def candidates(self, walk_rows, stops):
        return route.fallback_candidates(self.graph, [self.cell], walk_rows, stops, self.settings, 4.5)

    def test_a_cell_without_access_next_to_a_served_stop_starts_from_nearby_streets(self):
        extra, owners, chosen = self.candidates([("c", "s", 6.0)], [self.stop])
        self.assertEqual([item["id"] for item in extra], ["c#fallback1", "c#fallback2"])
        owner, minutes = owners["c#fallback1"]
        self.assertEqual(owner, "c")
        self.assertAlmostEqual(minutes, 99.5 * 1.3 / 75, delta=0.02)
        self.assertEqual([row[:3] for row in chosen], [("c", 1, "way:south"), ("c", 2, "way:north")])

    def test_a_cell_that_already_reaches_a_served_stop_keeps_its_centre(self):
        self.assertEqual(self.candidates([("c", "s", 5.0)], [self.stop])[0], [])

    def test_a_stop_without_departures_neither_counts_nor_triggers(self):
        silent = {**self.stop, "radius_m": 0.0}
        self.assertEqual(self.candidates([("c", "s", 1.0)], [silent])[0], [])

    def test_a_served_stop_farther_than_the_trigger_distance_does_not_trigger(self):
        far = {**self.stop, "lng": 26.009, "lat": 44.4}
        self.assertEqual(self.candidates([], [far])[0], [])


class CandidatePointsTest(unittest.TestCase):
    def test_adds_each_exit_with_its_walking_minutes(self):
        points = [{"id": "a", "lng": 1.0, "lat": 2.0}, {"id": "b", "lng": 3.0, "lat": 4.0}]
        links = {"a": [{"lng": 1.1, "lat": 2.1, "link_m": 150.0, "path": []}]}
        candidates, owners, exits = route.candidate_points(points, links, 4.5)
        self.assertEqual([item["id"] for item in candidates], ["a", "a#exit1", "b"])
        self.assertEqual(owners["a#exit1"], ("a", 2.0))
        self.assertEqual(owners["b"], ("b", 0.0))
        self.assertEqual(list(exits), ["a#exit1"])


class FastestTest(unittest.TestCase):
    owners = {"a": ("a", 0.0), "a#exit1": ("a", 2.0), "b": ("b", 0.0)}

    def test_keeps_the_quickest_start_of_each_point(self):
        best = route.fastest(
            [("a", "s", 9.0), ("a#exit1", "s", 3.0), ("a", "t", 4.0), ("a#exit1", "t", math.nan), ("b", "s", None)],
            self.owners,
        )
        self.assertEqual(best, {("a", "s"): (5.0, "a#exit1"), ("a", "t"): (4.0, "a")})



class FoldIntoMatrixTest(unittest.TestCase):
    owners = {"a": ("a", 0.0), "a#exit1": ("a", 2.0), "b": ("b", 0.0)}

    def fold(self, *batches):
        slots = route.matrix_slots(["a", "b"], self.owners)
        cells = route.empty_matrix(2)
        for batch in batches:
            route.fold_into_matrix(cells, 2, slots, batch)
        data = route.matrix_bytes(cells, 2)
        return [int.from_bytes(data[index : index + 2], "big") for index in range(0, len(data), 2)]

    def test_adds_the_exit_minutes_of_both_ends(self):
        values = self.fold([("b", "a#exit1", 3.0), ("b", "a", 10.0), ("a#exit1", "b", 6.4), ("a", "b", 9.0)])
        self.assertEqual(values, [0, 8, 5, 0])

    def test_keeps_the_quickest_start_across_origin_batches(self):
        values = self.fold([("a", "b", 9.0), ("b", "a", math.nan)], [("a#exit1", "b", 4.0), ("b", "a", None)])
        self.assertEqual(values, [0, 6, route.UNREACHABLE, 0])

    def test_adds_both_exit_minutes_before_the_route_minutes(self):
        owners = {"a": ("a", 0.0), "a#exit1": ("a", 112.7 / 75), "b": ("b", 0.0), "b#exit1": ("b", 74.8 / 75)}
        slots = route.matrix_slots(["a", "b"], owners)
        cells = route.empty_matrix(2)
        route.fold_into_matrix(cells, 2, slots, [("a#exit1", "b#exit1", 1.0)])
        self.assertEqual(cells[1], 4)

    def test_ignores_points_outside_the_order(self):
        values = self.fold([("a", "zzz", 3.0), ("zzz", "b", 1.0)])
        self.assertEqual(values, [0, route.UNREACHABLE, route.UNREACHABLE, 0])


class OwnedItinerariesTest(unittest.TestCase):
    def test_reports_the_quickest_start_under_the_point_with_the_alley(self):
        owners = {"a": ("a", 0.0), "a#exit1": ("a", 2.0)}
        exits = {"a#exit1": {"path": [[0, 0], [1, 1], [2, 2]]}}
        rows = [("a", "d", 15.0, 5.0, 10.0, 0, "8"), ("a#exit1", "d", 1.0, 2.0, 10.0, 0, "33")]
        legs = [
            ("a", "d", "best", 0, "walk", "", "[[0,0],[5,5]]"),
            ("a#exit1", "d", "best", 0, "transit", "33", "[[2,2],[3,3]]"),
            ("a#exit1", "d", "best", 1, "walk", "", "[[3,3],[4,4]]"),
        ]
        itineraries, paths = route.owned_itineraries(rows, legs, owners, exits)
        self.assertEqual(itineraries, [("a", "d", 3.0, 2.0, 10.0, 0, "33")])
        self.assertEqual(
            paths,
            [
                ("a", "d", "best", 0, "walk", "", "[[0,0],[1,1],[2,2]]"),
                ("a", "d", "best", 1, "transit", "33", "[[2,2],[3,3]]"),
                ("a", "d", "best", 2, "walk", "", "[[3,3],[4,4]]"),
            ],
        )

    def test_prepends_the_alley_to_a_first_walk(self):
        owners = {"a#exit1": ("a", 1.0)}
        exits = {"a#exit1": {"path": [[0, 0], [1, 1]]}}
        _, paths = route.owned_itineraries(
            [("a#exit1", "d", 4.0, 0.0, 0.0, 0, "")],
            [("a#exit1", "d", "walk", 0, "walk", "", "[[1,1],[2,2]]")],
            owners,
            exits,
        )
        self.assertEqual(paths, [("a", "d", "walk", 0, "walk", "", "[[0,0],[1,1],[2,2]]")])


if __name__ == "__main__":
    unittest.main()
