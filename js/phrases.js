/* The phrasebook: sorting phrases into the moments you actually need them,
   and turning the one the old app shipped as a blob of text back into rows.

   Out here on its own because the parsing has to survive whatever shape the
   old card was written in, and because the screen is worth testing without
   standing up a browser and a database to do it. */
(function (root) {
  "use strict";

  /* Ordered by when you need them, not alphabetically. The first two cover
     most of a trip. */
  var GROUPS = [
    { id: "basics", emoji: "\u{1F44B}", label: "Basics" },
    { id: "eat",    emoji: "\u{1F35C}", label: "Eating" },
    { id: "move",   emoji: "\u{1F686}", label: "Getting around" },
    { id: "shop",   emoji: "\u{1F6CD}\uFE0F", label: "Shopping" },
    { id: "help",   emoji: "\u{1F198}", label: "Trouble" },
  ];

  /* Which moment a phrase belongs to, from the English side. Deliberately
     plain: a phrase that matches nothing lands in Basics, which is the right
     place for a greeting and a harmless place for anything else. */
  var RULES = [
    ["help",  /doctor|hospital|police|lost|help|pharmacy|sick|hurt|emergency|embassy/i],
    ["eat",   /eat|food|menu|order|restaurant|drink|water|beer|delicious|bill|check|vegetarian|allerg|table|reservation/i],
    ["move",  /train|station|platform|ticket|bus|taxi|airport|line|exit|where is|how do i get|toilet|bathroom|luggage/i],
    ["shop",  /how much|price|cost|buy|card|cash|pay|receipt|bag|size|try it on/i],
  ];
  function groupFor(en) {
    var t = String(en || "");
    for (var i = 0; i < RULES.length; i++) if (RULES[i][1].test(t)) return RULES[i][0];
    return "basics";
  }

  /* The old app shipped the phrasebook as one guide card, each phrase on its
     own line as "English - 日本語 (romaji)". Pull it back apart. Tolerant on
     purpose: the dash may be a hyphen or an en dash, the romaji may be
     missing, and a stray blank line is not an error. */
  function parseCard(body) {
    var out = [];
    String(body || "").split(/\r?\n/).forEach(function (raw) {
      var line = String(raw || "").trim();
      if (!line) return;
      var m = line.match(/^(.+?)\s+[-\u2013\u2014]\s+(.+)$/);
      if (!m) return;
      var en = m[1].trim(), rest = m[2].trim();
      var rom = "";
      var paren = rest.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
      if (paren) { rest = paren[1].trim(); rom = paren[2].trim(); }
      if (!en || !rest) return;
      out.push({ en: en, jp: rest, romaji: rom });
    });
    return out;
  }

  /* A phrase is a guides row: no new table, and anyone can add one the same
     way they add anything else. */
  function phraseRows(list, code) {
    return (list || []).map(function (p) {
      return {
        trip: code, kind: "phrase", stop: "", emoji: "",
        title: p.en, body: p.jp, base: p.romaji || "",
        tags: [p.group || groupFor(p.en)],
      };
    });
  }
  var groupOf = function (row) {
    var t = (row && row.tags) || [];
    var g = Array.isArray(t) ? t[0] : t;
    return GROUPS.some(function (x) { return x.id === g; }) ? g : "basics";
  };

  /* Only what is missing, matched on the English, so running it twice adds
     nothing and a phrase somebody typed themselves is left alone. */
  function planPhrases(existing, list) {
    var have = {};
    (existing || []).forEach(function (r) {
      if (r && r.kind === "phrase" && r.title) have[String(r.title).trim().toLowerCase()] = 1;
    });
    return (list || []).filter(function (p) { return p.en && !have[p.en.trim().toLowerCase()]; });
  }

  /* Which groups have anything in them, in the fixed order above, so the
     chips never offer an empty one. */
  function groupsPresent(rows) {
    var count = {};
    (rows || []).forEach(function (r) { var g = groupOf(r); count[g] = (count[g] || 0) + 1; });
    return GROUPS.filter(function (g) { return count[g.id]; })
      .map(function (g) { var o = { id: g.id, emoji: g.emoji, label: g.label, n: count[g.id] }; return o; });
  }
  function inGroup(rows, id) {
    return (rows || []).filter(function (r) { return !id || groupOf(r) === id; });
  }

  /* "ja" alone leaves the voice up to the phone; "ja-JA" is not a language tag
     at all and some phones fall back to English reading Japanese aloud, which
     is worse than silence in front of a waiter. */
  var REGION = { ja: "JP", es: "ES", fr: "FR", it: "IT", de: "DE", pt: "PT",
                 ko: "KR", zh: "CN", th: "TH", vi: "VN", el: "GR", tr: "TR", en: "US" };
  function speechTag(code) {
    var c = String(code || "").toLowerCase().split("-")[0];
    if (!c) return "en-US";
    return REGION[c] ? c + "-" + REGION[c] : c;
  }

  var api = { GROUPS: GROUPS, speechTag: speechTag, groupFor: groupFor, parseCard: parseCard, phraseRows: phraseRows,
              planPhrases: planPhrases, groupsPresent: groupsPresent, inGroup: inGroup, groupOf: groupOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PHRASES = api;
})(typeof window !== "undefined" ? window : globalThis);
