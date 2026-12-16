/* Turning what someone types into a list of places to suggest.
   Kept out of app.js and free of the DOM and the network so it can be run
   against fixtures: the shapes coming back from a public geocoder are varied
   enough that guessing at them is how you ship a list full of blanks. */
(function (root) {
  "use strict";

  var low = function (s) { return String(s || "").trim().toLowerCase(); };

  /* Only things somebody could sleep in. The geocoder answers a query like
     "park kyoto" with parks, roads and whole neighbourhoods, and a list of
     those under a box that says "Hotel / house name" is worse than no list. */
  var STAY_TYPES = /^(hotel|hostel|guest_house|motel|resort|apartment|chalet|apartments|guesthouse|love_hotel|ryokan)$/;
  function isStay(row) {
    if (!row) return false;
    if (STAY_TYPES.test(String(row.type || ""))) return true;
    // some entries only carry the category, and tourism covers the lot
    return String(row.category || row.class || "") === "tourism" && !!row.name;
  }

  /* The geocoder gives a long display_name; the first comma-separated part is
     the name of the thing itself, which is what belongs in the box. */
  function nameOf(row) {
    if (row && row.name) return String(row.name).trim();
    var d = String((row && row.display_name) || "").split(",")[0].trim();
    return d;
  }

  function fromGeocoder(rows) {
    var out = [], seen = {};
    (rows || []).forEach(function (r) {
      if (!isStay(r)) return;
      var n = nameOf(r);
      if (!n || n.length < 2 || n.length > 80) return;
      if (/^\d+$/.test(n)) return;              // a house number is not a hotel
      if (seen[low(n)]) return;
      seen[low(n)] = 1;
      out.push(n);
    });
    return out;
  }

  /* What to show right now, before anything comes back from the network: the
     places already up for this stop, so nobody suggests the same hotel twice,
     and anything the trip already knows about. */
  function localMatches(q, pool) {
    var query = low(q);
    var starts = [], has = [];
    (pool || []).forEach(function (item) {
      var name = String(item || "").trim();
      if (!name) return;
      var l = low(name);
      if (!query || l.indexOf(query) === 0) starts.push(name);
      else if (l.indexOf(query) !== -1) has.push(name);
    });
    starts.sort(function (a, b) { return a.length - b.length; });
    has.sort(function (a, b) { return a.length - b.length; });
    return starts.concat(has);
  }

  /* Local first, because it is instant and it is the list that stops people
     duplicating each other. Remote after, deduplicated case-insensitively. */
  function merge(localList, remoteList, limit) {
    var out = [], seen = {};
    [].concat(localList || [], remoteList || []).forEach(function (n) {
      var name = String(n || "").trim();
      if (!name || seen[low(name)]) return;
      seen[low(name)] = 1;
      out.push(name);
    });
    return out.slice(0, limit || 8);
  }

  /* One request per distinct query, at most. A public geocoder asks for no
     more than a request a second and people type faster than that. */
  function cacheKey(q, city) { return low(city) + "|" + low(q); }
  var MIN_CHARS = 3;
  function worthAsking(q) { return low(q).length >= MIN_CHARS; }

  var api = { fromGeocoder: fromGeocoder, localMatches: localMatches, merge: merge,
              cacheKey: cacheKey, worthAsking: worthAsking, isStay: isStay, nameOf: nameOf,
              MIN_CHARS: MIN_CHARS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.STAY_SUGGEST = api;
})(typeof window !== "undefined" ? window : globalThis);
