import { createParkMap, followLocation } from "./lib/park-map.js";

const { map, ready } = createParkMap("map");
ready.catch(console.error);

const markers = {};

async function init() {
    const data = await (await fetch("data.json")).json();

    data.markers.forEach((item) => {
        markers[item.id] = L.marker(item.latlng, { title: item.popup, alt: item.popup })
            .addTo(map)
            .bindPopup(item.popup)
            .on("click", () => window.drnaAudioTour.play(item.id));
    });
}
init();

followLocation(map);

window.drnaMap = {
    showSelected(id) {
        id = typeof id == "number" ? id : parseInt(id.dataset.markerId);
        markers[id].openPopup();
    },
};
