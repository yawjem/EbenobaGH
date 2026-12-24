-- Maintenance switch. When on, new checkouts are refused (browsing, search and the Ebo assistant keep working).
-- Payments already in progress are still confirmed by the webhook. Admins can still place test orders.
insert into public.platform_settings (key, value, description) values
  ('maintenance_mode', 'false', 'Maintenance switch: on = checkouts are paused for everyone except admins'),
  ('maintenance_message', '"Checkout is paused for a short while because maintenance is underway. You can keep browsing and chatting with Ebo. Please check back soon."', 'Message shown to shoppers while maintenance is on')
on conflict (key) do nothing;
