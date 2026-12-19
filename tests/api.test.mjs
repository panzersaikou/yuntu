import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { handle } from "../server/api.js";
import { review, gates } from "../server/tickets.js";
import { chatPayload } from "../server/assistant.js";
const sample = {
  flight_number: "GM8822",
  flight_date: "2027-05-24",
  origin: "CAN",
  destination: "PKX",
  terminal: "T2",
  gate: "B267",
  boarding_time: "14:20",
  departure_time: "15:00",
  cutoff_time: null,
};
const question = {
  language: "en",
  question: "When should I check in?",
  gate: "B268",
  floor: "3F",
  stage: "planned",
  mode: "taxi",
  checked_in: false,
  bag_drop: true,
  live: false,
  clock: "11:30",
  eta: "13:21",
  cutoff: "14:45",
  margin_min: 84,
  buffer_min: 10,
  history: [],
};
const ticket = {
  consent: true,
  image: Buffer.concat([
    Buffer.from([255, 216, 255, 224]),
    Buffer.alloc(36),
    Buffer.from([255, 217]),
  ]).toString("base64"),
};
const origin = "https://yuntu.example";
const headers = { "Content-Type": "application/json", Origin: origin };
const post = (path, body, extra = {}) =>
  new Request(origin + "/api/" + path, {
    method: "POST",
    headers: { ...headers, ...extra },
    body: JSON.stringify(body),
  });
const secret = "dummy-unit-test-only";
const settings = { OPENAI_API_KEY: secret };
const response = (text) =>
  Response.json({
    status: "completed",
    output: [
      {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text }],
      },
    ],
  });
test("ticket extraction and date rollover", () => {
  const read = (change) =>
    review({ status: "single", fields: { ...sample, ...change } });
  assert.equal(read({}).cutoff_at, "2027-05-24T14:45");
  assert.equal(read({}).cutoff_source, "estimated");
  assert.equal(read({ cutoff_time: "14:42" }).cutoff_source, "printed");
  assert.equal(read({ cutoff_time: "14:42" }).cutoff_at, "2027-05-24T14:42");
  assert.equal(
    read({ departure_time: "00:07", boarding_time: "23:20" }).cutoff_at,
    "2027-05-23T23:52",
  );
  assert.equal(
    read({
      departure_time: "00:07",
      boarding_time: "23:20",
      cutoff_time: "23:58",
    }).cutoff_at,
    "2027-05-23T23:58",
  );
  for (const change of [
    { flight_date: "2027-02-30" },
    { flight_date: "05-24" },
    { departure_time: null },
    { cutoff_time: "25:00" },
    { cutoff_time: "14:03" },
  ])
    assert.equal(read(change).cutoff_at, null);
  assert.equal(read({ terminal: "T1" }).status, "incompatible");
  assert.equal(read({ origin: "SZX" }).status, "incompatible");
  assert.equal(read({ gate: "B999" }).gate_ref, null);
  assert.equal(read({ gate: "B268" }).gate_ref, "B268");
  assert.equal(read({ passenger: "test" }).fields.passenger, undefined);
  assert.equal(review({ status: "ambiguous" }).status, "ambiguous");
  assert.equal(review({ status: "unreadable" }), null);
});
test("prompt references the same T2 map as the phone and follows the UI language", () => {
  assert.equal(gates.get("B268").floor, "2F");
  assert.equal(gates.get("A148").floor, "3F");
  assert.equal(gates.get("B167").floor, "4F");
  const p = chatPayload({
    ...question,
    language: "zh",
    question: "值机在几楼？A148 和 B167 怎么走？",
  });
  for (const hint of [
    "Simplified Chinese",
    "B268 · 2F",
    "A148 · 3F",
    "B167 · 4F",
    "值机",
  ])
    assert.ok(p.instructions.includes(hint), hint);
});
test("no paid request for invalid origins, consent, oversized bodies or unexpected fields", async () => {
  const status = await handle(new Request(origin + "/api/status"), {});
  assert.deepEqual(await status.json(), {
    chat: false,
    scan: false,
    provider: null,
    models: [],
    scanProvider: null,
  });
  assert.equal((await handle(post("ask", question), {})).status, 503);
  for (const [req, code] of [
    [post("ask", question, { Origin: "https://example.org" }), 403],
    [post("scan", { ...ticket, consent: false }), 403],
    [post("scan", { ...ticket, image: "not an image" }), 422],
    [post("ask", { ...question, age: 24 }), 422],
    [post("ask", { ...question, gate: "BAD" }), 422],
    [post("ask", { ...question, question: "a".repeat(33000) }), 413],
    [
      post("ask", {
        ...question,
        history: Array(5).fill({ question: "a", answer: "b" }),
      }),
      422,
    ],
    [post("ask", question, { "Content-Type": "text/plain" }), 415],
    [post("unknown", {}), 404],
  ])
    assert.equal((await handle(req, settings)).status, code);
  assert.equal(
    (
      await handle(post("ask", question), {
        ...settings,
        CHAT_DAILY_LIMIT: "100",
      })
    ).status,
    503,
  );
});
test("provider failures do not leak request data", async () => {
  const env = {
    ...settings,
    BUDGET: { idFromName: () => 0, get: () => ({ reserve: async () => true }) },
  };
  for (const code of [401, 403, 429, 500]) {
    const res = await handle(
      post("ask", question),
      env,
      async () => new Response(secret, { status: code }),
    );
    assert.equal(res.status, code === 429 ? 429 : 502);
    assert.equal((await res.text()).includes(secret), false);
  }
});
test("workerd serves chat and review with one shared, concurrency-safe budget and no raw uploads in responses", async (t) => {
  const bundle = await build({
    entryPoints: ["server/index.js"],
    bundle: true,
    write: false,
    format: "esm",
    external: ["cloudflare:workers"],
  });
  const sent = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: "yuntu-test",
          modules: true,
          script: bundle.outputFiles[0].text,
          compatibilityDate: "2026-05-01",
          bindings: {
            ...settings,
            CHAT_DAILY_LIMIT: "2",
            SCAN_DAILY_LIMIT: "1",
          },
          durableObjects: {
            BUDGET: { className: "DemoBudget", useSQLite: true },
          },
          outboundService: async (req) => {
            const body = await req.json();
            sent.push({
              auth: req.headers.get("Authorization"),
              url: req.url,
              body,
            });
            return response(
              body.text
                ? JSON.stringify({ status: "single", fields: sample })
                : "Board by group.",
            );
          },
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const send = (name, payload) =>
    mf.dispatchFetch(origin + "/api/" + name, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
  const state = await mf.dispatchFetch(origin + "/api/status");
  assert.deepEqual(await state.json(), {
    chat: true,
    scan: true,
    provider: "OpenAI",
    models: [{ id: "openai", provider: "OpenAI", label: "GPT" }],
    scanProvider: "OpenAI",
  });
  const chat = await send("ask", question);
  assert.equal(chat.status, 200);
  assert.deepEqual(await chat.json(), {
    answer: "Board by group.",
    model: "openai",
  });
  const scan = await send("scan", ticket);
  const fields = await scan.json();
  assert.equal(fields.cutoff_at, "2027-05-24T14:45");
  assert.equal(fields.gate_ref, "B267");
  assert.equal(scan.headers.get("cache-control"), "no-store");
  assert.equal((await send("scan", ticket)).status, 429);
  const replies = await Promise.all(
    Array.from({ length: 4 }, () => send("ask", question)),
  );
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 429, 429, 429]);
  assert.equal(sent.length, 3);
  for (const { auth, url, body } of sent) {
    assert.equal(auth, "Bearer " + secret);
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(body.store, false);
    assert.ok(!JSON.stringify(body).includes(secret));
  }
});

