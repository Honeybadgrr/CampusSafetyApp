const storageKey = "campus-safety-reports";
const reportStatus = document.querySelector("#report-status");

const sampleAlerts = [
  {
    lat: 44.5650,
    lng: -123.2789,
    occurredAt: "2026-11-19T10:00:00-08:00",
    title: "Walkway closure",
    description: "Example advisory for a temporary pedestrian detour near the Memorial Union.",
  },
  {
    lat: 44.5637,
    lng: -123.2798,
    occurredAt: "2026-11-19T14:30:00-08:00",
    title: "Reduced visibility",
    description: "Example advisory for an outdoor path with limited lighting.",
  },
];

/** Loads the reports saved by this browser. */
function loadReports() {
  const reports = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
  if (!Array.isArray(reports)) {
    throw new Error("Invalid report storage");
  }
  return reports;
}

/** Sets up the campus map and report form. */
function initializeMap() {
  if (!window.L) {
    reportStatus.textContent = "The map could not load. Check your connection and reload.";
    return;
  }

  // Start at the Memorial Union
  const map = L.map("map", { doubleClickZoom: false }).setView([44.5650, -123.2789], 16);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  const alertLayer = L.layerGroup().addTo(map);
  const studentLayer = L.layerGroup().addTo(map);
  const alertFilter = document.querySelector("#show-alerts");
  const studentFilter = document.querySelector("#show-reports");

  for (const [filter, layer] of [[alertFilter, alertLayer], [studentFilter, studentLayer]]) {
    filter.addEventListener("change", () => {
      if (filter.checked) layer.addTo(map);
      else layer.remove();
    });
  }
  document.querySelector("#map-filters").disabled = false;

  const form = document.querySelector("#report-template").content.firstElementChild.cloneNode(true);
  const locationStatus = form.querySelector("#location");
  const descriptionInput = form.querySelector("#description");
  const timeInput = form.querySelector("#occurred-at");
  const saveStatus = form.querySelector("#save-status");

  // Only the pin for the current report can move
  let draftPin;

  function showLocation() {
    const { lat, lng } = draftPin.getLatLng().wrap();
    locationStatus.textContent = `Selected location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }

  /** Moves the current pin or adds one if there is no draft. */
  function placePin(latLng) {
    if (draftPin) {
      draftPin.setLatLng(latLng);
    } else {
      draftPin = L.marker(latLng, {
        icon: L.divIcon({
          className: "incident-pin",
          iconSize: [24, 24],
          iconAnchor: [12, 24],
        }),
        draggable: true,
        autoPan: true,
        zIndexOffset: 1000,
        alt: "Incident location",
      }).addTo(map)
        .bindPopup(form, { className: "report-popup", minWidth: 210, maxWidth: 280 })
        .on("dragend", showLocation);
    }
    showLocation();
    draftPin.openPopup();
  }

  /** Adds an incident to its source layer with a labeled popup. */
  function showIncident(report, isSampleAlert = false) {
    const source = isSampleAlert ? "Sample campus safety alert" : "Student report";
    const symbol = isSampleAlert ? "alert-symbol" : "student-symbol";
    const layer = isSampleAlert ? alertLayer : studentLayer;
    const popup = document.createElement("div");
    const heading = document.createElement("h3");
    heading.className = "incident-source";
    heading.textContent = source;
    const time = document.createElement("time");
    time.dateTime = report.occurredAt;
    const occurredAt = new Date(report.occurredAt);
    time.textContent = isSampleAlert
      ? occurredAt.toLocaleString("en-US", {
          dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles",
        }) + " PT"
      : occurredAt.toLocaleString();
    const description = document.createElement("p");
    description.className = "report-description";
    // Use textContent so the description stays plain text in the popup
    description.textContent = report.description;
    popup.append(heading, time);
    if (isSampleAlert) {
      const title = document.createElement("p");
      title.className = "incident-title";
      title.textContent = report.title;
      popup.append(title);
    }
    popup.append(description);

    return L.marker([report.lat, report.lng], {
      title: report.title ? `${source}: ${report.title}` : source,
      icon: L.divIcon({ className: "map-symbol " + symbol, iconSize: [18, 18] }),
    }).addTo(layer).bindPopup(popup);
  }

  for (const alert of sampleAlerts) {
    showIncident(alert, true);
  }
  try {
    for (const report of loadReports()) {
      showIncident(report);
    }
  } catch {
    reportStatus.textContent = "Saved reports could not be loaded.";
  }

  const mapContainer = map.getContainer();
  let mousePosition;
  mapContainer.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse") {
      mousePosition = { clientX: event.clientX, clientY: event.clientY };
    }
  });
  mapContainer.addEventListener("pointerleave", () => {
    mousePosition = undefined;
  });

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.repeat || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey || event.key.toLowerCase() !== "p") return;
    if (!mousePosition || event.target?.closest?.("input, textarea, select, [contenteditable]")) return;

    const hovered = document.elementFromPoint(mousePosition.clientX, mousePosition.clientY);
    if (!mapContainer.contains(hovered) || hovered.closest(".leaflet-popup, .leaflet-control")) return;

    event.preventDefault();
    placePin(map.mouseEventToLatLng(mousePosition));
  });

  descriptionInput.addEventListener("input", () => descriptionInput.setCustomValidity(""));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const description = descriptionInput.value.trim();

    if (!description) {
      descriptionInput.setCustomValidity("Enter a description.");
      descriptionInput.reportValidity();
      return;
    }
    if (!draftPin) return;

    // Read the pin after dragging so we save where it ended up
    const { lat, lng } = draftPin.getLatLng().wrap();
    const report = { lat, lng, description, occurredAt: timeInput.value };
    try {
      const reports = loadReports();
      reports.push(report);
      localStorage.setItem(storageKey, JSON.stringify(reports));
    } catch {
      saveStatus.textContent = "The report could not be saved in this browser.";
      return;
    }

    // Clear the form only after the report saves
    draftPin.remove();
    draftPin = undefined;
    form.reset();
    saveStatus.textContent = "";
    reportStatus.textContent = "Report saved.";
    studentFilter.checked = true;
    studentLayer.addTo(map);
    showIncident(report).openPopup();
  });
}

initializeMap();
