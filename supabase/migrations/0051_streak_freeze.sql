-- 0051 · «Захист серії» (власник 2026-11-29): один короткий (< 5 хв) чи пропущений день на 7 днів не рве серію
-- й зараховується, якщо день перед ним повноцінний; два слабкі дні поспіль — серія рветься. Те саме — streak() у js/stats.js.
create or replace function private.streak_days(p_user uuid, p_today date)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start date := p_today;
  v_secs int[];
  v_n int := 0; v_i int := 1; v_free int := -99;
begin
  if coalesce((select sum(seconds) from public.sessions where user_id = p_user and day = p_today and not deleted), 0) < 300 then
    v_start := p_today - 1;
  end if;
  -- секунди по днях від v_start назад (731 день), індекс 1 = v_start
  select array_agg(coalesce(x.sec, 0) order by g.d desc) into v_secs
    from generate_series((v_start - 730)::timestamp, v_start::timestamp, interval '1 day') g(d)
    left join (select day, sum(seconds)::int sec from public.sessions
                where user_id = p_user and not deleted and day between v_start - 730 and v_start group by day) x on x.day = g.d::date;
  while v_i <= coalesce(array_length(v_secs, 1), 0) loop
    if v_secs[v_i] >= 300 then
      v_n := v_n + 1;
    elsif v_i - v_free >= 7 and v_i + 1 <= array_length(v_secs, 1) and v_secs[v_i + 1] >= 300 then
      v_n := v_n + 1; v_free := v_i;
    else
      exit;
    end if;
    v_i := v_i + 1;
  end loop;
  return v_n;
end $$;
