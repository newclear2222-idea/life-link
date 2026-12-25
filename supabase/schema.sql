-- LIFE LINK 저장소. Supabase의 SQL Editor에 전부 붙여 넣고 Run을 누르세요. 두 번 실행해도 괜찮습니다.
begin;
create extension if not exists pgcrypto with schema extensions;

-- 함께하는 사람. 비밀번호는 원래 글자를 알 수 없게 바꿔서 저장합니다. 연락처 칸은 없습니다.
create table if not exists public.members (
  id bigint generated always as identity primary key,
  nick text not null,
  pw text not null,
  area text not null, dong text not null default '', age text not null, help text not null default '',
  maker boolean not null default false,
  fails int not null default 0, locked_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists members_nick on public.members (lower(replace(nick, ' ', '')));
create index if not exists members_created on public.members (created_at);
create table if not exists public.sessions (
  token bytea primary key,
  member_id bigint not null references public.members(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '90 days'
);
create index if not exists sessions_member on public.sessions (member_id);
create table if not exists public.posts (
  id bigint generated always as identity primary key,
  member_id bigint references public.members(id) on delete cascade,
  parent bigint references public.posts(id) on delete cascade,
  kind text not null,                                   -- idea: 아이디어, talk: 소통게시판, notice: 공지
  nick text not null, body text not null,
  likes int not null default 0,
  maker boolean not null default false,
  hidden boolean not null default false,                 -- 글을 숨기려면 true로 바꾸세요.
  created_at timestamptz not null default now()
);
create index if not exists posts_list on public.posts (kind, parent, id desc);
create index if not exists posts_parent on public.posts (parent);
create index if not exists posts_member on public.posts (member_id, created_at);
create table if not exists public.likes (
  post_id bigint not null references public.posts(id) on delete cascade,
  member_id bigint not null references public.members(id) on delete cascade,
  primary key (post_id, member_id)
);
create index if not exists likes_member on public.likes (member_id);

alter table public.members add column if not exists seen bigint not null default 0;   -- 여기까지 댓글 알림을 봤음
alter table public.members add column if not exists banned boolean not null default false;
alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('idea', 'talk', 'notice'));

-- 폰 알림: 누가 켰는지, 어떤 알림을 보냈는지
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.members(id) on delete cascade,
  endpoint text not null unique, created_at timestamptz not null default now()
);
create index if not exists push_subs_member on public.push_subs (member_id);
create table if not exists public.push_keys (one boolean primary key default true check (one), public text not null, private jsonb not null);
create table if not exists public.alerts (
  id bigint generated always as identity primary key,
  danger boolean not null default false, body text not null, created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
alter table public.push_keys enable row level security;
alter table public.alerts enable row level security;
revoke all on public.push_subs, public.push_keys, public.alerts from anon, authenticated;

-- 밖에서는 숨기지 않은 글만 읽을 수 있습니다. 나머지는 아래 함수로만 다룹니다.
alter table public.members enable row level security;
alter table public.sessions enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
revoke all on public.members, public.sessions, public.posts, public.likes from anon, authenticated;
grant select (id, parent, kind, nick, body, likes, maker, hidden, created_at) on public.posts to anon;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'posts') then
    create policy "숨기지 않은 글 읽기" on public.posts for select to anon using (not hidden);
  end if;
end $$;

create or replace function public.ll_check(t text) returns void language plpgsql immutable set search_path = '' as $$
begin
  if t ~ '01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}' or t ~ '[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}' then
    raise exception '전화번호와 이메일은 적을 수 없습니다. 지우고 다시 해 주세요.';
  end if;
end $$;
create or replace function public.ll_member(p_token text) returns public.members language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  select x.* into m from public.sessions s join public.members x on x.id = s.member_id
    where s.token = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and s.expires_at > now() and not x.banned;
  if not found then raise exception '다시 로그인해 주세요.'; end if;
  return m;
end $$;
create or replace function public.ll_session(p_member bigint) returns text language plpgsql security definer set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from public.sessions where member_id = p_member and expires_at < now();
  insert into public.sessions (token, member_id) values (sha256(convert_to(t, 'UTF8')), p_member);
  return t;
end $$;

create or replace function public.join_count() returns bigint language sql stable security definer set search_path = '' as $$ select count(*) from public.members where not banned $$;

