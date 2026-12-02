-- Lets the app show a themed message the moment a package changes state while the customer has the app open.
-- "full" makes the change feed carry the previous status too, so the app can tell a real status change
-- from an edit to something else on the same package (like a tracking number).
alter table public.packages replica identity full;
