-- Run after subscription_rewards_migration.sql.
-- Allow custom chat backgrounds to use JPEG files in addition to PNG and GIF.
begin;

alter table public.shop_custom_backgrounds
  drop constraint if exists shop_custom_backgrounds_mime_type_check;
alter table public.shop_custom_backgrounds
  drop constraint if exists shop_custom_backgrounds_check;
alter table public.shop_custom_backgrounds
  drop constraint if exists shop_custom_backgrounds_value_check;

alter table public.shop_custom_backgrounds
  add constraint shop_custom_backgrounds_mime_type_check
  check (mime_type is null or mime_type in ('image/png', 'image/jpeg', 'image/gif'));
alter table public.shop_custom_backgrounds
  add constraint shop_custom_backgrounds_value_check
  check ((kind = 'color' and value ~ '^#[0-9A-Fa-f]{6}$' and mime_type is null)
    or (kind = 'image' and value ~ '^data:image/(png|jpeg|gif);base64,' and mime_type is not null and octet_length(value) <= 2800000));

commit;
notify pgrst, 'reload schema';
