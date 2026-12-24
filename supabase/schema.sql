-- Supabase > SQL Editor에 전체를 붙여 넣고 한 번 실행합니다.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  callsign text not null check (char_length(trim(callsign)) between 1 and 20),
  region text not null check (region in ('서울','부산','대구','인천','광주','대전','울산','세종','경기','강원','충북','충남','전북','전남','경북','경남','제주')),
  has_radio boolean not null default false,
  created_at timestamptz not null default now()
);

-- 본인 정보만 읽고 고칠 수 있습니다.
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
create policy "read own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "insert own" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "update own" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- 누구나 보는 집계: 5명 미만 지역은 빼고, 무전기 보유 또는 미보유가 5명 미만이면 보유 인원을 가립니다.
create function public.region_counts()
returns table (region text, citizens bigint, radios bigint)
language sql stable security definer set search_path = '' as $$
  select p.region, count(*),
    case when count(*) filter (where p.has_radio) >= 5 and count(*) filter (where not p.has_radio) >= 5
      then count(*) filter (where p.has_radio) end
  from public.profiles p group by p.region having count(*) >= 5 order by count(*) desc, p.region;
$$;
revoke all on function public.region_counts() from public;
grant execute on function public.region_counts() to anon, authenticated;

-- 탈퇴: 본인 계정만 삭제하며 profiles도 함께 지워집니다.
create function public.delete_my_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
