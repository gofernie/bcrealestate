import type { APIRoute } from "astro";
import { PRESS_COOKIE } from "../../../lib/press";
export const prerender = false;
export const POST: APIRoute = async ({ cookies, redirect }) => { cookies.delete(PRESS_COOKIE, { path: "/" }); return redirect("/press", 303); };
