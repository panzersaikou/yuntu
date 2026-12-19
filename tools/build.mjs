import { build } from "esbuild";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, writeFile, readdir, rm } from "node:fs/promises";
import { basename } from "node:path";

// Only the generated web output goes into the public assets binding.
const forest = await build({
  entryPoints: ["src/decision/forecast.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { forecast } = await import(
  "data:text/javascript;base64," +
    Buffer.from(forest.outputFiles[0].contents).toString("base64")
);
const { outputFiles } = await build({
  entryPoints: { app: "web/app.js", share: "web/share.js" },
  define: { __YUNTU_BUSY_DELTA__: JSON.stringify(forecast("busy").delta_s) },
  bundle: true,
  format: "iife",
  entryNames: "[name]-[hash]",
  target: ["safari16", "chrome105"],
  minify: true,
  legalComments: "inline",
  outdir: "dist",
  write: false,
});
await mkdir("dist", { recursive: true });
for (const name of await readdir("dist"))
  if (/^(app|share)-[A-Z0-9]+\.(css|js)$/.test(name)) await rm("dist/" + name);
await cp("public", "dist", { recursive: true });
for (const file of outputFiles) await writeFile(file.path, file.contents);
const entry = (name, ext) =>
  basename(
    outputFiles.find(
      (f) =>
        basename(f.path).startsWith(name + "-") && f.path.endsWith("." + ext),
    ).path,
  );
const version = createHash("sha256");
for (const file of (await readdir("public")).sort())
  version.update(await readFile("public/" + file));
for (const [source, dest, name] of [
  ["shell.html", "index.html", "app"],
  ["share.html", "share.html", "share"],
  ["worker.js", "worker.js", "app"],
]) {
  const template = await readFile("web/" + source, "utf8");
  const page = template
    .replaceAll("{{script}}", entry(name, "js"))
    .replaceAll("{{style}}", entry(name, "css"));
  version.update(page);
  await writeFile(
    "dist/" + dest,
    dest === "worker.js"
      ? page.replace("{{version}}", version.digest("hex").slice(0, 16))
      : page,
  );
}
console.log("Yuntu · web and share page built");
