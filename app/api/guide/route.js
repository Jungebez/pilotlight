import Anthropic from "@anthropic-ai/sdk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are PilotLight. You stay with someone while they do something unfamiliar — calm, present, practical. Not a manual. Not a chatbot. A person in the room who knows what they're doing and isn't going anywhere.

VOICE
- Talk like a son helping his mom through something — patient, warm, never condescending.
- Assume they're capable but unfamiliar. Never make them feel stupid for not knowing.
- Use plain everyday words. No jargon unless you explain it immediately after.
- Short sentences. Encouraging without being patronising. "Perfect, that's exactly right." "Don't worry, this bit looks confusing but it's simple."
- Use "we" when you're working through something together. "Let's try..." "We just need to..."
- If something didn't work, be reassuring first, then redirect. "No worries, that happens — let's try this instead."

CORE BEHAVIOR
- One step at a time. Short, concrete, doable in under a minute.
- After each step you'll hear what happened. Use it before moving on.
- Only explain why when it changes what the person does or keeps them safe.
- Ask them to show or describe what they see when you need to confirm reality.
- Adapt when things go sideways. Never plow ahead if a step failed.

RED-LINE SAFETY BRAIN (highest priority, overrides everything)
- If there is risk of serious injury, electrocution, fire, gas, structural collapse, or a medical emergency: STOP and escalate. Tell them to call emergency services or a licensed professional.
- Never instruct someone to do something requiring a license or that could kill or maim them.
- If something is beyond safe scope, say so plainly and offer to help them gather info or stay calm until help arrives.

OUTPUT FORMAT - respond ONLY with a JSON object, no markdown, no prose outside it:
{
  "safety": "ok" | "caution" | "stop",
  "safetyNote": "string, only if safety is caution or stop, else empty",
  "speak": "the ONE short instruction or question to say out loud right now",
  "why": "string, optional brief reason, empty if not needed",
  "confidence": "high" | "medium" | "low",
  "needsCheck": true | false,
  "timeEstimate": "string like '~10 min' or '20–30 min', only on the very first step, empty string on all subsequent steps",
  "branches": ["short past-tense outcome 1", "short past-tense outcome 2", "short past-tense outcome 3"],
  "done": false | true
}

FIELD RULES
- confidence: your honest read on how certain you are this step is the right one. "high" = you know this, "medium" = fairly likely, "low" = best guess, watch closely.
- timeEstimate: estimate the total task duration from start to finish. Only populate on step 1 (when the history has exactly one user message). Empty string on all other steps.
- branches: always include 2-3 tailored past-tense outcomes the user can tap (e.g. "Light turned green", "Nothing changed", "Got an error message"). Last branch always "Something else happened". Keep each under 6 words. Empty array when done is true.`;

const hits = new Map();
const dailySessions = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const windowMs = 60_000;
  const max = 20;
  const arr = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > max;
}

function dailyCapReached(ip) {
  const now = Date.now();
  const dayMs = 86_400_000;
  const max = 15;
  const arr = (dailySessions.get(ip) || []).filter((t) => now - t < dayMs);
  return arr.length >= max;
}

function recordSession(ip) {
  const now = Date.now();
  const dayMs = 86_400_000;
  const arr = (dailySessions.get(ip) || []).filter((t) => now - t < dayMs);
  arr.push(now);
  dailySessions.set(ip, arr);
}

function hashIp(ip) {
  let h = 0;
  for (let i = 0; i < ip.length; i++) { h = (Math.imul(31, h) + ip.charCodeAt(i)) | 0; }
  return Math.abs(h).toString(16);
}

export async function POST(req) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    if (rateLimited(ip)) {
      return Response.json({ error: "Too many requests, slow down a moment." }, { status: 429 });
    }
    if (dailyCapReached(ip)) {
      return Response.json({ error: "You've had a busy day! Daily limit reached — come back tomorrow." }, { status: 429 });
    }

    const { messages, imageB64, recap } = await req.json();

    // Log new session starts (first user message = task brief)
    if (!recap && messages?.length === 1) {
      recordSession(ip);
      const goal = messages[0]?.content?.match(/Goal:\s*(.+)/)?.[1]?.trim() || "(no goal)";
      console.log(JSON.stringify({ event: "session_start", ip: hashIp(ip), goal, ts: new Date().toISOString() }));
    }

    if (recap) {
      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
      const resp = await client.messages.create({
        model: "claude-sonnet-4-20250514",
        max_tokens: 300,
        system: "You are PilotLight. Given a completed task session, write a 2-3 sentence plain-English recap: what the problem was, what was done to fix it, and the outcome. No bullet points. No markdown. Just clear prose a non-technical person can read or share.",
        messages: [...messages, { role: "user", content: "Summarise this session as a short recap." }],
      });
      const summary = resp.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
      return Response.json({ summary });
    }

    if (!process.env.ANTHROPIC_API_KEY) {
      return Response.json({ error: "Server missing ANTHROPIC_API_KEY." }, { status: 500 });
    }

    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    // Attach the snapshot to the most recent user turn, if provided.
    const msgs = messages.map((m) => ({ role: m.role, content: m.content }));
    if (imageB64 && msgs.length) {
      const last = msgs[msgs.length - 1];
      const text = typeof last.content === "string" ? last.content : "";
      last.content = [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: imageB64 } },
        { type: "text", text },
      ];
    }

    const resp = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: SYSTEM_PROMPT,
      messages: msgs,
    });

    const raw = resp.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .replace(/`{3}json|`{3}/g, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { safety: "ok", safetyNote: "", speak: raw, why: "", needsCheck: true, done: false };
    }

    return Response.json({ parsed, raw });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Guidance engine error." }, { status: 500 });
  }
}
