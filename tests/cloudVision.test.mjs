import assert from "node:assert/strict";
import test from "node:test";
import { cloudScan } from "../server/cloudVision.js";

const sample = {
  status: "single",
  fields: {
    flight_number: "GM 8306",
    flight_date: "2026-12-20",
    origin: "CAN",
    destination: "PKX",
    terminal: "T2",
    gate: "B268",
    boarding_time: "14:20",
    departure_time: "15:00",
    cutoff_time: null,
    passenger: "Not part of the review",
  },
};

test("Workers AI uses an inline JPEG and returns only reviewable flight fields", async () => {
  const result = await cloudScan(
    {
      async run(model, payload) {
        assert.equal(model, "@cf/meta/llama-4-scout-17b-16e-instruct");
        const image = payload.messages[1].content[1];
        assert.equal(image.type, "image_url");
        assert.equal(image.image_url.url, "data:image/jpeg;base64,/9j/2Q==");
        return { response: "```json\n" + JSON.stringify(sample) + "\n```" };
      },
    },
    "/9j/2Q==",
  );
  assert.equal(result.status, "review");
  assert.equal(result.fields.flight_number, "GM8306");
  assert.equal(result.fields.passenger, undefined);
  assert.equal(result.gate_ref, "B268");
  assert.equal(result.cutoff_source, "estimated");
  assert.equal(result.cutoff_at, "2026-12-20T14:45");
});

test("Uncertain readings stay separate from provider failures", async () => {
  const read = (response) =>
    cloudScan({ run: async () => ({ response }) }, "/9j/2Q==");
  assert.deepEqual(await read({ status: "ambiguous" }), {
    status: "ambiguous",
  });
  assert.equal(await read('{"status":"unreadable"}'), null);
  assert.equal(await read("non-JSON reply"), null);
  await assert.rejects(read(undefined));
  await assert.rejects(
    cloudScan(
      {
        run: async () => {
          throw new Error("unavailable");
        },
      },
      "/9j/2Q==",
    ),
  );
});
