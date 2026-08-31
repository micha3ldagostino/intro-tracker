// Shared state for the intro-rounds tracker.
//
// Storage is one Redis hash: field = person id, value = JSON {st, meet, note}.
// A hash means each row is written independently, so two people editing
// different rows at the same time never overwrite each other.
//
// Env vars come from the Upstash Redis integration on Vercel. Both the
// KV_* and UPSTASH_* names are accepted, since the marketplace has used both.

const KEY = "barsys:intro-rounds:v1";

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";

// Meetings already booked when the tracker went up. Written with HSETNX, so
// they seed an empty store and never overwrite an edit made later.
const SEED = {
  thomas: { st: "Set", meet: "Wed 10:00am", note: "" }
};

const ID_PATTERN = /^[a-z0-9_-]{1,40}$/;
const MAX_MEET = 120;
const MAX_NOTE = 400;

async function redis(command) {
  const response = await fetch(REDIS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(command)
  });

  if (!response.ok) {
    throw new Error(`Redis responded ${response.status}`);
  }

  const body = await response.json();
  if (body.error) throw new Error(body.error);
  return body.result;
}

// HGETALL comes back over REST as a flat [field, value, field, value] array.
function toObject(flat) {
  const out = {};
  if (!Array.isArray(flat)) return out;
  for (let i = 0; i < flat.length; i += 2) {
    try {
      out[flat[i]] = JSON.parse(flat[i + 1]);
    } catch {
      // skip a field that isn't valid JSON rather than failing the whole read
    }
  }
  return out;
}

function clean(rec) {
  return {
    st: rec.st === "Set" ? "Set" : "Open",
    meet: String(rec.meet == null ? "" : rec.meet).slice(0, MAX_MEET),
    note: String(rec.note == null ? "" : rec.note).slice(0, MAX_NOTE)
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (!REDIS_URL || !REDIS_TOKEN) {
    return res.status(503).json({
      error: "storage-not-configured",
      message:
        "Add the Upstash Redis integration to this Vercel project, then redeploy. " +
        "It sets KV_REST_API_URL and KV_REST_API_TOKEN automatically."
    });
  }

  try {
    if (req.method === "GET") {
      let state = toObject(await redis(["HGETALL", KEY]));

      if (Object.keys(state).length === 0) {
        for (const [id, rec] of Object.entries(SEED)) {
          await redis(["HSETNX", KEY, id, JSON.stringify(clean(rec))]);
        }
        state = toObject(await redis(["HGETALL", KEY]));
      }

      return res.status(200).json({ state });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      const id = body && body.id;
      const rec = body && body.rec;

      if (typeof id !== "string" || !ID_PATTERN.test(id) || !rec || typeof rec !== "object") {
        return res.status(400).json({ error: "bad-request", message: "Expected {id, rec}." });
      }

      const saved = clean(rec);
      await redis(["HSET", KEY, id, JSON.stringify(saved)]);
      return res.status(200).json({ ok: true, id, rec: saved });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "method-not-allowed" });
  } catch (error) {
    return res.status(500).json({
      error: "storage-error",
      message: String((error && error.message) || error)
    });
  }
}
