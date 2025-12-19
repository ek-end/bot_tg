/* =====================================
   RedExpress — Telegram Mini App
   app.js
===================================== */

/* ---------- Telegram ---------- */
const tg = window.Telegram.WebApp;
tg.ready();
tg.expand();

/* ---------- DOM ---------- */
const fromInput   = document.getElementById("from");
const toInput     = document.getElementById("to");
const weightInput = document.getElementById("weight");
const carSelect   = document.getElementById("car");
const calcBtn     = document.getElementById("calc");
const resultBox   = document.getElementById("result");

/* ---------- Prices (фиксированные) ---------- */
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

/* ---------- Map + Zones ---------- */
let map;
let zonePolygons = [];

/* Загрузка зон из zones.geojson */
async function loadZones() {
  const res = await fetch("zones.geojson");
  const geojson = await res.json();

  geojson.features.forEach(feature => {
    if (feature.geometry.type !== "Polygon") return;

    // GeoJSON [lon,lat] -> Yandex [lat,lon]
    const rings = feature.geometry.coordinates.map(ring =>
      ring.map(p => [p[1], p[0]])
    );

    const polygon = new ymaps.Polygon(
      rings,
      { zone: Number(feature.properties.zone) },
      {
        fillOpacity: 0.08,
        strokeWidth: 2,
        strokeColor: "#ff0000"
      }
    );

    map.geoObjects.add(polygon);
    zonePolygons.push(polygon);
  });
}

/* Определение зоны */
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

/* ---------- Init Map ---------- */
ymaps.ready(async () => {
  map = new ymaps.Map("map", {
    center: [55.75, 37.61],
    zoom: 9,
    controls: []
  });

  // Подсказки адресов (autocomplete)
  new ymaps.SuggestView("from", { results: 8 });
  new ymaps.SuggestView("to",   { results: 8 });

  await loadZones();
});

/* ---------- Calculate ---------- */
calcBtn.addEventListener("click", async () => {
  const from   = fromInput.value.trim();
  const to     = toInput.value.trim();
  const weight = Number(weightInput.value);
  const car    = carSelect.value;

  if (!from || !to || !weight) {
    alert("Заполните все поля");
    return;
  }

  // Геокодим адрес доставки
  const toCoords = await geocodeAddress(to);
  if (!toCoords) {
    alert("Адрес не найден");
    return;
  }

  // Центрируем карту
  map.setCenter(toCoords, 11, { duration: 300 });

  // Определяем зону
  const zone = detectZone(toCoords);
  if (!zone) {
    alert("🚫 За пределами зон — по запросу");
    return;
  }

  // Цена
  const price = getPriceByZone(zone, weight);
  if (!price) {
    alert("⚠ Вес более 2000 кг — по запросу");
    return;
  }

  // Результат
  resultBox.innerHTML = `
    📍 <b>Зона:</b> ${zone}<br>
    ⚖ <b>Вес:</b> ${weight} кг<br>
    🚚 <b>Авто:</b> ${car}<br>
    💰 <b>Цена:</b> <b>${price} ₽</b>
  `;

  // Telegram MainButton
  tg.MainButton
    .setText(`Отправить заявку • ${price} ₽`)
    .show()
    .onClick(() => {
      tg.sendData(JSON.stringify({
        from,
        to,
        zone,
        weightKg: weight,
        car,
        price,
        ts: Date.now()
      }));
    });
});
