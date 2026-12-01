-- Pantauan nilai wajar (fundamental). Jalankan setelah 001-003.
-- Lima level harga per saham, urut naik: sangat under < under < wajar < over < sangat over.

create table if not exists watchlist (
  ticker          text primary key,                 -- 'BBCA.JK' (tanpa FK: boleh ditambah sebelum datanya diunggah)
  name            text,
  v_very_under    numeric(18,4) not null check (v_very_under > 0),
  v_under         numeric(18,4) not null,
  v_fair          numeric(18,4) not null,
  v_over          numeric(18,4) not null,
  v_very_over     numeric(18,4) not null,
  method          text,                             -- PER, PBV, DCF, dst. (opsional)
  note            text,                             -- alasan / asumsi (opsional)
  valued_at       date not null default current_date, -- kapan nilai wajar ini dihitung
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint watchlist_levels_ascending
    check (v_very_under < v_under and v_under < v_fair and v_fair < v_over and v_over < v_very_over)
);

alter table watchlist enable row level security;
create policy "read watchlist" on watchlist for select using (true);
-- tulis hanya lewat service role (/api/watchlist, setelah cek admin)

grant select on public.watchlist to anon, authenticated;
grant all on public.watchlist to service_role;
