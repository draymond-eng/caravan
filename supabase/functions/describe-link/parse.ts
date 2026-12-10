// =============================================================================
// SquadTrip - describe-link: reading a post, with no network and no Deno in it.
//
// The fragile part of this feature is pulling a caption out of someone else's
// HTML, so it lives here on its own where it can be run against fixtures
// instead of only against the live site.
// =============================================================================

export type Platform = { name: string; kind: "instagram" | "tiktok" | "youtube"; id: string };

/* The same three platforms the app plays inline, recognised the same way: by
   hostname through the URL parser, so "notinstagram.com" is not Instagram. */
export function platformOf(raw: string): Platform | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname.toLowerCase();
  const path = u.pathname + u.search;
  let m: RegExpMatchArray | null;
  if (/(^|\.)instagram\.com$/.test(h) && (m = path.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/)))
    return { name: "Instagram", kind: "instagram", id: m[1] };
  if (/(^|\.)tiktok\.com$/.test(h) && (m = path.match(/\/video\/(\d+)/)))
    return { name: "TikTok", kind: "tiktok", id: m[1] };
  if (/(^|\.)youtu\.be$/.test(h) && (m = u.pathname.match(/^\/([A-Za-z0-9_-]{6,})/)))
    return { name: "YouTube", kind: "youtube", id: m[1] };
  if (/(^|\.)youtube\.com$/.test(h) && (m = path.match(/(?:shorts\/|live\/|v=|embed\/)([A-Za-z0-9_-]{6,})/)))
    return { name: "YouTube", kind: "youtube", id: m[1] };
  return null;
}

export const strip = (s: string): string =>
  String(s || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\s+/g, " ").trim();

export type Caption = { text: string; author: string };

/* oEmbed, which TikTok and YouTube both publish and which is a contract rather
   than a page we are reading over someone's shoulder. */
export function captionFromOembed(raw: string): Caption | null {
  let o: Record<string, unknown>;
  try { o = JSON.parse(raw); } catch { return null; }
  const text = typeof o?.title === "string" ? strip(o.title) : "";
  if (!text) return null;
  return { text: text.slice(0, 600), author: typeof o?.author_name === "string" ? strip(o.author_name) : "" };
}

/* Instagram publishes no oEmbed without a Facebook app, so this reads the
   public embed page the app already frames. Three ways in, each weaker than
   the last, and no caption at all is a perfectly normal answer: the post may
   be private, or the page may have changed. The caller falls back. */
export function captionFromInstagram(html: string): Caption | null {
  const h = String(html || "");
  let text = "";
  const block = h.match(/<div[^>]*class="[^"]*\bCaption\b[^"]*"[^>]*>([\s\S]{0,4000}?)<\/div>/);
  if (block) {
    text = strip(block[1]);
    // the block leads with the handle, as "someone:" or "someone Verified"
    text = text.replace(/^[A-Za-z0-9._]{1,40}\s*(?:Verified)?\s*[:•]?\s*/, "").trim();
  }
  if (!text) {
    const og = h.match(/property=["']og:description["']\s+content=["']([^"']{0,600})["']/);
    if (og) text = strip(og[1]).replace(/^\d[\d,.KMkm]*\s+likes?,\s*\d[\d,.KMkm]*\s+comments?\s*[-–]\s*/i, "");
  }
  if (!text) {
    const twitter = h.match(/name=["']twitter:description["']\s+content=["']([^"']{0,600})["']/);
    if (twitter) text = strip(twitter[1]);
  }
  if (!text) return null;
  const who = h.match(/class="[^"]*\bUsernameText\b[^"]*">([^<]{1,60})</);
  return { text: text.slice(0, 600), author: who ? strip(who[1]) : "" };
}

/* A caption is only worth sending on if there are words in it. A row of
   hashtags, an emoji and nothing else, or a bare handle tells the model
   nothing and produces a title that is worse than the plain link card. */
export function worthReading(c: Caption | null): boolean {
  if (!c || !c.text) return false;
  const words = c.text
    .replace(/#[^\s#]+/g, " ")
    .replace(/@[^\s@]+/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .split(/\s+/).filter((w) => w.length > 1);
  return words.length >= 3;
}
