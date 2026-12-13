import { cp, mkdir } from "node:fs/promises";
import { build } from "esbuild";

await mkdir("www/assets", { recursive: true });
await Promise.all([
  cp("index.html", "www/index.html"),
  cp("style.css", "www/style.css"),
  cp("assets/icon.png", "www/assets/icon.png")
]);
await build({
  entryPoints: ["app.js"],
  bundle: true,
  platform: "browser",
  target: ["es2020"],
  outfile: "www/app.bundle.js",
  minify: true,
  legalComments: "none"
});
