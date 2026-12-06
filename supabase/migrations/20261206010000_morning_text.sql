-- morning-text v1: per-site opt-in. Set a phone (e.g. +12505551234) to get the 7am "Do today" text; null = off.
alter table sites add column if not exists morning_text_to text;
