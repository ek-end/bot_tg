/* =====================================
   RedExpress — Telegram Mini App
   app.js (финальный)
===================================== */

<script>
  window.addEventListener("load", () => {
    if (typeof ymaps === "undefined") {
      const el = document.getElementById("result");
      if (el) el.innerHTML = "⚠️ Карта не загрузилась. Проверь API-ключ Яндекс.Карт и ограничения домена.";
      const btn = document.getElementById("calc");
      if (btn) { btn.disabled = true; btn.textContent = "Карта недоступна"; }
    }
  });
</script>

<script src="app.js" defer></script>


/* ---------- Telegram ---------- */
const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
}

/* ---------- FIXED FROM ---------- */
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

function setLoading(isLoading, text = "Рассчитать") {
  calcBtn.disabled = isLoading;
  calcBtn.textContent = isLoading ? "Считаю…" : text;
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
  if (!res.ok) {
    throw new Error(`zones.geojson не найден (HTTP ${res.status})`);
  }

  const geojson = await res.json();

  geojson.features.forEach(feature => {
    const zone = Number(feature.properties?.zone);
    if (!zone) return;

    const g = feature.geometry;
    if (!g) return;

    // Polygon + MultiPolygon
    const polygons =
      g.type === "Polygon"
        ? [g.coordinates]
        : g.type === "MultiPolygon"
        ? g.coordinates
        : [];

    polygons.forEach(polyCoords => {
      // GeoJSON: [lon,lat] -> Yandex: [lat,lon]
      const rings = polyCoords.map(ring =>
        ring.map(p => [p[1], p[0]])
      );

      const polygon = new ymaps.Polygon(
        rings,
        { zone },
        {
          fillOpacity: 0.12,
          strokeWidth: 2,
          strokeColor: "#ff0000"
        }
      );

      map.geoObjects.add(polygon);
      zonePolygons.push(polygon);
    });
  });

  if (!zonePolygons.length) {
    throw new Error("Зоны не загрузились (в geojson нет полигонов).");
  }

  zonesLoaded = true;
}

function detectZone(pointLatLon) {
  for (const poly of zonePolygons) {
    if (poly.geometry.contains(pointLatLon)) {
      return poly.properties.get("zone");
    }
  }
  return null;
}

/* ---------- Geocoding ---------- */
async function geocodeAddress(address) {
  const res = await ymaps.geocode(address, { results: 1 });
  const obj = res.geoObjects.get(0);
  return obj ? obj.geometry.getCoordinates() : null;
}

/* ---------- Error handlers ---------- */
window.addEventListener("error", (e) => {
  setError(`Ошибка JS: ${e.message}`);
});
window.addEventListener("unhandledrejection", (e) => {
  setError(`Ошибка: ${e.reason?.message || e.reason}`);
});

/* ---------- Init ---------- */
function initUI() {
  // Suggest только для "Куда"
  new ymaps.SuggestView("to", { results: 8 });

  calcBtn.disabled = false;
  calcBtn.textContent = "Рассчитать";
}

ymaps.ready(async () => {
  map = new ymaps.Map("map", {
    center: [55.75, 37.61],
    zoom: 9,
    controls: []
  });

  try {
    await loadZones();
  } catch (err) {
    setError(err.message);
  }

  initUI();
});

/* ---------- Calculate ---------- */
calcBtn.addEventListener("click", async () => {
  const from = FIXED_FROM_ADDRESS;
  const to = toInput.value.trim();
  const weight = Number(weightInput.value);

  if (!to) return setError("Укажи адрес доставки (Куда).");
  if (!Number.isFinite(weight) || weight <= 0) {
    return setError("Укажи корректный вес (кг).");
  }

  setLoading(true);

  try {
    if (!zonesLoaded) {
      throw new Error("Зоны ещё не загрузились. Попробуй позже.");
    }

    const toCoords = await geocodeAddress(to);
    if (!toCoords) throw new Error("Адрес доставки не найден.");

    map.setCenter(toCoords, 11, { duration: 250 });

    const zone = detectZone(toCoords);
    if (!zone) {
      throw new Error("Адрес вне зон доставки — по запросу.");
    }

    const price = getPriceByZone(zone, weight);
    if (!price) {
      throw new Error("Свыше 2000 кг — по запросу.");
    }

    setResult(
      `📍 <b>Зона:</b> ${zone}<br>` +
      `⚖ <b>Вес:</b> ${weight} кг<br>` +
      `💰 <b>Цена:</b> <b>${price} ₽</b>`
    );

    if (tg) {
      tg.MainButton.setText(`Отправить заявку • ${price} ₽`);
      tg.MainButton.show();
      tg.MainButton.onClick(() => {
        tg.sendData(JSON.stringify({
          from,
          to,
          zone,
          weightKg: weight,
          price,
          ts: Date.now()
        }));
      });
    }
  } catch (err) {
    setError(err.message);
  } finally {
    setLoading(false);
  }
});

