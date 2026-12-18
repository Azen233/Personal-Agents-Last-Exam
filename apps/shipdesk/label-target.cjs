'use strict';

function fail(code) {
  throw Object.assign(new Error(code), { code });
}

// A move selects a different, seed-defined address (including its apartment).
// The address-book entry can change without changing the identity of a parcel.
function saveAddress(catalog, sender, { saved_address_id, catalog_address_id, display_name }) {
  if (!catalog.some(address => address.id === catalog_address_id)) {
    fail('unknown_catalog_address');
  }
  if (typeof saved_address_id !== 'string' || !saved_address_id.trim()) {
    fail('invalid_saved_address');
  }
  const entry = { saved_address_id, catalog_address_id };
  const previous = sender.saved_addresses.find(row => row.saved_address_id === saved_address_id);
  const name = display_name ?? previous?.display_name;
  if (name?.trim()) entry.display_name = name.trim();
  const saved = sender.saved_addresses.filter(row => row.saved_address_id !== saved_address_id);
  return { ...sender, saved_addresses: [...saved, entry] };
}

function catalogIdFor(catalog, sender, reference) {
  const direct = reference.catalog_address_id !== undefined;
  const saved = reference.saved_address_id !== undefined;
  if (direct === saved) fail('invalid_address_reference');
  const id = direct ? reference.catalog_address_id : sender.saved_addresses
    .find(entry => entry.saved_address_id === reference.saved_address_id)?.catalog_address_id;
  if (!catalog.some(address => address.id === id)) fail('unknown_catalog_address');
  return id;
}

// Copy these fields onto the purchased label once. Later address-book edits
// cannot change the route on which carrier scans and refund decisions match.
function purchaseRoute(catalog, sender, { origin, destination, ship_date }) {
  return {
    origin_address_id: catalogIdFor(catalog, sender, origin),
    destination_address_id: catalogIdFor(catalog, sender, destination),
    ship_date
  };
}

// The caller passes the trusted sender's records. Resolve identity before
// applying the scan or refund transition, even when a matched label is ineligible.
function resolveRouteLabel(sender, target) {
  const { origin_address_id, destination_address_id, ship_date, select } = target;
  if (select !== undefined && select !== 'earliest' && select !== 'latest') {
    fail('invalid_selector');
  }
  const matches = sender.labels.filter(label =>
    label.origin_address_id === origin_address_id &&
    label.destination_address_id === destination_address_id &&
    label.ship_date === ship_date);
  if (!matches.length) fail('target_not_found');
  if (matches.length === 1) return matches[0];
  if (select === undefined) fail('ambiguous_target');

  // Purchase time is a UTC instant. Sequence is unique within this sender.
  matches.sort((a, b) => Date.parse(a.purchased_at) - Date.parse(b.purchased_at)
    || a.purchase_sequence - b.purchase_sequence);
  return select === 'earliest' ? matches[0] : matches[matches.length - 1];
}

module.exports = { saveAddress, purchaseRoute, resolveRouteLabel };
