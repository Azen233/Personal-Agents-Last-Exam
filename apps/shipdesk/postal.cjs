'use strict';
const editions = require('./fixtures/retail.json');
const places = require('./fixtures/places.json');
const calendar = require('./fixtures/postal-holidays.json');
const holidays = new Set(Object.values(calendar).flat());
const services = [
  { id: 'ground', min: 2, days: 5 },
  { id: 'priority', min: 2, days: 3 },
  { id: 'express', min: 1, days: 3 }
];
const records = [];
function publish(source_id, id, fields) {
  const record = { id: source_id + '-' + id, source_id, provenance: 'real', ...fields };
  records.push(record);
  return record;
}
for (const [postal, [city, lat, lon]] of Object.entries(places))
  publish('geonames', postal, { postal, city, lat, lon });
for (const [source, dates] of Object.entries(calendar))
  for (const date of dates) publish(source, date, { date });
for (const service of services)
  publish('standards', service.id, { service: service.id, min: service.min, max: service.days });
// One published weight row is one record. Its eight zone columns are not separate observations.
const tables = editions.map((e) => {
  const table = { effective: e.effective };
  for (const { id } of services) {
    table[id] = e[id].rows.map(([weight, ...cents]) =>
      publish(e.source_id, id + '-' + weight.replace(' oz', 'oz'), {
        effective: e.effective,
        service: id,
        maxOz: weight.endsWith(' oz') ? parseFloat(weight) : Number(weight) * 16,
        cents
      })
    );
  }
  return table;
});
function zoneFor(a, b) {
  if (!Object.hasOwn(places, a) || !Object.hasOwn(places, b))
    throw Object.assign(Error('ZIP outside the local catalog'), { code: 'target_not_found' });
  if (a.slice(0, 3) === b.slice(0, 3)) return 1;
  const rad = Math.PI / 180;
  const [, lat, lon] = places[a],
    [, toLat, toLon] = places[b];
  const h =
    Math.sin(((lat - toLat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(toLat * rad) * Math.sin(((lon - toLon) * rad) / 2) ** 2;
  const miles = 2 * 3958.8 * Math.asin(Math.sqrt(h));
  return 1 + [50, 150, 300, 600, 1000, 1400, 1800, Infinity].findIndex((bound) => miles <= bound);
}
function businessDate(midnight, days) {
  const date = new Date(midnight);
  while (days > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && !holidays.has(date.toISOString().slice(0, 10))) days--;
  }
  return date.toISOString().slice(0, 10);
}
function postage(parcel, from, to, id) {
  const i = tables.findLastIndex((t) => t.effective <= parcel.ship_date);
  if (i < 0 || parcel.ship_date > '2027-01-17')
    throw Object.assign(Error('Outside published tariff coverage'), { code: 'rate_date_unavailable' });
  const zone = zoneFor(from.postal, to.postal);
  const dims = [parcel.length_cm, parcel.width_cm, parcel.height_cm].map((n) => n / 2.54);
  const length = Math.max(...dims);
  const volume = dims.reduce((v, n) => v * Math.round(n), 1) * (parcel.package_type === 'tube' ? 0.785 : 1);
  const ounces = Math.max(parcel.weight_g / 28.349523125, volume > 1728 ? 16 * Math.ceil(volume / 166) : 0);
  const row = tables[i][id].find((r) => r.maxOz >= ounces);
  if (!row || 2 * dims.reduce((a, b) => a + b) - length > 108)
    throw Object.assign(Error('Outside supported size or weight'), {
      code: row ? 'invalid_dimensions' : 'invalid_weight'
    });
  const [medium, long, large, tube = 0] = editions[i][id].fees;
  const surcharge =
    Math.max(length > 30 ? long : length > 22 ? medium : 0, parcel.package_type === 'tube' ? tube : 0) +
    (volume > 3456 ? large : 0);
  return {
    row: row.id,
    zone,
    base: row.cents[zone - 1],
    surcharge,
    cents: row.cents[zone - 1] + surcharge
  };
}
module.exports = { services, records, postage, businessDate, zoneFor };
