/* What is near you right now: toilets, drinking water, convenience stores.
   The data is OpenStreetMap's, read through Overpass, which is free and needs
   no key. Everything here is pure so it can be run against fixtures: a public
   map's answers are messy, and the mess is the part worth testing. */
(function (root) {
  "use strict";

  /* In Japan the honest answer to both "where is a toilet" and "where can I
     fill this bottle" is very often a convenience store, so it is on the list
     rather than being a thing you are expected to already know. */
  var KINDS = [
    { id: "toilets", emoji: "\u{1F6BB}", label: "Toilets", filter: '["amenity"="toilets"]',
      fallbackName: "Public toilet" },
    { id: "water", emoji: "\u{1F4A7}", label: "Water", filter: '["amenity"="drinking_water"]',
      fallbackName: "Drinking water" },
    { id: "konbini", emoji: "\u{1F3EA}", label: "Convenience", filter: '["shop"="convenience"]',
      fallbackName: "Convenience store" },
  ];
  var num = function (v) {
    return v !== null && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v));
  };
  var byId = function (id) {
    for (var i = 0; i < KINDS.length; i++) if (KINDS[i].id === id) return KINDS[i];
    return null;
  };

  /* Ways and relations matter here: a station toilet is usually mapped as a
     building, not a point, and asking only for nodes misses most of them. */
  function query(kindId, lat, lon, radius) {
    var k = byId(kindId);
    // the global isFinite says null is finite, which is how a missing
    // position becomes a query at the equator
    if (!k || !num(lat) || !num(lon)) return null;
    var r = Math.max(100, Math.min(5000, Math.round(radius || 900)));
    var at = "(around:" + r + "," + Number(lat).toFixed(6) + "," + Number(lon).toFixed(6) + ")";
    return "[out:json][timeout:20];("
      + "node" + at + k.filter + ";"
      + "way" + at + k.filter + ";"
      + ");out center 50;";
  }

  var R = 6371000;
  var rad = function (d) { return d * Math.PI / 180; };
  function metres(aLat, aLon, bLat, bLon) {
    var dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2)
      + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
  }

  /* A row only earns its place if we can point at it on a map, so anything
     without a position is dropped rather than listed as a dead end. */
  function parse(json, kindId, fromLat, fromLon) {
    var k = byId(kindId) || { fallbackName: "Here" };
    var out = [], seen = {};
    var els = (json && json.elements) || [];
    for (var i = 0; i < els.length; i++) {
      var e = els[i] || {};
      var lat = e.lat, lon = e.lon;
      if (lat == null && e.center) { lat = e.center.lat; lon = e.center.lon; }
      if (!num(lat) || !num(lon)) continue;
      var t = e.tags || {};
      var key = lat.toFixed(5) + "," + lon.toFixed(5);
      if (seen[key]) continue;
      seen[key] = 1;
      out.push({
        name: String(t.name || t.operator || t.brand || k.fallbackName).slice(0, 80),
        lat: lat, lon: lon,
        metres: metres(fromLat, fromLon, lat, lon),
        hours: String(t.opening_hours || "").slice(0, 60),
        // worth knowing before you walk there rather than after
        fee: t.fee === "yes",
        step_free: t.wheelchair === "yes",
        baby: t["changing_table"] === "yes",
      });
    }
    out.sort(function (a, b) { return a.metres - b.metres; });
    return out;
  }

  function walkTime(m) {
    var mins = Math.round(m / 80);          // ~4.8 km/h, which is a real pace
    if (mins <= 1) return "1 min";
    return mins + " min";
  }
  function distance(m) {
    if (m < 1000) return m + " m";
    return (Math.round(m / 100) / 10).toFixed(1) + " km";
  }

  /* Overpass is free and run on donations, so one question per place per
     kind, cached, and never a request per keystroke. */
  function cacheKey(kindId, lat, lon) {
    // ~100m buckets: walking a few steps is not a new question
    return kindId + "|" + Number(lat).toFixed(3) + "," + Number(lon).toFixed(3);
  }

  var api = { KINDS: KINDS, byId: byId, query: query, parse: parse, metres: metres,
              walkTime: walkTime, distance: distance, cacheKey: cacheKey };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NEARBY = api;
})(typeof window !== "undefined" ? window : globalThis);
