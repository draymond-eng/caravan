// =============================================================================
// SquadTrip - "describe-link" Edge Function.
//
// Somebody sees a reel of a place and sends the link. This turns that link into
// an idea the group can read at a glance: a short title, a line about it, and
// which of the six kinds it belongs to.
//
// Deploy (Supabase Dashboard -> Edge Functions -> Deploy new function):
//   name: describe-link  ·  paste this file  ·  turn OFF "Verify JWT"
// Secrets (Edge Functions -> Secrets):
//   ANTHROPIC_API_KEY = your key from console.anthropic.com
//
// It never fails the paste. Every path that cannot produce something better
// returns { ok: false } and the app keeps the plain link card it already had.
// =============================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import { platformOf, captionFromOembed, captionFromInstagram, worthReading } from "./parse.ts";
import type { Platform, Caption } from "./parse.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const KINDS = ["tour", "eat", "drink", "shop", "do", "chill"];

async function grab(url: string, headers: Record<string, string> = {}): Promise<string | null> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "SquadTrip link reader", ...headers } });
    clearTimeout(timer);
    if (!r.ok) return null;
    return await r.text();
  } catch { return null; }
}

/* What the post itself says, in its own words. TikTok and YouTube publish a
   proper oEmbed endpoint and are reliable. Instagram has none without a
   Facebook app, so this reads the public embed page the app already frames,
   which is the most stable thing available: when it changes or the account is
   private there is simply no caption, and the caller falls back. */
async function captionFor(p: Platform, url: string): Promise<Caption | null> {
  if (p.kind === "youtube") {
    const raw = await grab(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
    return raw ? captionFromOembed(raw) : null;
  }
  if (p.kind === "tiktok") {
    const raw = await grab(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
    return raw ? captionFromOembed(raw) : null;
  }
  const html = await grab(`https://www.instagram.com/reel/${p.id}/embed/captioned/`);
  return html ? captionFromInstagram(html) : null;
}

let LAST_AI_ERROR = "";
async function askClaude(prompt: string): Promise<Record<string, unknown> | null> {
  LAST_AI_ERROR = "";
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) { LAST_AI_ERROR = "ANTHROPIC_API_KEY secret is not set"; return null; }
  let resp: Response;
  try {
    resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-5", thinking: { type: "disabled" }, max_tokens: 600,
        messages: [{ role: "user", content: prompt }],
      }),
    });
  } catch (e) { LAST_AI_ERROR = String(e); return null; }
  if (!resp.ok) { LAST_AI_ERROR = `Anthropic ${resp.status}`; return null; }
  const ai = await resp.json();
  let text = ai?.content?.find((c: { type?: string }) => c?.type === "text")?.text ?? "";
  text = String(text).trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a === -1 || b === -1) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    const { code, url } = await req.json();
    if (!code || typeof code !== "string") return json({ error: "Missing trip code" }, 400);
    if (!url || typeof url !== "string" || url.length > 500) return json({ ok: false, why: "no url" });

    const p = platformOf(url);
    if (!p) return json({ ok: false, why: "not a post we read" });

    // the trip has to be real, so this is not an open page-reader for anyone
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: trip } = await supabase.from("trips").select("name,destination,stops").eq("code", code.toUpperCase()).maybeSingle();
    if (!trip) return json({ error: "Trip not found" }, 404);

    const cap = await captionFor(p, url);
    if (!worthReading(cap)) return json({ ok: false, why: `nothing to read from ${p.name}` });

    const where = trip.destination || (trip.stops || []).map((s: { label: string }) => s.label).join(", ") || "";
    const out = await askClaude(
`Somebody on a group trip pasted a ${p.name} post into the trip's ideas board. Turn it into one idea the rest of the group can read at a glance.

The post says:
"""
${cap!.text}
"""
${cap!.author ? `Posted by: ${cap!.author}\n` : ""}The trip goes to: ${where || "somewhere the post may or may not be about"}

Respond with ONLY valid JSON, no markdown fences:
{"title":"...","note":"...","kind":"tour|eat|drink|shop|do|chill","on_topic":true}

Rules:
- title: what the thing IS, in at most 8 words, as a person would say it to a friend. Name the specific place if the post names one. Never a hashtag, never ALL CAPS, never the poster's handle.
- note: one sentence of what is worth knowing, at most 25 words. Only what the post actually says. If it says nothing useful, use an empty string.
- kind: tour for sights and walks, eat for food, drink for bars and nightlife, shop for shopping, do for activities and tickets, chill for onsen, spas, parks and slow days.
- on_topic: false if the post is not about a place or thing you could do on a trip, in which case keep the title short and plain.
- Never use an em dash. Never invent a detail the post does not contain.`);

    if (!out || typeof out.title !== "string" || !out.title.trim())
      return json({ ok: false, why: LAST_AI_ERROR || "could not read it" });

    const kind = KINDS.includes(String(out.kind)) ? String(out.kind) : "do";
    return json({
      ok: true,
      title: String(out.title).trim().slice(0, 80),
      note: typeof out.note === "string" ? out.note.trim().slice(0, 160) : "",
      kind,
      platform: p.name,
      on_topic: out.on_topic !== false,
    });
  } catch (e) {
    console.error("describe-link", e);
    return json({ ok: false, why: "unreadable request" });
  }
});