create or replace function public.join_us(p_nick text, p_pw text, p_area text, p_dong text, p_age text, p_help text)
returns json language plpgsql security definer set search_path = '' as $$
declare n text := regexp_replace(btrim(coalesce(p_nick, '')), '\s+', ' ', 'g'); h text := btrim(coalesce(p_help, '')); d text := btrim(coalesce(p_dong, '')); i bigint;
begin
  if n = '' or char_length(n) > 12 then raise exception '별명은 12자까지 쓸 수 있습니다.'; end if;
  if replace(n, ' ', '') ~ '(만든사람|운영자|관리자|라이프링크|도우미|시민)' or n ~* 'life\s*link|admin' then raise exception '다른 별명을 써 주세요.'; end if;
  if char_length(coalesce(p_pw, '')) < 8 or octet_length(p_pw) > 72 then raise exception '비밀번호는 8자 이상으로 해 주세요.'; end if;
  if coalesce(p_area, '') !~ '^[가-힣]{2,5}$' or d !~ '^[가-힣0-9·.,]{0,20}$' or (p_area ~ '구$' and d = '') then raise exception '사는 곳을 골라 주세요.'; end if;
  if coalesce(p_age, '') not in ('14~19세', '20대', '30대', '40대', '50대', '60대', '70대 이상') then raise exception '나이대를 골라 주세요.'; end if;
  if char_length(h) > 100 then raise exception '도울 수 있는 일은 100자까지 쓸 수 있습니다.'; end if;
  perform public.ll_check(n || ' / ' || h);
  if (select count(*) from public.members where created_at > now() - interval '1 minute') >= 200 then raise exception '지금 많은 분이 함께하고 있습니다. 1분 뒤에 다시 눌러 주세요.'; end if;
  begin
    insert into public.members (nick, pw, area, dong, age, help) values (n, extensions.crypt(p_pw, extensions.gen_salt('bf', 10)), p_area, d, p_age, h) returning id into i;
  exception when unique_violation then raise exception '이미 있는 별명입니다. 다른 별명을 써 주세요.'; end;
  return json_build_object('token', public.ll_session(i), 'nick', n);
end $$;

create or replace function public.log_in(p_nick text, p_pw text) returns json language plpgsql security definer set search_path = '' as $$
declare m public.members; bad json := json_build_object('error', '별명이나 비밀번호가 맞지 않습니다.');
begin
  select * into m from public.members where lower(replace(nick, ' ', '')) = lower(replace(btrim(coalesce(p_nick, '')), ' ', '')) for update;
  if not found or octet_length(coalesce(p_pw, '')) > 72 then return bad; end if;
  if m.locked_until > now() then return json_build_object('error', '여러 번 틀려서 잠시 막아 두었습니다. 10분 뒤에 다시 해 주세요.'); end if;
  if extensions.crypt(coalesce(p_pw, ''), m.pw) <> m.pw then
    update public.members set fails = case when m.fails >= 9 then 0 else m.fails + 1 end, locked_until = case when m.fails >= 9 then now() + interval '10 minutes' end where id = m.id;
    return bad;
  end if;
  if m.banned then return json_build_object('error', '이용이 제한된 별명입니다.'); end if;
  update public.members set fails = 0, locked_until = null where id = m.id;
  return json_build_object('token', public.ll_session(m.id), 'nick', m.nick);
end $$;

create or replace function public.log_out(p_token text) returns void language sql security definer set search_path = '' as $$
  delete from public.sessions where token = sha256(convert_to(coalesce(p_token, ''), 'UTF8'));
$$;

-- 내 별명, 내가 쓴 글, 내가 공감한 글, 내 글에 달린 새 댓글
create or replace function public.my_state(p_token text) returns json language plpgsql stable security definer set search_path = '' as $$
declare m public.members := public.ll_member(p_token);
begin
  return json_build_object('nick', m.nick, 'maker', m.maker,
    'news', (select coalesce(json_agg(c), '[]') from (select r.id, r.parent, r.nick, r.body from public.posts p join public.posts r on r.parent = p.id
      where p.member_id = m.id and r.member_id <> m.id and r.id > m.seen and not r.hidden order by r.id desc limit 20) c),
    'mine', (select coalesce(json_agg(id), '[]') from (select id from public.posts where member_id = m.id and not hidden order by id desc limit 1000) a),
    'liked', (select coalesce(json_agg(post_id), '[]') from (select post_id from public.likes where member_id = m.id order by post_id desc limit 2000) b));
end $$;

create or replace function public.mark_seen(p_token text) returns void language plpgsql security definer set search_path = '' as $$
declare m public.members := public.ll_member(p_token);
begin update public.members set seen = (select coalesce(max(id), 0) from public.posts) where id = m.id; end $$;

