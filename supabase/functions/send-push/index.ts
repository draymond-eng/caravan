// =============================================================================
// SquadTrip - "send-push" Edge Function.
// Posts an announcement to a trip and pushes it to every subscribed phone.
//
// Deploy (Supabase Dashboard -> Edge Functions -> Deploy new function):
//   name: send-push  ·  paste this file  ·  turn OFF "Verify JWT"
// Secrets (Edge Functions -> Secrets):
//   VAPID_PUBLIC   = the public key (also in js/config.js)
//   VAPID_PRIVATE  = the private key (SECRET, server only)
//   VAPID_SUBJECT  = mailto:you@example.com
//
// Implements RFC 8291 (aes128gcm web push) + VAPID with WebCrypto only, so
// there are no npm dependencies to break in the edge runtime.
// =============================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/* ---- small helpers -------------------------------------------------------- */
const enc = new TextEncoder();
function b64uToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/* A key copied out of a terminal and pasted into a web form arrives with a
   trailing newline as often as not, and some generators pad with "=".
   WebCrypto will not take either in a JWK field: it refuses the whole key
   with "invalid b64 coordinate", which names the symptom and not the cause.
   So normalise whatever was pasted before handing it over. */
function b64uClean(s: string): string {
  return String(s || "").trim().replace(/\s+/g, "")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function bytesToB64u(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function cat(...arrs: Uint8Array[]): Uint8Array {
  const len = arrs.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}

/* ---- VAPID: signed JWT proving who is sending ----------------------------- */
async function vapidHeader(endpoint: string): Promise<string> {
  const pub = b64uClean(Deno.env.get("VAPID_PUBLIC") || "");
  const priv = b64uClean(Deno.env.get("VAPID_PRIVATE") || "");
  const subject = (Deno.env.get("VAPID_SUBJECT") || "mailto:hello@joinsquadtrip.com").trim();
  const pubBytes = b64uToBytes(pub); // 65 bytes: 0x04 || x(32) || y(32)

  /* Say which key is wrong and how, because "invalid b64 coordinate" from
     deep inside WebCrypto sends you looking in the wrong place. */
  if (pubBytes.length !== 65 || pubBytes[0] !== 4)
    throw new Error(`VAPID_PUBLIC is not a P-256 public key: ${pubBytes.length} bytes, expected 65`);
  const privBytes = b64uToBytes(priv);
  if (privBytes.length !== 32)
    throw new Error(`VAPID_PRIVATE is not a P-256 private key: ${privBytes.length} bytes, expected 32. Check the whole value was pasted, public and private not swapped.`);

  const jwk: JsonWebKey = {
    kty: "EC", crv: "P-256",
    x: bytesToB64u(pubBytes.slice(1, 33)),
    y: bytesToB64u(pubBytes.slice(33, 65)),
    d: priv,
    ext: true,
  };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);

  const aud = new URL(endpoint).origin;
  const header = bytesToB64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = bytesToB64u(enc.encode(JSON.stringify({
    aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject,
  })));
  const signing = `${header}.${payload}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(signing)));
  return `vapid t=${signing}.${bytesToB64u(sig)}, k=${pub}`;
}

/* ---- Payload encryption (RFC 8291, aes128gcm) ----------------------------- */
async function encryptPayload(p256dh: string, auth: string, plaintext: string): Promise<Uint8Array> {
  const uaPublic = b64uToBytes(p256dh);   // 65 bytes
  const authSecret = b64uToBytes(auth);   // 16 bytes

  // Ephemeral sender keypair
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey)); // 65 bytes

  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));

  const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) => {
    const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
  };

  // IKM from the shared secret and the two public keys
  const keyInfo = cat(enc.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, shared, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = cat(enc.encode(plaintext), new Uint8Array([2])); // 0x02 = last record delimiter
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, body));

  // header: salt(16) || record size(4) || key id length(1) || sender public key(65)
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return cat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct);
}

async function pushOne(sub: { endpoint: string; p256dh: string; auth: string }, payload: string) {
  const body = await encryptPayload(sub.p256dh, sub.auth, payload);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      "Authorization": await vapidHeader(sub.endpoint),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "TTL": "86400",
      "Urgency": "high",
    },
    body,
  });
  /* The refusal reason is in the body and it is the only thing that
     distinguishes a key mismatch from a malformed payload. Reading it costs
     one await and saves an afternoon. */
  let detail = "";
  if (res.status < 200 || res.status >= 300) {
    try { detail = (await res.text()).slice(0, 200); } catch { /* nothing to add */ }
  }
  return { status: res.status, detail };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    if (!Deno.env.get("VAPID_PUBLIC") || !Deno.env.get("VAPID_PRIVATE"))
      return json({ error: "VAPID keys are not set in Edge Function secrets." }, 500);

    /* silent: buzz the phones but do not post to Updates. Used by the app
       when something happened that is worth a notification and is already
       visible on its own screen, like a new question to vote on. Without it
       every event would also file an announcement nobody wrote. */
    const { code, title = "", body = "", author = "", silent = false } = await req.json();
    if (!code || typeof code !== "string") return json({ error: "Missing trip code" }, 400);
    if (!body.trim()) return json({ error: "Nothing to send" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const trip = (await supabase.from("trips").select("code,name").eq("code", code.toUpperCase()).maybeSingle()).data;
    if (!trip) return json({ error: "Trip not found" }, 404);

    // Record it so people who miss the notification still see it in the app
    const saved = silent ? null : (await supabase.from("announcements").insert({
      trip: trip.code, title: String(title).slice(0, 120), body: String(body).slice(0, 600), author: String(author).slice(0, 60),
    }).select().single()).data;

    const all = (await supabase.from("push_subs").select("*").eq("trip", trip.code)).data || [];
    /* Nobody needs their own phone buzzing about the thing they just did, and
       it is the quickest way to make people turn notifications back off. */
    const subs = author ? all.filter((s) => String(s.voter || "") !== String(author)) : all;
    const payload = JSON.stringify({
      title: title ? `${trip.name}: ${title}`.slice(0, 90) : trip.name,
      body: String(body).slice(0, 300),
      url: `/?t=${trip.code}`,
      tag: "trip-" + trip.code,
    });

    let sent = 0, dropped = 0;
    /* Anything that is neither a success nor a dead subscription used to be
       discarded, so "sent: 0" was all you ever got and the reason the phone
       maker gave was thrown away. */
    const failed: Array<{ status: number; detail: string }> = [];
    for (const s of subs || []) {
      try {
        const { status, detail } = await pushOne(s, payload);
        if (status === 404 || status === 410) { // subscription is dead, clean it up
          await supabase.from("push_subs").delete().eq("endpoint", s.endpoint);
          dropped++;
        } else if (status >= 200 && status < 300) sent++;
        else {
          console.error("push refused", status, detail);
          failed.push({ status, detail });
        }
      } catch (e) {
        console.error("push failed", e);
        failed.push({ status: 0, detail: String((e && (e as Error).message) || e).slice(0, 200) });
      }
    }
    return json({ ok: true, sent, dropped, subscriptions: (subs || []).length, failed, announcement: saved });
  } catch (e) {
    console.error(e);
    return json({ error: "Unexpected error." }, 500);
  }
});
