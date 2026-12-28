-- area-lines-v1: the agent's one-line take on each area, shown on the "Explore by area" cards on the home page.
-- Shape: { "fernie": { "riverside": { "who": "...", "catch": "...", "line": "..." } } }. Null or blank = the card shows no line.
alter table public.sites add column if not exists area_lines jsonb;