create or replace function public.write_post(p_token text, p_kind text, p_body text, p_parent bigint default null)
returns json language plpgsql security definer set search_path = '' as $$
declare m public.members := public.ll_member(p_token); b text := btrim(coalesce(p_body, '')); k text := p_kind; r public.posts;
begin
  if b = '' then raise exception '내용을 적어 주세요.'; end if;
  if p_parent is null and k = 'notice' and not m.maker then raise exception '공지는 만든 사람만 올릴 수 있습니다.'; end if;
  if char_length(b) > (case when p_parent is not null then 200 when k = 'notice' then 1000 else 500 end) then raise exception '글이 너무 깁니다. 조금 줄여 주세요.'; end if;
  if not m.maker then perform public.ll_check(b); end if;
  if p_parent is not null then
    select kind into k from public.posts where id = p_parent and parent is null and not hidden;
    if not found then raise exception '댓글을 달 글이 없습니다.'; end if;
  end if;
  if (select count(*) from public.posts where member_id = m.id and created_at > now() - interval '1 minute') >= 5 then raise exception '조금 천천히 올려 주세요. 1분 뒤에 다시 됩니다.'; end if;
  insert into public.posts (member_id, parent, kind, nick, body, maker) values (m.id, p_parent, k, case when m.maker then '만든 사람' else m.nick end, b, m.maker) returning * into r;
  return json_build_object('id', r.id, 'parent', r.parent, 'nick', r.nick, 'body', r.body, 'likes', 0, 'maker', r.maker);
end $$;

