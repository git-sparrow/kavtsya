create table sign_in_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  kind text not null check (kind in ('send', 'guess')),
  attempted_at timestamptz not null default clock_timestamp()
);

create index sign_in_attempts_email on sign_in_attempts (email);
create index sign_in_attempts_expiry on sign_in_attempts (kind, attempted_at);
