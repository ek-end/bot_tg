/* =====================================
   RedExpress — Telegram Mini App
   app.js (финальный)
===================================== */

/* ---------- Telegram ---------- */
const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
}

/* ---------- Fixed address ---------- */
const FIXED_FROM_ADDRESS = "г. Котельники, Дзержинское шоссе, 1";

/* ---------- DOM ---------- */
const fromInput   = document.getElementById("from");
const toInput     = document.getElementById("to");
const weightInput = document.getElementById("weight");
const calcBtn     = document.getElementById("calc");
const resultBox   = document.getElementById("result");

/* ---------- Init fixed from ---------- */
fromInput.value = FIXED_FROM_ADDRESS;
fromInput.setAttribute("readonly", "readonly");

/* ---------- UI helpers ---------- */
function setResult(html) {
  resultBox.innerHTML = html;
}

function setError(msg) {
  setResult(`⚠️ ${msg}`);
}

function setLoading(isLoading) {
  calcBtn.disabled = isLoading;
  calcBtn.textContent = isLoading ? "Считаю…" : "Рассчитать";
}

/* ---------- Fixed prices ---------- */
const PRICES = {
  1: [
    { kg: 500,  price: 1500 },
    { kg: 1000, price: 2000 },
    { kg: 1500, price: 2500 },
    { kg: 2000, price: 3000 }
  ],
  "2-4": [
    { kg: 500,  price: 2500 },
    { kg: 1000, price: 3000 },
    { kg: 1500, price: 3500 },
    { kg: 2000, price: 4000 }
  ],
  5: [
    { kg: 500,  price: 3000 },
    { kg: 1000, price: 3500 },
    { kg: 1500, price: 4000 },
    { kg: 2000, price: 4500 }
  ]
};

function getPriceByZone(zone, weightKg) {
  const key = zone === 1 ? 1 : zone === 5 ? 5 : "2-4";
  const tier = PRICES[key].find(t => weightKg <= t.kg);
  return tier ? tier.price : null;
}

/* ---------- Map & Zones ---------- */
let map;
let zonePolygons = [];
let zonesLoaded = false;

async function loadZones() {
  const res = await fetch("/zones.geojson", { cache: "no-store" });
  if (!res.ok) throw new Error("zones.geojson не найден");

  const geojson = await res.json();

  geojson.features.forEach(feature => {
    const zone = Number(feature.properties?.zone);
    if (!zone) return;

    const g = feature.geometry;
    if (!g) return;

    const polygons =
      g.type === "Polygon" ? [g.coordinates] :
      g.type === "MultiPolygon" ? g.coordinates : [];

    polygons.forEach(polyCoords => {
      const rings = polyCoords.map(ring =>
        ring.map(p => [p[1], p[0]]) // lon/lat -> lat/lon
      );

      const polygon = new ymaps.Polygon(
        rings,
        { zone },
        { fillOpacity: 0.12, strokeWidth: 2, strokeColor: "#ff0000" }
      );

      map.geoObjects.add(polygon);
      zonePolygons.push(polygon);
    });
  });

  if (!zonePolygons.length) {
    throw new Error("Зоны не загружены");
  }

  zonesLoaded = true;
}

/* ---------- Utils ---------- */
function detectZone(coords) {
  for (const poly of zonePolygons) {
    if (poly.geometry.contains(coords)) {
      return poly.properties.get("zone");
    }
  }
  return null;
}

async function geocode(address) {
  const res = await ymaps.geocode(address, { results: 1 });
  const obj = res.geoObjects.get(0);
  return obj ? obj.geometry.getCoordinates() : null;
}

/* ---------- Init map ---------- */
ymaps.ready(async () => {
  map = new ymaps.Map("map", {
    center: [55.75, 37.61],
    zoom: 9,
    controls: []
  });

  try {
    await loadZones();
    calcBtn.disabled = false;
    calcBtn.textContent = "Рассчитать";
  } catch (e) {
    setError(e.message);
  }
});

/* ---------- Calculate ---------- */
calcBtn.addEventListener("click", async () => {
  const to = toInput.value.trim();
  const weight = Number(weightInput.value);

  if (!to) return setError("Укажи адрес доставки");
  if (!weight || weight <= 0) return setError("Укажи вес");

  setLoading(true);

  try {
    if (!zonesLoaded) throw new Error("Зоны не готовы");

    const coords = await geocode(to);
    if (!coords) throw new Error("Адрес не найден");

    map.setCenter(coords, 11, { duration: 250 });

    const zone = detectZone(coords);
    if (!zone) throw new Error("Адрес вне зон");

    const price = getPriceByZone(zone, weight);
    if (!price) throw new Error("Свыше 2000 кг — по запросу");

    setResult(
      `📍 Зона: <b>${zone}</b><br>` +
      `⚖ Вес: <b>${weight} кг</b><br>` +
      `💰 Цена: <b>${price} ₽</b>`
    );

    if (tg) {
      tg.MainButton.setText(`Отправить заявку • ${price} ₽`);
      tg.MainButton.show();
      tg.MainButton.onClick(() => {
        tg.sendData(JSON.stringify({
          from: FIXED_FROM_ADDRESS,
          to,
          zone,
          weight,
          price,
          ts: Date.now()
        }));
      });
    }
  } catch (e) {
    setError(e.message);
  } finally {
    setLoading(false);
  }
});
