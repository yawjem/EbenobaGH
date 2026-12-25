-- Android app download. The link is set by an admin (Admin → Settings → Android app download), no redeploy needed.
insert into public.platform_settings (key, value, description) values
  ('apk_url', '""', 'Direct link to the Android app (.apk) shown on the website download page'),
  ('apk_version', '""', 'Version label shown beside the download button, e.g. 1.0.0')
on conflict (key) do nothing;

-- Public storage folder where the .apk can be uploaded (Supabase → Storage → downloads).
insert into storage.buckets (id, name, public) values ('downloads', 'downloads', true) on conflict (id) do nothing;
