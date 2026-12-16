/* Three places to stay per stop, put up for the group to vote on.
   Everything here came out of a real search for this trip's dates and seven
   people, in December 2026, priced per room for two. The group votes in the
   app; nothing here is booked.

   Its own file so the merge can be tested, since it writes rows to a table
   the six of them are also writing to. */
(function (root) {
  "use strict";

  /* Prices move, so each note says what it was and when, rather than pretending
     to be current forever. Four rooms covers seven people. */
  var EXPEDIA = "https://www.expedia.com/.h";
  function link(id, inDate, outDate) {
    return EXPEDIA + id + ".Hotel-Information?chkin=" + inDate + "&chkout=" + outDate + "&rm1=a2";
  }
  var T_IN = "2027-04-15", T_OUT = "2027-04-19";
  var H_IN = "2027-04-19", H_OUT = "2027-04-20";
  var K_IN = "2027-04-20", K_OUT = "2027-04-24";

  var STAYS = [
    // ---- Tokyo, 4 nights -------------------------------------------------
    { stop: "tokyo-0", name: "The Prince Park Tower Tokyo", tag: "5 star · 33F sky bar",
      note: "9.2 from 3,170 reviews. Sky Bar Stellar Garden on the 33rd floor looks straight at Tokyo Tower, open till 1am, no cover. About $1,724 a room in December, so roughly $6,900 for four rooms.",
      link: link("13278", T_IN, T_OUT) },
    { stop: "tokyo-0", name: "Hotel Gracery Shinjuku", tag: "4 star · Kabukicho",
      note: "9.0 from 5,823 reviews, the most-reviewed hotel we looked at anywhere. Dead centre of the nightlife, and it is the one with Godzilla on the roof. About $944 a room, so roughly $3,800 for four.",
      link: link("9104481", T_IN, T_OUT) },
    { stop: "tokyo-0", name: "Hotel New Otani Tokyo, The Main", tag: "4.5 star · five bars",
      note: "9.4 from 1,389 reviews. A four hundred year old garden in the middle of Tokyo and five bars on site. About $2,080 a room, so roughly $8,300 for four.",
      link: link("16187", T_IN, T_OUT) },

    // ---- Hakone, 1 night -------------------------------------------------
    { stop: "hakone-1", name: "The Fujiya Hotel", tag: "5 star · since 1878",
      note: "9.4 from 1,041 reviews. The only five star in Hakone, cheaper than most of the four stars, and it has a proper bar, which almost no ryokan does. About $354 a room, so roughly $1,400 for four.",
      link: link("48627", H_IN, H_OUT) },
    { stop: "hakone-1", name: "Hakone Kowakien TEN-YU", tag: "4.5 star · the onsen one",
      note: "9.6 from 1,978 reviews. A modern ryokan with serious baths, and the most-reviewed place in Hakone. About $439 a room, so roughly $1,750 for four.",
      link: link("16219270", H_IN, H_OUT) },
    { stop: "hakone-1", name: "Gora Hanaougi Madoka No Mori", tag: "4.5 star · private baths",
      note: "9.8 from 224 reviews. Rooms with their own open-air bath, which is the version of this night people describe afterwards. About $695 a room, so roughly $2,800 for four.",
      link: link("24052056", H_IN, H_OUT) },

    // ---- Kyoto, 4 nights -------------------------------------------------
    { stop: "kyoto-2", name: "Nohga Hotel Kiyomizu Kyoto", tag: "4 star · Higashiyama",
      note: "9.8 from 2,385 reviews, the best rating and review count of anywhere we looked, in either city. Walkable to Kiyomizu. About $1,051 a room, so roughly $4,200 for four.",
      link: link("69673755", K_IN, K_OUT) },
    { stop: "kyoto-2", name: "Hotel Emion Kyoto", tag: "4 star · the value one",
      note: "9.6 from 2,350 reviews at about $586 a room, so roughly $2,350 for four. Saves about $1,900 against the Nohga and still rates 9.6.",
      link: link("45911447", K_IN, K_OUT) },
    { stop: "kyoto-2", name: "Mitsui Garden Hotel Kyoto Sanjo Premier", tag: "4.5 star · central",
      note: "9.8 from 693 reviews, on Sanjo in the middle of town. About $1,465 a room, so roughly $5,900 for four.",
      link: link("101206013", K_IN, K_OUT) },
  ];

  var norm = function (s) { return String(s || "").trim().toLowerCase(); };

  /* Only what is not already up. Matched on name within the stop, so running
     it twice adds nothing, and a place one of the six has already suggested
     is left exactly as they wrote it. */
  function planStays(existing) {
    var have = {};
    (existing || []).forEach(function (o) {
      if (o && o.name) have[o.stop + "|" + norm(o.name)] = 1;
    });
    return STAYS.filter(function (s) { return !have[s.stop + "|" + norm(s.name)]; });
  }

  /* The rows to insert. author is left empty on purpose: these are not any one
     person's two submissions, so they do not use up anybody's allowance. */
  function stayRows(plan, code) {
    return plan.map(function (s) {
      return {
        trip: code, stop: s.stop, name: s.name, tag: s.tag, note: s.note,
        link: s.link, author: "", kind: "option", booked: false,
      };
    });
  }

  var api = { STAYS: STAYS, planStays: planStays, stayRows: stayRows };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.STAYS_SEED = api;
})(typeof window !== "undefined" ? window : globalThis);
