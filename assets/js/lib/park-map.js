// The base map shared by /map and /tour. Data comes from scripts/build_map_data.sh.

export const DATA = "/map/data/";

const COLORS = {
    ink: "#0D2F0C",
    trail: "#A23E12",
    water: "#8FBCCB",
    wood: "#536942",
    street: "#FFFFFF",
    building: "#D9DCD1",
    parking: "#E4E7DD",
};

const ROAD_METRES = {
    primary: 17, secondary: 15, tertiary: 12, residential: 8, service: 4.5,
};

// Place names that help people get their bearings. `turn` is degrees clockwise.
const LABELS = [
    { at: [41.952755, -87.79870], text: "W Irving Park Rd", turn: -1, kind: "street" },
    { at: [41.95395, -87.79637], text: "N Oak Park Ave", turn: 76, kind: "street" },
    { at: [41.95558, -87.80372], text: "W Forest Preserve Dr", turn: -27, kind: "street" },
    { at: [41.95455, -87.79985], text: "Chicago-Read<br>Mental Health Center", kind: "area" },
    { at: [41.95340, -87.80405], text: "Woodland", kind: "nature" },
    { at: [41.95434, -87.80300], text: "Wetland", kind: "water" },
    { at: [41.95403, -87.80460], text: "Pond", kind: "water" },
];

async function load(name) {
    const response = await fetch(DATA + name);
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return response.json();
}

// Draws the natural area in `elementId`. Returns at once with { map, reset,
// ready }; `ready` resolves to { terrain, aerials }, the corners of those images,
// once the data is drawn.
export function createParkMap(elementId, options = {}) {
    const map = L.map(elementId, {
        zoomSnap: 0.25,
        minZoom: 15,
        maxZoom: 21,
        maxBounds: [[41.9490, -87.8090], [41.9585, -87.7920]],
        maxBoundsViscosity: 0.8,
        ...options,
    });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    map.attributionControl.addAttribution(
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    );
    map.attributionControl.addAttribution("Trails: DRNA PAC survey, 2026");
    map.attributionControl.addAttribution("Terrain: Cook County LiDAR, 2022");

    // Bottom to top. Extra layers such as elevation go in "data".
    ["terrain", "context", "data", "boundary", "trails", "labels"].forEach((name, i) => {
        const pane = map.createPane(name);
        pane.style.zIndex = 210 + i * 10;
        if (name !== "data") pane.style.pointerEvents = "none";
    });

    // Zoomed out (as a phone starts), icons shrink and minor labels drop away.
    const markFar = () => map.getContainer().classList.toggle("is-far", map.getZoom() < 16.75);
    map.on("zoomend", markFar);

    let home = L.latLngBounds([[41.95283, -87.80486], [41.95483, -87.79645]]);
    let moved = false;
    let zooming = false;
    map.on("zoomstart", () => { zooming = true; });
    map.on("zoomend", () => { zooming = false; });
    const reset = () => {
        moved = false;
        const fit = () => map.fitBounds(home, { padding: [16, 16], animate: false });
        // A zoom still animating would finish afterwards and undo the reset.
        if (zooming) map.once("zoomend", fit);
        else fit();
    };
    reset();

    // Refit when the phone is turned or the window resized, until someone takes over.
    map.on("dragstart", () => { moved = true; });
    ["wheel", "touchstart", "keydown", "click"].forEach((type) =>
        map.getContainer().addEventListener(type, () => { moved = true; }, { passive: true }));
    map.on("resize", () => { if (!moved) reset(); });

    LABELS.forEach(({ at, text, turn = 0, kind }) => {
        L.marker(at, {
            pane: "labels",
            interactive: false,
            keyboard: false,
            icon: L.divIcon({
                className: "",
                iconSize: [0, 0],
                html: `<span class="park-label park-label-${kind}" style="--turn:${turn}deg" aria-hidden="true">${text}</span>`,
            }),
        }).addTo(map);
    });

    const ready = Promise.all(
        ["bounds.json", "context.geojson", "boundary.geojson", "trails.geojson"].map(load),
    ).then(([images, context, boundary, trails]) => {
        L.imageOverlay(DATA + "hillshade.webp", images.terrain, { pane: "terrain" }).addTo(map);
        drawContext(map, context);

        // A pale line underneath keeps the dashes visible over dark photos.
        [
            { color: "#FFFFFF", weight: 4.5, opacity: 0.55 },
            { color: COLORS.ink, weight: 2.5, opacity: 0.85, dashArray: "8 5" },
        ].forEach((style) => L.geoJSON(boundary, {
            pane: "boundary", interactive: false, style: { ...style, fill: false },
        }).addTo(map));

        drawTrails(map, trails);
        home = L.geoJSON(boundary).getBounds();
        if (!moved) reset();
        return images;
    });

    return { map, reset, ready };
}

