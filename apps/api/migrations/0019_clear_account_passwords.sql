-- Take the constraint's lock before the update to avoid a lock upgrade.
lock table "account" in access exclusive mode;

update "account" set "password" = null where "password" is not null;

alter table "account"
  add constraint account_password_is_null check ("password" is null);
