import type { APIRoute } from "astro";
import { hostFrom, sitemapIndexXml, xmlResponse } from "../lib/sitemap";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => xmlResponse(sitemapIndexXml(hostFrom(url) === "bc.realestate" ? ["sitemap-pages.xml"] : ["sitemap-pages.xml", "sitemap-listings.xml"], `https://${hostFrom(url)}`)); // seo-no-listing-sitemap-v1: bc.realestate stops pushing ~5,000 duplicate MLS listing pages at Google; other domains keep theirs