function drawContext(map, context) {
    const renderer = L.canvas({ pane: "context", padding: 0.4 });
    const base = { pane: "context", renderer, interactive: false };
    const pixelsPerMetre = () =>
        256 * 2 ** map.getZoom() / (40075017 * Math.cos(41.9535 * Math.PI / 180));

    const of = (...kinds) => ({
        type: "FeatureCollection",
        features: context.features.filter((f) => kinds.includes(f.properties.kind)),
    });
    const area = (kind, fillColor, fillOpacity) =>
        L.geoJSON(of(kind), { ...base, style: { stroke: false, fillColor, fillOpacity } }).addTo(map);

    area("parking", COLORS.parking, 1);
    area("wood", COLORS.wood, 0.3);
    area("wetland", COLORS.water, 0.45);
    area("water", COLORS.water, 1);
    const stream = L.geoJSON(of("stream"), {
        ...base, style: { color: COLORS.water, lineCap: "round" },
    }).addTo(map);

    const roads = of(...Object.keys(ROAD_METRES));
    const casing = L.geoJSON(roads, { ...base, style: { color: "#C9CEC0" } }).addTo(map);
    const surface = L.geoJSON(roads, { ...base, style: { color: COLORS.street } }).addTo(map);
    L.geoJSON(of("building"), {
        ...base, style: { color: "#C3C8B9", weight: 0.75, fillColor: COLORS.building, fillOpacity: 1 },
    }).addTo(map);

    const resize = () => {
        const scale = pixelsPerMetre();
        const width = (f) => Math.max(1, ROAD_METRES[f.properties.kind] * scale);
        casing.setStyle((f) => ({ weight: width(f) + 1.5 }));
        surface.setStyle((f) => ({ weight: width(f) }));
        stream.setStyle({ weight: Math.max(1.5, 1.6 * scale) });
    };
    resize();
    map.on("zoomend", resize);
}

function drawTrails(map, trails) {
    const line = (color) => L.geoJSON(trails, {
        pane: "trails", interactive: false, style: { color, lineCap: "round", lineJoin: "round" },
    }).addTo(map);
    const casing = line("#FFFFFF");
    const core = line(COLORS.trail);

    const resize = () => {
        const weight = Math.min(8, Math.max(2.5, 3.5 * 1.35 ** (map.getZoom() - 17)));
        casing.setStyle({ weight: weight + 3 });
        core.setStyle((f) => ({
            weight,
            dashArray: f.properties.unfinished ? `0.1 ${weight * 2}` : null,
        }));
    };
    resize();
    map.on("zoomend", resize);
}

// Follows the visitor's position until the returned function is called.
export function followLocation(map, { onFound, onError } = {}) {
    let marker, circle;

    const found = (e) => {
        marker?.remove();
        circle?.remove();
        const feet = Math.round(e.accuracy * 3.28084);
        circle = L.circle(e.latlng, {
            radius: e.accuracy, color: "#1F5FA8", weight: 1, fillOpacity: 0.12, interactive: false,
        }).addTo(map);
        marker = L.marker(e.latlng, {
            title: "Your location",
            alt: "Your location",
            zIndexOffset: 1000,
            icon: L.divIcon({ className: "here-marker", iconSize: [18, 18] }),
        }).addTo(map).bindPopup(`You are within ${feet} ft of here.`);
        onFound?.(e);
    };
    const failed = (e) => onError?.(e);

    map.on("locationfound", found);
    map.on("locationerror", failed);
    map.locate({ watch: true, enableHighAccuracy: true });

    return () => {
        map.stopLocate();
        map.off("locationfound", found);
        map.off("locationerror", failed);
        marker?.remove();
        circle?.remove();
    };
}
