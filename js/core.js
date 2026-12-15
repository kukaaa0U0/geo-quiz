"use strict";

// Ядро программы: координаты, генератор заданий и хранение карт.
// Этот файл не управляет интерфейсом и не зависит от остальных JS-файлов.

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "geoQuiz.customMaps.v1";

// Пересчёт географических координат в пиксели и обратно 

function mercY(lat) {
  const phi = lat * Math.PI / 180;
  return Math.log(Math.tan(Math.PI / 4 + phi / 2));
}

function mercLat(y) {
  return Math.atan(Math.sinh(y)) * 180 / Math.PI;
}

function geoToPixel(map, lat, lon) {
  const a = map.topLeft;
  const b = map.bottomRight;
  const x = (lon - a.lon) / (b.lon - a.lon) * map.width;
  let partY;
  if (map.projection === "mercator") {
    partY = (mercY(a.lat) - mercY(lat)) / (mercY(a.lat) - mercY(b.lat));
  } else {
    partY = (a.lat - lat) / (a.lat - b.lat);
  }
  return { x, y: partY * map.height };
}

function pixelToGeo(map, x, y) {
  const a = map.topLeft;
  const b = map.bottomRight;
  const lon = a.lon + x / map.width * (b.lon - a.lon);
  const partY = y / map.height;
  const lat = map.projection === "mercator"
    ? mercLat(mercY(a.lat) - partY * (mercY(a.lat) - mercY(b.lat)))
    : a.lat - partY * (a.lat - b.lat);
  return { lat, lon };
}

// Расстояние по Земле в километрах — формула гаверсинуса.
function distanceKm(a, b) {
  const toRad = (degrees) => degrees * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

//  Общие вспомогательные функции 

function randomIndex(length) {
  return Math.floor(Math.random() * length);
}

// Равномерное перемешивание Фишера–Йетса.
function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function svgToBase64(svg) {
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function mapDataUrl(map) {
  return `data:${map.mimeType};base64,${map.imageBase64}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

// Встроенный шаблон: внешние изображения и файлы данных не нужны.
function createDefaultMap() {
  const map = {
    id: "murmansk-template",
    name: "Мурманская область — встроенный шаблон",
    topLeft: { lat: 70, lon: 28 },
    bottomRight: { lat: 66, lon: 41.5 },
    width: 1000,
    height: 791,
    projection: "linear",
    points: [
      { id: "p1", name: "Мурманск", lat: 68.97, lon: 33.09 },
      { id: "p2", name: "Апатиты", lat: 67.57, lon: 33.40 },
      { id: "p3", name: "Кандалакша", lat: 67.15, lon: 32.41 },
      { id: "p4", name: "Ковдор", lat: 67.57, lon: 30.47 },
      { id: "p5", name: "Териберка", lat: 69.20, lon: 35.13 }
    ]
  };
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="791" viewBox="0 0 1000 791">`,
    `<rect width="1000" height="791" fill="#d6eaf8"/>`,
    `<polygon points="0,250 120,180 300,120 480,90 650,80 820,110 1000,150 1000,791 0,791" fill="#e6f0d2" stroke="#a0b48c"/>`,
    `<polygon points="0,620 180,560 320,600 400,700 380,791 0,791" fill="#d6eaf8" stroke="#a0bed2"/>`
  ];
  for (let lon = 28; lon <= 41.5; lon += 1.5) {
    const x = geoToPixel(map, 66, lon).x;
    svg.push(`<line x1="${x}" y1="0" x2="${x}" y2="791" stroke="#becdd7"/>`);
    svg.push(`<text x="${x + 4}" y="14" font-size="12" fill="#5a6e82">${lon}°E</text>`);
  }
  for (let lat = 66; lat <= 70; lat += 0.5) {
    const y = geoToPixel(map, lat, 28).y;
    svg.push(`<line x1="0" y1="${y}" x2="1000" y2="${y}" stroke="#becdd7"/>`);
    svg.push(`<text x="4" y="${y + 13}" font-size="12" fill="#5a6e82">${lat}°N</text>`);
  }
  svg.push("</svg>");
  map.mimeType = "image/svg+xml";
  map.imageBase64 = svgToBase64(svg.join("\n"));
  return map;
}

const defaultMap = createDefaultMap();
let customMaps = [];

// Сохранение пользовательских карт Base64 и их точек

function loadCustomMaps() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.warn("Не удалось прочитать сохранённые карты:", error);
    return [];
  }
}

function persistCustomMaps() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(customMaps));
}

function allMaps() {
  return [defaultMap, ...customMaps];
}

function findMap(id) {
  return allMaps().find((map) => map.id === id);
}

// Генерация одного задания 

function generateTask(points, k) {
  if (k < 2 || k > points.length) {
    throw new Error("Число кандидатов должно быть от 2 до количества пунктов на карте");
  }

  const correct = points[randomIndex(points.length)];
  const neighbors = points
    .filter((point) => point.id !== correct.id)
    .map((point) => ({ point, distKm: distanceKm(correct, point) }))
    .sort((a, b) => a.distKm - b.distKm);

  // 10% ближайших соседей, но минимум один.
  const topCount = Math.max(1, Math.ceil(neighbors.length * 0.1));
  const nearest10 = neighbors.slice(0, topCount);

  // Гарантируем условие: один неверный кандидат из ближайших 10%.
  const closeWrong = nearest10[randomIndex(nearest10.length)].point;
  const candidates = [correct, closeWrong];
  const rest = shuffle(points.filter((point) => !candidates.includes(point)));
  while (candidates.length < k) candidates.push(rest.pop());

  return { correct, candidates: shuffle(candidates) };
}
