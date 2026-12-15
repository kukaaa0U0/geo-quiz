"use strict";

// Конструктор пользовательских карт: изображение -> границы -> пункты -> сохранение.

function emptyBuilder() {
  return {
    name: "", imageBase64: "", mimeType: "",
    topLeft: null, bottomRight: null,
    width: 0, height: 0, projection: "linear", points: []
  };
}

let builder = emptyBuilder();
let builderPointId = 1;

function builderReady() {
  return Boolean(builder.imageBase64 && builder.topLeft && builder.bottomRight && builder.width);
}

function setBuilderHint(text, ok = true) {
  $("builder-hint").textContent = text;
  $("builder-hint").className = "status " + (ok ? "ok" : "fail");
}

// Считывает и проверяет географические границы углов карты, название и проекцию.
function readBuilderCorners() {
  const values = ["tl-lat", "tl-lon", "br-lat", "br-lon"].map((id) => parseFloat($(id).value));
  if (values.some(Number.isNaN)) {
    builder.topLeft = null;
    builder.bottomRight = null;
  } else {
    const [north, west, south, east] = values;
    if (north <= south || west >= east) {
      builder.topLeft = null;
      builder.bottomRight = null;
      setBuilderHint("Северная широта должна быть больше южной, а западная долгота меньше восточной.", false);
      return;
    }
    builder.topLeft = { lat: north, lon: west };
    builder.bottomRight = { lat: south, lon: east };
  }
  builder.name = $("builder-name").value.trim();
  builder.projection = $("builder-projection").value;
  renderBuilder();
}

// Отрисовывает маркеры точек на превью карты и обновляет список пунктов под ней.
function renderBuilder() {
  const layer = $("builder-dots");
  const list = $("points-list");
  layer.innerHTML = "";
  list.innerHTML = "";
  if (!builderReady()) {
    $("save-map").disabled = true;
    return;
  }

  for (const point of builder.points) {
    const pixel = geoToPixel(builder, point.lat, point.lon);
    const marker = document.createElement("div");
    marker.className = "marker builder";
    marker.style.left = pixel.x / builder.width * 100 + "%";
    marker.style.top = pixel.y / builder.height * 100 + "%";
    marker.textContent = "•";
    const label = document.createElement("span");
    label.className = "marker-label";
    label.textContent = point.name;
    marker.appendChild(label);
    layer.appendChild(marker);

    const item = document.createElement("li");
    item.textContent = `${point.name}: ${point.lat.toFixed(5)}, ${point.lon.toFixed(5)} `;
    const remove = document.createElement("button");
    remove.textContent = "Удалить";
    remove.className = "danger";
    remove.addEventListener("click", () => {
      builder.points = builder.points.filter((p) => p.id !== point.id);
      renderBuilder();
    });
    item.appendChild(remove);
    list.appendChild(item);
  }

  $("save-map").disabled = builder.points.length < 2;
  setBuilderHint(builder.points.length >= 2
    ? `Пунктов: ${builder.points.length}. Карту можно сохранить.`
    : "Введите название пункта и кликните по его месту на карте. Нужно минимум 2 пункта.");
}

// Полностью сбрасывает состояние конструктора и очищает все поля формы.
function resetBuilder() {
  builder = emptyBuilder();
  builderPointId = 1;
  for (const id of ["builder-name", "tl-lat", "tl-lon", "br-lat", "br-lon", "point-name", "builder-file"]) {
    $(id).value = "";
  }
  $("builder-projection").value = "linear";
  $("builder-size").textContent = "";
  $("builder-map").removeAttribute("src");
  $("builder-hint").className = "status";
  $("builder-hint").textContent = "Загрузите изображение и заполните границы.";
  renderBuilder();
}

// Выводит список ранее сохранённых пользовательских карт с кнопкой удаления.
function renderSavedList() {
  const list = $("saved-list");
  list.innerHTML = "";
  if (!customMaps.length) {
    list.innerHTML = "<li class='muted'>Пока нет сохранённых карт.</li>";
    return;
  }
  for (const map of customMaps) {
    const item = document.createElement("li");
    item.textContent = `${map.name} — ${map.points.length} пунктов `;
    const remove = document.createElement("button");
    remove.textContent = "Удалить";
    remove.className = "danger";
    remove.addEventListener("click", () => {
      if (!confirm(`Удалить карту «${map.name}»?`)) return;
      customMaps = customMaps.filter((saved) => saved.id !== map.id);
      persistCustomMaps();
      renderSavedList();
      renderMapOptions();
    });
    item.appendChild(remove);
    list.appendChild(item);
  }
}

// Привязывает обработчики событий к элементам конструктора: загрузка файла, клики по карте и сохранение.
function initBuilder() {
  for (const id of ["builder-name", "tl-lat", "tl-lon", "br-lat", "br-lon", "builder-projection"]) {
    $(id).addEventListener("input", readBuilderCorners);
    $(id).addEventListener("change", readBuilderCorners);
  }

  // Файл сразу превращается в Base64 и становится частью объекта карты.
  $("builder-file").addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      builder.imageBase64 = reader.result.split(",")[1];
      builder.mimeType = file.type;
      builder.points = [];
      builderPointId = 1;
      $("builder-map").src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  $("builder-map").addEventListener("load", () => {
    if (!builder.imageBase64) return;
    builder.width = $("builder-map").naturalWidth;
    builder.height = $("builder-map").naturalHeight;
    $("builder-size").textContent = ` ${builder.width}×${builder.height} пикселей`;
    renderBuilder();
  });

  // Клик по изображению превращается в географические координаты нового пункта.
  $("builder-map").addEventListener("click", (event) => {
    if (!builderReady()) {
      setBuilderHint("Сначала загрузите изображение и корректно заполните границы.", false);
      return;
    }
    const name = $("point-name").value.trim();
    if (!name) {
      setBuilderHint("Введите название пункта перед кликом.", false);
      return;
    }
    const rect = $("builder-map").getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * builder.width;
    const y = (event.clientY - rect.top) / rect.height * builder.height;
    const geo = pixelToGeo(builder, x, y);
    builder.points.push({
      id: "p" + builderPointId++, name,
      lat: Number(geo.lat.toFixed(6)), lon: Number(geo.lon.toFixed(6))
    });
    $("point-name").value = "";
    $("point-name").focus();
    renderBuilder();
  });

  $("save-map").addEventListener("click", () => {
    if (!builderReady() || builder.points.length < 2) return;
    const map = JSON.parse(JSON.stringify(builder));
    map.id = "custom-" + Date.now();
    map.name = map.name || "Пользовательская карта";
    customMaps.push(map);
    try {
      persistCustomMaps();
      renderMapOptions(map.id);
      renderSavedList();
      resetBuilder();
      showView("setup");
    } catch (error) {
      customMaps.pop();
      setBuilderHint("Не удалось сохранить карту: возможно, изображение слишком большое для хранилища браузера.", false);
    }
  });
  $("reset-builder").addEventListener("click", resetBuilder);
}
