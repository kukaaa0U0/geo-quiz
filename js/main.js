"use strict";

// Общая навигация и запуск приложения. 

function showView(name) {
  for (const view of ["setup", "test", "result", "builder"]) {
    $("view-" + view).hidden = view !== name;
  }
  $("nav-setup").classList.toggle("active", name !== "builder");
  $("nav-builder").classList.toggle("active", name === "builder");
}

function renderMapOptions(selectedId) {
  const select = $("map-select");
  select.innerHTML = allMaps().map((map) =>
    `<option value="${escapeHtml(map.id)}">${escapeHtml(map.name)} (${map.points.length} пунктов)</option>`
  ).join("");
  if (selectedId && findMap(selectedId)) select.value = selectedId;
  updateMapSummary();
}

function updateMapSummary() {
  const map = findMap($("map-select").value);
  if (!map) return;
  $("map-summary").textContent = `${map.width}×${map.height} пикселей; проекция: ${map.projection}; пунктов: ${map.points.length}`;
  $("candidate-count").max = map.points.length;
}

function leaveCurrentView() {
  stopTimer();
  if (session) session.finished = true;
}

function init() {
  customMaps = loadCustomMaps();
  initBuilder();
  initTest();

  $("nav-setup").addEventListener("click", () => {
    leaveCurrentView();
    showView("setup");
  });
  $("nav-builder").addEventListener("click", () => {
    leaveCurrentView();
    renderSavedList();
    showView("builder");
  });
  $("map-select").addEventListener("change", updateMapSummary);
  $("restart").addEventListener("click", () => showView("setup"));

  renderMapOptions();
  resetBuilder();
  showView("setup");
}

init();
