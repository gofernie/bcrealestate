-- price-game-v1: daily "Price Check" game. One round (5 homes) per city per day; one guess per home per player.
create table if not exists public.price_game_rounds (
  day date not null,
  city text not null,
  homes jsonb not null,            -- [{price, beds, baths, sqft, type, area, year, lot, images[]}] ; price never sent to the browser before a guess
  created_at timestamptz not null default now(),
  primary key (day, city)
);

create table if not exists public.price_game_guesses (
  id bigserial primary key,
  day date not null,
  city text not null,
  home_index smallint not null,
  player text not null,
  guess numeric not null,
  actual numeric not null,
  pct_off numeric not null,         -- abs(guess - actual) / actual
  created_at timestamptz not null default now(),
  unique (day, city, home_index, player)
);
create index if not exists price_game_guesses_round_idx on public.price_game_guesses (day, city, home_index);

alter table public.price_game_rounds enable row level security;  -- service role only
alter table public.price_game_guesses enable row level security; -- service role only