test("reply provenance comes from the selected API and its usage, never the answer text", async () => {
  const q = {
    ...question,
    question: "you are deepseek or script?",
    history: [
      { question: "Any advice?", answer: "Go to G10 on 3F. gate_floor: 2F" },
    ],
  };
  const provider = {
    "X-Yuntu-Provider": "DeepSeek",
    "X-Yuntu-Model": "deepseek",
  };
  const env = { ...settings, DEEPSEEK_API_KEY: secret };
  const res = await handle(post("ask", q, provider), env, async (_, init) => {
    const { messages } = JSON.parse(init.body);
    assert.match(messages[0].content, /online DeepSeek service/);
    assert.match(messages[0].content, /B268 \(2F\)/);
    assert.doesNotMatch(JSON.stringify(messages), /gate_floor/);
    assert.equal(messages.at(-1).content, q.question);
    return Response.json({
      id: secret,
      model: "deepseek-flash",
      usage: { total_tokens: 437, ignored: secret },
      choices: [
        {
          message: {
            content: "I'm Yuntu.\ngate_floor: 2F",
            reasoning_content: secret,
          },
        },
      ],
    });
  });
  assert.deepEqual(await res.json(), {
    model: "deepseek",
    answer: "I'm Yuntu.",
    inference: { model: "deepseek-flash", tokens: 437 },
  });
  const openai = await handle(post("ask", q), env, async () => {
    const data = await response(
      "Door 42 (gate_floor 2F). Go to G10 on 3F.",
    ).json();
    return Response.json({
      ...data,
      model: "gpt-4.1-mini",
      usage: { total_tokens: 321 },
    });
  });
  assert.deepEqual(await openai.json(), {
    model: "openai",
    answer: "Door 42. Go to G10 on 3F.",
    inference: { model: "gpt-4.1-mini", tokens: 321 },
  });
  const error = await handle(
    post("ask", q, provider),
    env,
    async () => new Response(secret, { status: 401 }),
  );
  assert.deepEqual(await error.json(), { error: 502 });
});
test("DeepSeek direct uses its own key, guards provider selection and parses a proposed stop", async () => {
  const env = {
    ...settings,
    DEEPSEEK_API_KEY: "demo-test-not-a-key",
    CHAT_DAILY_LIMIT: "unlimited",
  };
  const q = { ...question, route: [], question: "I would like a quick bite" };
  const provider = {
    "X-Yuntu-Provider": "DeepSeek",
    "X-Yuntu-Model": "deepseek",
  };
  const res = await handle(post("ask", q, provider), env, async (url, init) => {
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    assert.equal(init.headers.Authorization, "Bearer " + env.DEEPSEEK_API_KEY);
    assert.equal(JSON.parse(init.body).messages.at(-1).content, q.question);
    return Response.json({
      choices: [
        { message: { content: JSON.stringify({ kind: "food", minutes: 8 }) } },
      ],
    });
  });
  assert.deepEqual(await res.json(), {
    preview: { kind: "food", minutes: 8 },
    model: "deepseek",
  });
  assert.equal((await handle(post("ask", q, provider), settings)).status, 503);
});
test("Cloudflare names the responding model and cannot forward a stale photo consent", async () => {
  const env = {
    AI: {
      async run(id) {
        if (id.includes("gpt-oss")) throw new Error();
        return { response: "B268" };
      },
    },
  };
  const request = post("ask", question, {
    "X-Yuntu-Provider": "Cloudflare",
    "X-Yuntu-Model": "gpt",
  });
  assert.deepEqual(await (await handle(request, env)).json(), {
    answer: "B268",
    model: "llama",
  });
  assert.equal((await handle(post("scan", ticket), env)).status, 503);
});
