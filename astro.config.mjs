import { defineConfig } from "astro/config";
import netlify from "@astrojs/netlify";

export default defineConfig({
  output: "server",
  adapter: netlify(),
  // speed-v1: the shared ~550 KB stylesheet is now one cached file instead of being pasted into every page's HTML
  build: { inlineStylesheets: "never" },
  // speed-v1: start loading a page when the visitor hovers or taps its link, so clicks feel instant
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
});
