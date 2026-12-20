"""Build static/map/data/ from the QGIS project. Run via build_map_data.sh."""

import io
import itertools
import json
import math
import sys
import urllib.request
from pathlib import Path

import numpy as np
from osgeo import gdal, ogr, osr
from PIL import Image
from scipy import ndimage

gdal.UseExceptions()
ogr.UseExceptions()

OUT = Path(__file__).resolve().parent.parent / "static/map/data"

# Wider than the natural area, so there's something to see when panning.
OSM_BBOX = (-87.8090, 41.9490, -87.7920, 41.9585)

# Local metres around the site, for measuring and snapping.
LON0, LAT0 = -87.8, 41.9535
M_LON = math.cos(math.radians(LAT0)) * 111320
M_LAT = 111132


def to_m(lon, lat):
    return ((lon - LON0) * M_LON, (lat - LAT0) * M_LAT)


def to_lonlat(p, digits=7):
    return [round(p[0] / M_LON + LON0, digits), round(p[1] / M_LAT + LAT0, digits)]


def length(points):
    return sum(math.dist(a, b) for a, b in itertools.pairwise(points))


def simplify(points, tolerance):
    """Ramer-Douglas-Peucker."""
    if len(points) < 3:
        return points
    a, b = points[0], points[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    d = math.hypot(dx, dy)

    def off(p):
        if d == 0:
            return math.dist(p, a)
        return abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / d

    i = max(range(1, len(points) - 1), key=lambda k: off(points[k]))
    if off(points[i]) <= tolerance:
        return [a, b]
    return simplify(points[: i + 1], tolerance)[:-1] + simplify(points[i:], tolerance)


def write(name, features):
    path = OUT / name
    path.write_text(
        json.dumps(
            {"type": "FeatureCollection", "features": features}, separators=(",", ":")
        )
        + "\n"
    )
    print(f"{name}: {len(features)} features, {path.stat().st_size / 1024:.0f} KB")


def feature(shape, coordinates, **properties):
    return {
        "type": "Feature",
        "properties": properties,
        "geometry": {"type": shape, "coordinates": coordinates},
    }


# --- Trails -----------------------------------------------------------------
#
# Trails.gpkg (19 July 2026) holds three walks that overlap and double back. The
# network is one pass over each stretch, cut where the paths meet. Points 200-249
# and 1387-1412 of track 1 had no RTK fix, so the other pass is used there.
#
# After a new survey, these junctions and point numbers need working out again.

JUNCTIONS = {  # metres east, north of (LON0, LAT0)
    "north-west bridge": (-117, 73),
    "north": (-156.5, 61),
    "middle": (-150, 38.5),
    "east": (-104.0, 4.2),
    "east bridge": (-83, 3.3),
    "south": (-120.0, -20.5),
    "small ring path": (-119.0, -27.5),
    "small ring": (-126.5, -30.5),
    "west": (-193, 16.4),
    "large ring west": (-180.6, 55.5),
    "large ring east": (-169.9, 57.5),
    "south-east": (205, -65.6),
    "Irving Park spur": (248, -64),
    "trailhead": (270, 73),
}

# Being built: drawn dashed, and left out of the trail length. It will run on to
# Irving Park Rd; resurvey it when it does.
UNFINISHED = {"Irving Park spur"}

STRETCHES = [  # track, first point, last point, from, to
    (1, 1, 36, "north-west bridge", "north"),
    (1, 36, 52, "north", "middle"),
    (1, 52, 105, "middle", "east"),
    (1, 105, 127, "east", "east bridge"),
    (1, 146, 167, "east", "south"),
    (1, 167, 172, "south", "small ring path"),
    (1, 1007, 1012, "small ring path", "small ring"),
    (1, 1012, 1045, "small ring", "small ring"),
    (1, 772, 1007, "south-east", "small ring path"),
    (1, 439, 556, "south-east", "trailhead"),
    (1, 684, 728, "south-east", "Irving Park spur"),
    (3, 4, 43, "middle", "west"),
    (3, 43, 109, "west", "south"),
    (2, 0, 14, "north", "large ring east"),
    (2, 14, 39, "large ring east", "large ring west"),
    (1, 1541, 1554, "large ring west", "large ring east"),
    (2, 39, 366, "large ring west", "west"),
]


def build_trails(qgis):
    db = gdal.OpenEx(str(qgis / "Trails.gpkg"), gdal.OF_VECTOR)
    tracks = {}
    for n in (1, 2, 3):
        rows = db.ExecuteSQL(
            "SELECT longitude, latitude, fix_id FROM TrackPoints "
            f"WHERE name = 'Track {n}' ORDER BY ID"
        )
        tracks[n] = [(to_m(r.GetField(0), r.GetField(1)), r.GetField(2)) for r in rows]

    features, total = [], 0
    for n, i, j, a, b in STRETCHES:
        part = tracks[n][i : j + 1]
        if any(fix != 4 for _, fix in part):
            raise SystemExit(f"{a} to {b}: includes points without an RTK fix")
        points = [p for p, _ in part]
        for end, name in ((points[0], a), (points[-1], b)):
            if math.dist(end, JUNCTIONS[name]) > 5:
                raise SystemExit(f"{a} to {b}: does not meet junction {name!r}")
        points[0], points[-1] = JUNCTIONS[a], JUNCTIONS[b]
        # A three-second average takes out the sway of walking.
        points = (
            points[:1]
            + [
                (sum(p[0] for p in w) / 3, sum(p[1] for p in w) / 3)
                for w in zip(points, points[1:], points[2:])
            ]
            + points[-1:]
        )
        unfinished = b in UNFINISHED
        if not unfinished:
            total += length(points)
        features.append(
            feature(
                "LineString",
                [to_lonlat(p) for p in simplify(points, 0.3)],
                name=f"{a} to {b}",
                metres=round(length(points)),
                **({"unfinished": True} if unfinished else {}),
            )
        )
    write("trails.geojson", features)
    print(f"  total trail: {total:.0f} m = {total / 1609.344:.2f} miles")


# --- Boundary ---------------------------------------------------------------


def build_boundary(qgis):
    db = gdal.OpenEx(str(qgis / "boundaries/New GeoPackage.gpkg"), gdal.OF_VECTOR)
    layer = db.GetLayerByName("boundary_manual-using-plugin")
    row = layer.GetNextFeature()  # must outlive the geometry borrowed from it
    geom = row.GetGeometryRef().Clone()
    acres = geom.Area() / 43560  # US survey feet
    wgs84 = osr.SpatialReference()
    wgs84.ImportFromEPSG(4326)
    wgs84.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    geom.TransformTo(wgs84)
    ring = [[round(x, 7), round(y, 7)] for x, y in geom.GetGeometryRef(0).GetPoints(2)]
    write("boundary.geojson", [feature("Polygon", [ring], acres=round(acres, 2))])
    print(f"  {acres:.2f} acres")


# --- Surroundings, from OpenStreetMap ---------------------------------------


def build_context(extract):
    if extract:
        data = json.loads(Path(extract).read_text())
    else:
        url = "https://api.openstreetmap.org/api/0.6/map.json?bbox=" + ",".join(
            map(str, OSM_BBOX)
        )
        with urllib.request.urlopen(url, timeout=120) as response:
            data = json.load(response)

    nodes, ways, relations = {}, {}, []
    for e in data["elements"]:
        if e["type"] == "node":
            nodes[e["id"]] = to_m(e["lon"], e["lat"])
        elif e["type"] == "way":
            ways[e["id"]] = e
        else:
            relations.append(e)

    tags = {i: dict(w.get("tags", {})) for i, w in ways.items()}
    for r in relations:  # e.g. a building drawn as several outlines
        t = r.get("tags", {})
        if t.get("type") == "multipolygon" and "building" in t:
            for m in r["members"]:
                if m["type"] == "way" and m["role"] == "outer" and m["ref"] in tags:
                    tags[m["ref"]].setdefault("building", "yes")

    def classify(t, closed):
        if closed:
            if "building" in t:
                return "building"
            if t.get("amenity") == "parking":
                return "parking"
            if t.get("natural") in ("wood", "wetland", "water"):
                return t["natural"]
        if t.get("waterway") == "stream" and "tunnel" not in t:
            return "stream"
        highway = t.get("highway", "").removesuffix("_link")
        if highway in ("primary", "secondary", "tertiary", "residential"):
            return highway
        if highway == "service" and t.get("service") != "parking_aisle":
            return "service"
        return None

    west, south = to_m(*OSM_BBOX[:2])
    east, north = to_m(*OSM_BBOX[2:])
    features = []
    for i, way in ways.items():
        points = [nodes[n] for n in way["nodes"] if n in nodes]
        closed = way["nodes"][0] == way["nodes"][-1] and len(points) > 3
        kind = classify(tags[i], closed)
        inside = any(west < x < east and south < y < north for x, y in points)
        if not kind or not inside:
            continue
        points = [to_lonlat(p, 6) for p in simplify_ring(points, closed)]
        name = tags[i].get("name") if kind not in ("building", "service") else None
        properties = {"kind": kind, **({"name": name} if name else {})}
        is_area = kind in ("building", "parking", "wood", "wetland", "water")
        features.append(
            feature(
                "Polygon" if is_area else "LineString",
                [points] if is_area else points,
                **properties,
            )
        )
    write("context.geojson", features)


def simplify_ring(points, closed):
    if not closed:
        return simplify(points, 0.5)
    half = len(points) // 2
    return simplify(points[: half + 1], 0.5)[:-1] + simplify(points[half:], 0.5)


# --- Terrain ----------------------------------------------------------------


def build_terrain(qgis):
    source = gdal.Open(
        str(qgis / "elevation/LAS_Tiles_12759250_and_13009250_all_dem.tif")
    )
    gdal.SetConfigOption("GTIFF_SRS_SOURCE", "EPSG")
    web = gdal.Warp(
        "",
        source,
        format="MEM",
        srcSRS="EPSG:6455",
        dstSRS="EPSG:3857",
        xRes=0.41,
        yRes=0.41,
        resampleAlg="bilinear",
        dstNodata=-9999,
    )
    dem = web.ReadAsArray().astype("float64")
    valid = dem > 0
    x0, dx, _, y0, _, dy = web.GetGeoTransform()
    h, w = dem.shape
    print(f"  terrain {w}x{h}, {valid.mean():.0%} has data")

    # Fill holes (buildings, water) from the nearest ground.
    nearest = ndimage.distance_transform_edt(
        ~valid, return_distances=False, return_indices=True
    )
    dem = dem[tuple(nearest)]
    smooth = ndimage.gaussian_filter(dem, 2.0)

    # Light from several directions, exaggerated: the site is only ~12 ft tall.
    foot = 0.41 * math.cos(math.radians(LAT0)) / 0.3048
    gy, gx = np.gradient(smooth, foot)
    gx, gy = gx * 5, -gy * 5
    shade = np.zeros_like(smooth)
    altitude = math.radians(45)
    for azimuth, weight in ((315, 0.5), (270, 0.2), (0, 0.2), (45, 0.1)):
        a = math.radians(azimuth)
        light = math.sin(altitude) - (gx * math.sin(a) + gy * math.cos(a)) * math.cos(
            altitude
        )
        shade += weight * np.clip(light / np.sqrt(1 + gx**2 + gy**2), 0, 1)

    # Full strength inside the boundary, fainter around it, gone at the data's edge.
    mask = gdal.GetDriverByName("MEM").Create("", w, h, 1, gdal.GDT_Byte)
    mask.SetGeoTransform(web.GetGeoTransform())
    mask.SetProjection(web.GetProjection())
    boundary = gdal.OpenEx(str(OUT / "boundary.geojson"), gdal.OF_VECTOR)
    boundary = gdal.VectorTranslate("", boundary, format="MEM", dstSRS="EPSG:3857")
    gdal.RasterizeLayer(mask, [1], boundary.GetLayer(0), burn_values=[1])
    beyond = ndimage.distance_transform_edt(mask.ReadAsArray() == 0)
    edge = np.minimum(
        np.minimum(np.arange(h), np.arange(h)[::-1])[:, None],
        np.minimum(np.arange(w), np.arange(w)[::-1])[None, :],
    )

    def fade(x):  # smooth 0 to 1
        x = np.clip(x, 0, 1)
        return x * x * (3 - 2 * x)

    alpha = (1 - 0.6 * fade(beyond / 60)) * fade(edge / 90)
    clipped = fade(1 - beyond / 4)

    stops = np.array([0.35, 0.62, 0.71, 0.80, 0.97])
    colours = np.array(
        [
            (96, 120, 78),
            (186, 202, 168),
            (221, 230, 210),
            (236, 241, 229),
            (252, 253, 248),
        ],
        float,
    )
    save_image("hillshade.webp", shade, stops, colours, alpha, quality=72)

    # Plasma, as in the QGIS project, in 2 ft steps with a hint of shading.
    bands = [633, 635, 637, 639, 641, 643, 645]
    plasma = np.array(
        [
            (13, 8, 135),
            (83, 2, 164),
            (139, 10, 165),
            (185, 50, 137),
            (219, 92, 104),
            (244, 136, 73),
            (254, 188, 43),
            (240, 249, 33),
        ],
        float,
    )
    rgb = plasma[np.digitize(smooth, bands, right=True)]
    rgb *= np.clip(0.55 + 0.64 * shade, 0.6, 1.12)[..., None]
    write_webp("elevation.webp", np.clip(rgb, 0, 255), clipped, quality=72)

    def unproject(x, y):
        r = 6378137.0
        return [
            round(math.degrees(2 * math.atan(math.exp(y / r)) - math.pi / 2), 7),
            round(math.degrees(x / r), 7),
        ]

    bounds = [unproject(x0, y0 + h * dy), unproject(x0 + w * dx, y0)]
    (OUT / "bounds.json").write_text(
        json.dumps(
            {
                "terrain": bounds,
                "aerials": [[OSM_BBOX[1], OSM_BBOX[0]], [OSM_BBOX[3], OSM_BBOX[2]]],
            }
        )
        + "\n"
    )


# --- Historical aerials -----------------------------------------------------
#
# Matt aligned these in ArcGIS Online. The web map keeps the fitted transform
# (pixel to Web Mercator) with each photo, so nothing needs redoing here.

WEB_MAP = (
    "https://www.arcgis.com/sharing/rest/content/items/d18ca636a0fd43ef8e45d049e02f5f0e"
)
AERIAL_PIXEL = 0.9  # Web Mercator units, about 0.67 m: the detail in the 1939 photo
# Small corrections (about 3 m) to the ArcGIS alignment, which used four control points.
# Fitted to about 100 places per photo where houses and streets still match USGS imagery.
# Projective, in Web Mercator units east and south of OSM_BBOX's north-west corner: from
# the right position to where the ArcGIS alignment puts it. If a photo is realigned in
# ArcGIS, remove its entry.
AERIAL_CORRECTION = {
    "1939": [
        [0.9938102734, -0.003077109931, -1.256334805],
        [0.0001269361124, 0.9891198208, 6.015877599],
        [-3.668755929e-07, -5.4284368e-06, 1],
    ],
    "1961": [
        [1.001832118, -0.00122079581, -2.075023025],
        [-0.0005622649866, 1.001394058, 3.128980299],
        [8.11592499e-08, 1.365120726e-07, 1],
    ],
}


def mercator(lon, lat):
    r = 6378137.0
    return r * math.radians(lon), r * math.log(
        math.tan(math.pi / 4 + math.radians(lat) / 2)
    )


def build_aerials():
    def fetch(url):
        with urllib.request.urlopen(url, timeout=120) as response:
            return response.read()

    west, south = mercator(*OSM_BBOX[:2])
    east, north = mercator(*OSM_BBOX[2:])
    width = round((east - west) / AERIAL_PIXEL)
    height = round((north - south) / AERIAL_PIXEL)
    x = west + (np.arange(width) + 0.5) * AERIAL_PIXEL
    y = north - (np.arange(height) + 0.5) * AERIAL_PIXEL
    x, y = np.meshgrid(x, y)

    layers = json.loads(fetch(WEB_MAP + "/data?f=json"))["operationalLayers"]
    for layer in layers:
        if layer.get("layerType") != "MediaLayer":
            continue
        year = layer["title"][:4]
        g = layer["georeference"]
        if g["spatialReference"]["latestWkid"] != 3857:
            raise SystemExit(f"{year}: expected Web Mercator")
        a, b, c, d, e, f, p, q = g["coefficients"]
        inverse = np.linalg.inv([[a, b, c], [d, e, f], [p, q, 1]])
        from_corner = np.array([[1, 0, west], [0, -1, north], [0, 0, 1]])
        inverse = inverse @ from_corner @ AERIAL_CORRECTION.get(year, np.eye(3))
        u, v, w = np.tensordot(
            inverse, np.stack([x - west, north - y, np.ones_like(x)]), axes=1
        )

        # Pillow, because the JPEG driver in QGIS's GDAL doesn't load from here.
        photo = Image.open(
            io.BytesIO(fetch(WEB_MAP + "/" + layer["url"].removeprefix("./")))
        )
        if photo.size != (g["width"], g["height"]):
            raise SystemExit(f"{year}: photo is not the size it was aligned at")
        grey = np.asarray(photo.convert("L"), dtype="float32")
        image = ndimage.map_coordinates(
            grey, [v / w - 0.5, u / w - 0.5], order=1, cval=255
        )
        low, high = np.percentile(image, (0.5, 99.5))
        image = np.clip((image - low) / (high - low), 0, 1) * 255
        write_webp(
            f"aerial-{year}.webp",
            np.repeat(image[..., None], 3, axis=2),
            np.ones_like(image),
            quality=60,
        )


def save_image(name, values, stops, colours, alpha, quality):
    rgb = np.stack([np.interp(values, stops, colours[:, c]) for c in range(3)], axis=-1)
    write_webp(name, rgb, alpha, quality)


def write_webp(name, rgb, alpha, quality):
    h, w = alpha.shape
    memory = gdal.GetDriverByName("MEM").Create("", w, h, 4, gdal.GDT_Byte)
    for c in range(3):
        memory.GetRasterBand(c + 1).WriteArray(rgb[..., c].round().astype("uint8"))
    memory.GetRasterBand(4).WriteArray((alpha * 255).round().astype("uint8"))
    memory.GetRasterBand(4).SetColorInterpretation(gdal.GCI_AlphaBand)
    gdal.SetConfigOption("GDAL_PAM_ENABLED", "NO")
    gdal.GetDriverByName("WEBP").CreateCopy(
        str(OUT / name), memory, options=[f"QUALITY={quality}"]
    )
    print(f"{name}: {(OUT / name).stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(
            "usage: build_map_data.sh QGIS_PROJECT_DIR [OSM_EXTRACT] | --aerials"
        )
    if sys.argv[1] == "--aerials":
        build_aerials()
        raise SystemExit
    project = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    build_trails(project)
    build_boundary(project)
    build_context(sys.argv[2] if len(sys.argv) > 2 else None)
    build_terrain(project)
