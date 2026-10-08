-- Production hardening
-- 1. Proposal links: the database stores only a random nonce and the SHA-256 of the
--    link token. The token itself is HMAC(secret, id + nonce), derived on the server,
--    so a copy of the database cannot be turned into working customer links.
-- 2. Shared rate limiting (works across many server instances).

alter table public.proposals add column link_nonce text not null default encode(gen_random_bytes(16), 'hex');
alter table public.proposals add column public_token_hash text unique;
alter table public.proposals drop column public_token;

create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0
);
alter table public.rate_limits enable row level security;
-- No policies: only the server's service connection touches this table.
revoke all on public.rate_limits from authenticated, anon;
