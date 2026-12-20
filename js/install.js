/* Getting the app onto someone's home screen, which on iPhone is also the
   only way they will ever receive a notification.

   Separate and pure because the interesting part is working out where the
   person actually is. The common failure is not that the steps are unclear,
   it is that they are following iPhone steps inside Instagram's browser,
   where the button they are looking for does not exist. */
(function (root) {
  "use strict";

  /* Apps that open links in their own webview rather than handing them to the
     browser. Add to Home Screen is absent in all of them. */
  var IN_APP = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Line\/|Twitter|KAKAOTALK|Snapchat|Pinterest|MicroMessenger|TikTok|BytedanceWebview/i;

  /* On iOS, Safari defines navigator.standalone (false when it is a tab).
     A wrapped webview leaves it undefined, which is the only reliable tell
     for the in-app browsers that do not name themselves in the user agent,
     Messages among them. */
  function environment(opts) {
    var o = opts || {};
    var ua = String(o.ua || "");
    var iOS = /iPad|iPhone|iPod/.test(ua) || (o.platform === "MacIntel" && (o.maxTouchPoints || 0) > 1);
    var android = /Android/i.test(ua);
    if (o.standalone === true) return { mode: "installed", iOS: iOS, android: android };
    if (iOS) {
      if (IN_APP.test(ua) || o.standalone === undefined) return { mode: "ios-inapp", iOS: true, android: false };
      return { mode: "ios-safari", iOS: true, android: false };
    }
    if (android) {
      if (IN_APP.test(ua)) return { mode: "android-inapp", iOS: false, android: true };
      return { mode: o.hasPrompt ? "android-prompt" : "android-menu", iOS: false, android: true };
    }
    return { mode: "desktop", iOS: false, android: false };
  }

  /* The iOS share glyph, drawn rather than borrowed. The character Apple uses
     for it is in a private-use block: correct on an iPhone, an empty box
     everywhere else, including in a screenshot sent to somebody. */
  var SHARE_SVG = '<svg class="inst-glyph" viewBox="0 0 24 24" aria-hidden="true">'
    + '<path d="M12 3v12M12 3l-4 4M12 3l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M6 11H4.5v9h15v-9H18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var PLUS_SVG = '<svg class="inst-glyph" viewBox="0 0 24 24" aria-hidden="true">'
    + '<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="2"/>'
    + '<path d="M12 8v8M8 12h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var DOTS_SVG = '<svg class="inst-glyph" viewBox="0 0 24 24" aria-hidden="true">'
    + '<circle cx="12" cy="5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/>'
    + '<circle cx="12" cy="19" r="1.7" fill="currentColor"/></svg>';

  /* What this person has to do, in their situation. Each step is already
     markup, because the glyphs matter more than the words. */
  function steps(mode) {
    if (mode === "ios-inapp") return [
      "You are in an app's own browser, which cannot add things to your home screen. Tap " + DOTS_SVG
        + " or the compass icon, then <b>Open in Safari</b>",
      "In Safari, tap " + SHARE_SVG + " at the bottom of the screen",
      "Scroll down the list and tap <b>Add to Home Screen</b>, then <b>Add</b>",
    ];
    if (mode === "ios-safari") return [
      "Tap " + SHARE_SVG + " at the bottom of Safari",
      "Scroll down past the row of apps and tap <b>Add to Home Screen</b>",
      "Tap <b>Add</b>. It is on your phone now",
    ];
    if (mode === "android-inapp") return [
      "You are in an app's own browser. Tap " + DOTS_SVG + " and choose <b>Open in Chrome</b>",
      "In Chrome, tap " + DOTS_SVG + " again",
      "Tap <b>Install app</b> or <b>Add to Home screen</b>",
    ];
    if (mode === "android-prompt") return [
      "Tap <b>Install</b> below and confirm",
      "It lands on your home screen like any other app",
    ];
    if (mode === "android-menu") return [
      "Tap " + DOTS_SVG + " for the browser menu",
      "Tap <b>Install app</b> or <b>Add to Home screen</b>",
    ];
    if (mode === "desktop") return [
      "This one is worth doing on your phone, which is where you will use it",
      "Open the trip link there, then add it to your home screen",
    ];
    return [];
  }

  /* The honest reason, which differs by platform. On iPhone it is not a
     nicety: a trip in a Safari tab receives no notifications, ever. */
  function why(mode) {
    if (mode === "ios-safari" || mode === "ios-inapp")
      return "On iPhone this is the only way to get alerts. A trip left in a browser tab cannot receive them at all.";
    if (mode === "desktop")
      return "You can keep using it here. The home screen bit only matters on a phone.";
    return "One tap to open, it works with no signal, and you get alerts when plans change.";
  }
  function heading(mode) {
    if (mode === "ios-inapp" || mode === "android-inapp") return "Open this in your browser first";
    if (mode === "desktop") return "Add it on your phone";
    return "Put it on your home screen";
  }
  var needsBrowserFirst = function (mode) { return mode === "ios-inapp" || mode === "android-inapp"; };

  var api = { environment: environment, steps: steps, why: why, heading: heading,
              needsBrowserFirst: needsBrowserFirst, SHARE_SVG: SHARE_SVG, PLUS_SVG: PLUS_SVG, DOTS_SVG: DOTS_SVG };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.INSTALL = api;
})(typeof window !== "undefined" ? window : globalThis);
