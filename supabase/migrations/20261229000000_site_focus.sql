-- site-focus-v1: narrows a site to certain areas, home types or features (specialist sites), chosen at /admin/site-focus.
-- Shape: {"areas":["upper-lantzville"],"types":["condo"],"waterfront":true,"view":false,"minAcres":2,"place":"Lantzville"}
-- Null = a normal city site.
alter table public.sites add column if not exists focus jsonb;
