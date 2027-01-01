import { DATA, createParkMap, followLocation } from "./lib/park-map.js";

const element = document.getElementById("map");
const status = document.getElementById("map-status");
const { map, reset, ready } = createParkMap("map");

ready.catch((error) => {
    console.error(error);
    status.textContent = "Part of the map couldn't be loaded. Try refreshing the page.";
});

// --- Places ---

const ICONS = {
    parking: '<path d="M8 19V5h5a4.5 4.5 0 0 1 0 9H8" fill="none" stroke="currentColor" stroke-width="3"/>',
    art: '<path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z" fill="currentColor"/>',
    bridge: '<path d="M2 16c5-7 15-7 20 0M2 9c5-7 15-7 20 0M6 6v7M12 4v7M18 6v7" fill="none" stroke="currentColor" stroke-width="2"/>',
    bench: '<path d="M3 8h18M3 13h18M6 13v6M18 13v6" fill="none" stroke="currentColor" stroke-width="2.6"/>',
    bus: '<path d="M5 4h14v13H5zM5 11h14M8 17v3M16 17v3" fill="none" stroke="currentColor" stroke-width="2.4"/>',
};

async function addPlaces() {
    const places = await (await fetch(element.dataset.places)).json();
    const markers = places.map(({ kind, name, latlng, note }) =>
        L.marker(latlng, {
            title: name,
            alt: name,
            icon: L.divIcon({
                className: "place-marker",
                iconSize: [28, 28],
                html: `<span class="place-dot place-${kind}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${ICONS[kind]}</svg></span>`,
            }),
        }).addTo(map).bindPopup(popupContent(name, note)));

    document.querySelectorAll("[data-place]").forEach((button) =>
        button.addEventListener("click", () => {
            element.scrollIntoView({ block: "center" });
            const marker = markers[button.dataset.place];
            map.setView(marker.getLatLng(), Math.max(map.getZoom(), 18), { animate: false });
            marker.openPopup();
        }));
}

function popupContent(name, ...rest) {
    const popup = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = name;
    popup.append(title);
    rest.filter(Boolean).forEach((part) => popup.append(document.createElement("br"), part));
    return popup;
}

addPlaces().catch(console.error);

// --- Buttons ---

// Next frame, so that a zoom clicked just before has started and reset can wait for it.
document.getElementById("reset-view").addEventListener("click", () => {
    requestAnimationFrame(reset);
    resetLayers();
});

// Back to how the map opens: every layer off, and photos at full strength.
function resetLayers() {
    const changed = (control) => control.dispatchEvent(new Event("change"));
    document.querySelectorAll("#layers input[type=checkbox]:checked").forEach((box) => {
        box.checked = false;
        changed(box);
    });
    const year = document.getElementById("aerial-year");
    if (year?.value) {
        year.value = "";
        document.getElementById("aerial-fade").value = 100;
        changed(year);
    }
}

const findMe = document.getElementById("find-me");
let stopFollowing = null;

function stop() {
    stopFollowing?.();
    stopFollowing = null;
    findMe.setAttribute("aria-pressed", "false");
}

findMe.addEventListener("click", () => {
    if (stopFollowing) {
        stop();
        status.textContent = "";
        return;
    }
    findMe.setAttribute("aria-pressed", "true");
    status.textContent = "Finding you…";
    let first = true;
    stopFollowing = followLocation(map, {
        onFound(e) {
            if (!first) return;
            first = false;
            if (L.latLngBounds(map.options.maxBounds).contains(e.latlng)) {
                map.setView(e.latlng, Math.max(map.getZoom(), 18));
                status.textContent = "Showing your location on the map.";
            } else {
                stop();
                status.textContent = "You're not near the natural area right now.";
            }
        },
        onError() {
            if (!first) return; // a dropped signal; keep the last position
            stop();
            status.textContent = "Couldn't get your location. Check that your browser is allowed to share it.";
        },
    });
});

// --- Layers ---

const panel = document.getElementById("layers");
const layersButton = document.getElementById("layers-button");

function showPanel(open) {
    panel.hidden = !open;
    layersButton.setAttribute("aria-expanded", String(open));
}

layersButton.addEventListener("click", () => showPanel(panel.hidden));
document.getElementById("layers-close").addEventListener("click", () => {
    showPanel(false);
    layersButton.focus();
});
panel.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    showPanel(false);
    layersButton.focus();
});

// Each layer is created the first time it's switched on.
function connectLayer(id, create) {
    const box = document.getElementById(`layer-${id}`);
    const legend = document.getElementById(`legend-${id}`);
    let layer;
    const update = async () => {
        if (legend) legend.hidden = !box.checked;
        try {
            layer ??= create();
            const made = await layer;
            if (box.checked) made.addTo(map);
            else made.remove();
        } catch (error) {
            console.error(error);
            layer = undefined;
            box.checked = false;
            if (legend) legend.hidden = true;
            status.textContent = "That layer couldn't be loaded. Please try again.";
        }
    };
    box.addEventListener("change", update);
    if (box.checked) update(); // browsers restore ticked boxes on reload
}

connectLayer("elevation", async () => {
    const { terrain } = await ready;
    return L.imageOverlay(`${DATA}elevation.webp`, terrain, { pane: "data", opacity: 0.85 });
});

connectLayer("tour", async () => {
    const { markers } = await (await fetch(element.dataset.tour)).json();
    // Numbered by position, like the list on /tour; the ids skip 6.
    return L.layerGroup(markers.map(({ popup, latlng }, i) => {
        const link = document.createElement("a");
        link.href = "/tour/";
        link.textContent = "Listen on the audio tour";
        return L.marker(latlng, {
            title: `Audio tour stop: ${popup}`,
            alt: `Audio tour stop: ${popup}`,
            zIndexOffset: 500,
            icon: L.divIcon({
                className: "place-marker",
                iconSize: [28, 28],
                html: `<span class="place-dot place-tour">${i + 1}</span>`,
            }),
        }).bindPopup(popupContent(popup, link));
    }));
});

// --- Historical aerials ---

const yearSelect = document.getElementById("aerial-year");
if (yearSelect) {
    const fade = document.getElementById("aerial-fade");
    const CREDIT = "1939 and 1961 photos: Illinois State Geological Survey";
    const photos = {};
    let shown = null;

    const update = async () => {
        const { aerials } = await ready;
        const year = yearSelect.value;
        document.getElementById("aerial-fade-label").hidden = !year;
        element.classList.toggle("has-photo", Boolean(year));
        shown?.remove();
        shown = null;
        status.textContent = "";
        if (!year) return;
        // Under the elevation colours, if both are on.
        photos[year] ??= L.imageOverlay(`${DATA}aerial-${year}.webp`, aerials, {
            pane: "data", zIndex: 0, attribution: CREDIT,
        }).on("error", () => {
            photos[year].remove();
            delete photos[year]; // so choosing it again retries
            if (yearSelect.value !== year) return;
            yearSelect.value = "";
            update().then(() => {
                status.textContent = `The ${year} photo couldn't be loaded. Please try again.`;
            });
        });
        shown = photos[year].setOpacity(fade.value / 100).addTo(map);
    };
    yearSelect.addEventListener("change", () => update().catch(console.error));
    fade.addEventListener("input", () => shown?.setOpacity(fade.value / 100));
    if (yearSelect.value) update().catch(console.error);
}
