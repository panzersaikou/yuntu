import { cloudScan } from "./cloudVision.js";
import { review, scanPayload } from "./tickets.js";
import {
  chatPayload,
  validQuestion,
  readStop,
  workersChat,
  chatMessages,
  parseChatText,
  passengerText,
  inferenceInfo,
} from "./assistant.js";

const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
const fail = (status) => json({ error: status }, status);
export function limit(env, action) {
  const value = action === "ask" ? env.CHAT_DAILY_LIMIT : env.SCAN_DAILY_LIMIT;
  if (value == null || value === "unlimited") return Infinity;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}
async function read(req, limit) {
  if (
    !req.body ||
    !req.headers.get("Content-Type")?.match(/^application\/json(?:;|$)/i)
  )
    return fail(415);
  if (Number(req.headers.get("Content-Length")) > limit) return fail(413);
  let size = 0;
  const parts = [];
  for await (const chunk of req.body) {
    size += chunk.byteLength;
    if (size > limit) return fail(413);
    parts.push(chunk);
  }
  try {
    return JSON.parse(await new Blob(parts).text());
  } catch {
    return fail(400);
  }
}
function validImage(image) {
  if (
    typeof image !== "string" ||
    !image.startsWith("/9j/") ||
    image.length % 4 ||
    image.length > 2796204
  )
    return false;
  try {
    const bytes = atob(image);
    return (
      bytes.length > 24 && bytes.length <= 2097152 && bytes.endsWith("\xff\xd9")
    );
  } catch {
    return false;
  }
}
export async function handle(request, env, send = fetch) {
  const url = new URL(request.url);

  const openAI = Boolean(env.OPENAI_API_KEY?.trim());
  const models = [];
  // The phone selects only a fixed alias. Keys and endpoint URLs stay here.
  if (limit(env, "ask") > 0) {
    if (env.DEEPSEEK_API_KEY?.trim())
      models.push({ id: "deepseek", provider: "DeepSeek", label: "DeepSeek" });
    if (openAI) models.push({ id: "openai", provider: "OpenAI", label: "GPT" });
    if (env.AI) {
      models.push({ id: "gpt", provider: "Cloudflare", label: "GPT-OSS 20B" });
      if (env.CF_DEEPSEEK === "1")
        models.push({
          id: "flash",
          provider: "Cloudflare",
          label: "DeepSeek V4.1",
        });
      models.push({ id: "llama", provider: "Cloudflare", label: "Llama 3.3" });
    }
  }
  const scanProvider =
    limit(env, "scan") === 0
      ? null
      : openAI
        ? "OpenAI"
        : env.AI
          ? "Cloudflare"
          : null;
  const provider = models[0]?.provider ?? null;
  if (url.pathname === "/api/status" && request.method === "GET")
    return json({
      chat: !!provider,
      scan: !!scanProvider,
      provider,
      models,
      scanProvider,
    });
  if (!["/api/ask", "/api/scan"].includes(url.pathname)) return fail(404);
  if (request.method !== "POST") return fail(405);
  const site = request.headers.get("Sec-Fetch-Site");
  if (
    request.headers.get("Origin") !== url.origin ||
    (site && site !== "same-origin")
  )
    return fail(403);
  const action = url.pathname.slice(5);
  const ticket = action === "scan";
  const requested = request.headers.get("X-Yuntu-Model");
  const displayed = request.headers.get("X-Yuntu-Provider") || "OpenAI";
  const selected = models.find(
    (m) => m.provider === displayed && (!requested || requested === m.id),
  );
  // Never silently forward an old tab's input to a different provider.
  if (ticket ? scanProvider !== displayed : !selected) return fail(503);
  const body = await read(request, ticket ? 3 * 1024 * 1024 : 32768);
  if (body instanceof Response) return body;
  if (ticket) {
    if (body?.consent !== true) return fail(403);
    if (Object.keys(body).length !== 2 || !validImage(body.image))
      return fail(422);
  } else if (!validQuestion(body)) return fail(422);

  // Only use the shared counter when the operator explicitly sets a cap.
  if (Number.isFinite(limit(env, action))) {
    try {
      const budget = env.BUDGET.get(env.BUDGET.idFromName("yuntu"));
      if (!(await budget.reserve(action))) return fail(429);
    } catch {
      return fail(503);
    }
  }
  try {
    if (ticket && scanProvider === "Cloudflare") {
      const fields = await cloudScan(env.AI, body.image);
      return fields ? json(fields) : fail(422);
    }
    if (!ticket && selected.provider === "Cloudflare") {
      const run = async (id) => {
        const reply = await workersChat(env.AI, body, id);
        if (!reply) throw Error("Invalid answer");
        return json({ ...reply, model: id });
      };
      try {
        return await run(selected.id);
      } catch (error) {
        if (selected.id === "llama") throw error;
        // Same Cloudflare binding. The message displays the actual model.
        return await run("llama");
      }
    }
    if (!ticket && selected.id === "deepseek") {
      const response = await send("https://api.deepseek.com/chat/completions", {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(24500),
        headers: {
          Authorization: "Bearer " + env.DEEPSEEK_API_KEY.trim(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: env.DEEPSEEK_MODEL || "deepseek-flash",
          messages: chatMessages(body, "DeepSeek"),
          thinking: { type: "disabled" },
          stream: false,
          max_tokens: 320,
        }),
      });
      if (!response.ok) return fail(response.status === 429 ? 429 : 502);
      const result = await response.json();
      const reply = parseChatText(result?.choices?.[0]?.message?.content, body);
      return reply
        ? json({ ...reply, model: selected.id, ...inferenceInfo(result) })
        : fail(502);
    }
    const response = await send("https://api.openai.com/v1/responses", {
      method: "POST",
      redirect: "manual",
      headers: {
        Authorization: "Bearer " + env.OPENAI_API_KEY.trim(),
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(ticket ? 48000 : 24500),
      body: JSON.stringify({
        model:
          (ticket ? env.OPENAI_VISION_MODEL : env.OPENAI_CHAT_MODEL) ||
          "gpt-4.1-mini",
        store: false,
        ...(ticket ? scanPayload(body) : chatPayload(body)),
      }),
    });
    if (!response.ok) return fail(response.status === 429 ? 429 : 502);
    const result = await response.json();
    if (
      !ticket &&
      result.status === "completed" &&
      body.route &&
      body.progress !== "arrived"
    ) {
      const calls =
        result.output?.filter((item) => item.type === "function_call") ?? [];
      if (calls.length) {
        const preview = calls.length === 1 && readStop(calls[0]);
        return preview
          ? json({ preview, model: selected.id, ...inferenceInfo(result) })
          : fail(502);
      }
    }
    const parts = result.output
      ?.filter((m) => m.type === "message" && m.role === "assistant")
      .flatMap((m) => m.content);
    if (
      result.status !== "completed" ||
      parts?.length !== 1 ||
      parts[0].type !== "output_text"
    )
      return fail(502);
    if (!ticket) {
      const answer = passengerText(parts[0].text);
      return answer
        ? json({ answer, model: selected.id, ...inferenceInfo(result) })
        : fail(502);
    }
    const fields = review(JSON.parse(parts[0].text));
    return fields ? json(fields) : fail(422);
  } catch (e) {
    // Never echo upstream errors, questions or images, even when parsing fails.
    return fail(["TimeoutError", "AbortError"].includes(e?.name) ? 504 : 502);
  }
}
