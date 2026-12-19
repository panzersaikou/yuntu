import { review, scanPayload } from "./tickets.js";

// Input has already passed the API's consent, size and JPEG checks. The
// Workers binding accepts an inline image URL, never a user-supplied URL.
export async function cloudScan(ai, base64Jpeg) {
  const { instructions, input, text, max_output_tokens } = scanPayload({
    image: base64Jpeg,
  });
  const fields = Object.fromEntries(
    text.format.schema.properties.fields.required.map((key) => [key, null]),
  );
  const result = await ai.run("@cf/meta/llama-4-scout-17b-16e-instruct", {
    messages: [
      { role: "system", content: instructions },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Read the sample boarding pass. Return only one JSON object with this structure: ${JSON.stringify({ status: "single", fields })}. Fill visible values as strings, leaving missing values null. Use status "ambiguous" for multiple journeys or "unreadable" for an unrelated or illegible image.`,
          },
          {
            type: "image_url",
            image_url: { url: input[0].content[1].image_url },
          },
        ],
      },
    ],
    max_tokens: max_output_tokens,
    temperature: 0,
  });

  // Only return the same validated fields shown for an OpenAI scan. Never
  // expose the raw model reply (including in a JSON parse error).
  const value = result?.response ?? result?.choices?.[0]?.message?.content;
  if (value == null) throw new Error("Vision response unavailable");
  if (typeof value !== "string") return review(value);
  try {
    return review(
      JSON.parse(value.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "")),
    );
  } catch {
    return null;
  }
}
