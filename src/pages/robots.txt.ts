import type { APIRoute } from "astro";
import { hostFrom } from "../lib/sitemap";

export const prerender = false;

/* robots-host-v1: each domain points to its own sitemap; *.netlify.app copies are kept out of search */
export const GET: APIRoute = async ({ url }) => {
  const host = hostFrom(url);
  const body = /\.netlify\.app$/.test(host)
    ? "User-agent: *\nDisallow: /\n"
    : `User-agent: GPTBot\nDisallow: /\n\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: Google-Extended\nDisallow: /\n\nUser-agent: anthropic-ai\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: Bytespider\nDisallow: /\n\nUser-agent: meta-externalagent\nDisallow: /\n\nUser-agent: Applebot-Extended\nDisallow: /\n\nUser-agent: Diffbot\nDisallow: /\n\nUser-agent: cohere-ai\nDisallow: /\n\nUser-agent: ImagesiftBot\nDisallow: /\n\nUser-agent: Omgilibot\nDisallow: /\n\nUser-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: https://${host}/sitemap.xml\n`;
  return new Response(body, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600" } });
};