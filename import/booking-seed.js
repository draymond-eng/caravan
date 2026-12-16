/* What this trip has to book, and when, as opposed to what any trip has to.
   The app already builds a timeline from the dates; these are the items that
   only someone who knows this trip would add, so they are written down here
   rather than guessed at by the app.

   It lives in its own file so the merge can be run against fixtures, because
   it writes to a real trip's links and a bad merge would lose someone's own
   items. Loaded by the import page as a global, and by the test as a module. */
(function (root) {
  "use strict";

  /* Days before the first day of the trip. The app buckets anything whose
     count has already passed as "Do this now", so these are deadlines, not
     suggestions, and the two accommodation ones are deliberately past. */
  var JP_BOOKING = [
    { id: "jp-ryokan", by: 125, label: "Book the Hakone ryokan, for six",
      note: "The hardest booking on this trip. Many ryokan open about six months out and the better rooms go first, and some hold a two-night minimum in spring. If Hakone gets cut, hide this." },
    { id: "jp-kyoto", by: 122, label: "Lock in Kyoto: four nights, six people",
      note: "Kyoto in April is the tightest window in Japan. Rooms or a machiya, either way this is the one to settle first." },
    { id: "jp-tokyo", by: 110, label: "Tokyo rooms: four nights, six people",
      note: "More supply than Kyoto so less panic, but six people still means several rooms or a whole place." },
    { id: "jp-ghibli", by: 36, label: "Ghibli Museum tickets, if anyone wants it",
      note: "They go on sale on the 10th of the month before and sell out fast, so around March 10 for this trip. Worth checking the current system nearer the time." },
    { id: "jp-shinkansen", by: 30, label: "Reserve the Shinkansen seats",
      note: "Reservations open exactly 30 days before each leg, and six people sitting together needs them. On this route individual tickets come out cheaper than a JR Pass." },
    { id: "jp-timed", by: 25, label: "teamLab and anything else timed-entry",
      note: "Sells a few weeks ahead and the good slots go first." },
  ];

  /* Two of the generated items are wrong for this trip rather than merely
     vague, so they are hidden and replaced above. Hiding is reversible in the
     app with one tap, which is why this is safe to do on someone's behalf. */
  var JP_HIDE = [
    "lodging",     // one line for three cities, when Kyoto and Hakone are on different clocks
    "transport",   // says book trains 60 days out; Japan opens reservations at 30
  ];

  /* What is missing, without touching anything already there. */
  function planBooking(links) {
    var L = links || {};
    var have = {};
    (L.booking_extra || []).forEach(function (e) { if (e && e.id) have[e.id] = 1; });
    var hidden = {};
    (L.booking_hidden || []).forEach(function (id) { hidden[id] = 1; });
    return {
      addItems: JP_BOOKING.filter(function (i) { return !have[i.id]; }),
      hideIds: JP_HIDE.filter(function (id) { return !hidden[id]; }),
    };
  }

  /* The links column is shared by half the app, so this returns only the two
     keys it owns, with everyone else's items kept and ours never duplicated. */
  function mergeBooking(links, plan) {
    var L = links || {};
    var mine = {};
    JP_BOOKING.forEach(function (i) { mine[i.id] = i; });
    var extra = (L.booking_extra || []).filter(function (e) { return e && e.id; });
    plan.addItems.forEach(function (i) { extra = extra.concat([i]); });
    var hidden = (L.booking_hidden || []).slice();
    plan.hideIds.forEach(function (id) { if (hidden.indexOf(id) === -1) hidden.push(id); });
    return { booking_extra: extra, booking_hidden: hidden };
  }

  var api = { JP_BOOKING: JP_BOOKING, JP_HIDE: JP_HIDE, planBooking: planBooking, mergeBooking: mergeBooking };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.BOOKING_SEED = api;
})(typeof window !== "undefined" ? window : globalThis);