create or replace function public.delete_post(p_token text, p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare m public.members := public.ll_member(p_token);
begin delete from public.posts where id = p_id and member_id = m.id; end $$;

create or replace function public.like_post(p_token text, p_id bigint, p_on boolean) returns int language plpgsql security definer set search_path = '' as $$
declare m public.members := public.ll_member(p_token); c int; n int;
begin
  if not exists (select 1 from public.posts where id = p_id and not hidden) then raise exception '지워진 글입니다.'; end if;
  if p_on then insert into public.likes values (p_id, m.id) on conflict do nothing; else delete from public.likes where post_id = p_id and member_id = m.id; end if;
  get diagnostics c = row_count;
  update public.posts set likes = likes + case when p_on then c else -c end where id = p_id returning likes into n;
  return n;
end $$;

-- 탈퇴: 적은 정보와 쓴 글을 모두 지웁니다.
create or replace function public.leave_us(p_token text) returns void language plpgsql security definer set search_path = '' as $$
declare m public.members := public.ll_member(p_token);
begin
  update public.posts p set likes = greatest(0, p.likes - 1) from public.likes l where l.member_id = m.id and l.post_id = p.id;
  delete from public.members where id = m.id;
end $$;

-- 관리자(만든 사람)만 쓰는 기능
create or replace function public.ll_maker(p_token text) returns public.members language plpgsql stable security definer set search_path = '' as $$
declare m public.members := public.ll_member(p_token);
begin if not m.maker then raise exception '만든 사람만 할 수 있습니다.'; end if; return m; end $$;
create or replace function public.hide_post(p_token text, p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.ll_maker(p_token); update public.posts set hidden = true where id = p_id; end $$;
create or replace function public.ban_writer(p_token text, p_post bigint) returns void language plpgsql security definer set search_path = '' as $$
declare i bigint;
begin
  perform public.ll_maker(p_token);
  update public.members set banned = true where id = (select member_id from public.posts where id = p_post) and not maker returning id into i;
  if i is null then raise exception '강퇴할 수 없는 글입니다.'; end if;
  update public.posts set hidden = true where member_id = i;
  delete from public.sessions where member_id = i;
end $$;
create or replace function public.unban(p_token text, p_member bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.ll_maker(p_token);
  update public.members set banned = false where id = p_member;
  update public.posts set hidden = false where member_id = p_member;
end $$;
-- 폰 알림
create or replace function public.push_public() returns text language sql stable security definer set search_path = '' as $$ select public from public.push_keys $$;
create or replace function public.last_alert() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', id, 'danger', danger, 'body', body) from public.alerts where created_at > now() - interval '2 days' order by id desc limit 1 $$;
create or replace function public.push_on(p_token text, p_endpoint text) returns void language plpgsql security definer set search_path = '' as $$
declare m public.members := public.ll_member(p_token);
begin
  if char_length(coalesce(p_endpoint, '')) > 1000 or coalesce(p_endpoint, '') !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/' then raise exception '이 기기에서는 알림을 받을 수 없습니다.'; end if;
  delete from public.push_subs where id in (select id from public.push_subs where member_id = m.id and endpoint <> p_endpoint order by id desc offset 9);
  insert into public.push_subs (member_id, endpoint) values (m.id, p_endpoint) on conflict (endpoint) do update set member_id = m.id;
end $$;
create or replace function public.push_off(p_endpoint text) returns void language sql security definer set search_path = '' as $$ delete from public.push_subs where endpoint = p_endpoint $$;
create or replace function public.push_keys_get(p_token text) returns json language plpgsql stable security definer set search_path = '' as $$
begin perform public.ll_maker(p_token); return (select json_build_object('public', k.public, 'private', k.private) from public.push_keys k); end $$;
create or replace function public.push_keys_set(p_token text, p_public text, p_private jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.ll_maker(p_token); insert into public.push_keys (public, private) values (p_public, p_private) on conflict do nothing; end $$;
create or replace function public.push_new(p_token text, p_body text, p_danger boolean) returns bigint language plpgsql security definer set search_path = '' as $$
declare i bigint;
begin
  perform public.ll_maker(p_token);
  if btrim(coalesce(p_body, '')) = '' then raise exception '내용을 적어 주세요.'; end if;
  insert into public.alerts (danger, body) values (coalesce(p_danger, false), left(btrim(p_body), 1000)) returning id into i;
  return i;
end $$;
create or replace function public.push_batch(p_token text, p_alert bigint, p_after bigint, p_limit int) returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.ll_maker(p_token);
  if not exists (select 1 from public.alerts where id = p_alert) then raise exception '보낼 알림이 없습니다.'; end if;
  return json_build_object('danger', (select danger from public.alerts where id = p_alert),
    'subs', (select coalesce(json_agg(a), '[]') from (select s.id, s.endpoint from public.push_subs s join public.members m on m.id = s.member_id
      where s.id > p_after and not m.banned order by s.id limit least(greatest(p_limit, 1), 500)) a));
end $$;
create or replace function public.push_gone(p_token text, p_ids bigint[]) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.ll_maker(p_token); delete from public.push_subs where id = any (p_ids); end $$;

create or replace function public.admin_state(p_token text) returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.ll_maker(p_token);
  return json_build_object(
    'phones', (select count(*) from public.push_subs),
    'today', (select count(*) from public.members where created_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'),
    'areas', (select coalesce(json_agg(a), '[]') from (select btrim(area || ' ' || dong) as place, count(*) as n from public.members where not banned group by 1 order by 2 desc, 1 limit 50) a),
    'members', (select coalesce(json_agg(b), '[]') from (select nick, btrim(area || ' ' || dong) as place, age, help from public.members where not banned order by id desc limit 100) b),
    'banned', (select coalesce(json_agg(c), '[]') from (select id, nick from public.members where banned order by id desc limit 200) c));
end $$;

revoke execute on function public.ll_check, public.ll_member, public.ll_session, public.join_count, public.join_us, public.log_in, public.log_out,
  public.my_state, public.mark_seen, public.write_post, public.delete_post, public.like_post, public.leave_us,
  public.ll_maker, public.hide_post, public.ban_writer, public.unban, public.admin_state,
  public.push_public, public.last_alert, public.push_on, public.push_off, public.push_keys_get, public.push_keys_set, public.push_new, public.push_batch, public.push_gone from public, anon, authenticated;
grant execute on function public.join_count, public.join_us, public.log_in, public.log_out, public.my_state,
  public.mark_seen, public.write_post, public.delete_post, public.like_post, public.leave_us,
  public.hide_post, public.ban_writer, public.unban, public.admin_state,
  public.push_public, public.last_alert, public.push_on, public.push_off, public.push_keys_get, public.push_keys_set, public.push_new, public.push_batch, public.push_gone to anon;

insert into public.posts (kind, nick, body, maker)
  select 'talk', '만든 사람', 'AI 공격도 무섭지만, 말 나온 김에 일자리와 경제 이야기도 해 볼까요? 여러분은 뭐가 제일 걱정되세요?', true
  where not exists (select 1 from public.posts);

-- 공개하기 전, 회원이 한 명뿐이면 그 사람을 만든 사람(관리자)으로 정합니다.
update public.members set maker = true where (select count(*) from public.members) = 1;
commit;
notify pgrst, 'reload schema';
select nick as "별명", maker as "관리자" from public.members where maker;
