-- Indexes on columns that are looked up often, so lists stay fast as data grows.
create index if not exists addresses_user on public.addresses (user_id);
create index if not exists cart_items_variant on public.cart_items (variant_id);
create index if not exists complaint_messages_complaint on public.complaint_messages (complaint_id, created_at);
create index if not exists complaints_order on public.complaints (order_id);
create index if not exists complaints_package on public.complaints (package_id);
create index if not exists ledger_entries_package on public.ledger_entries (package_id);
create index if not exists ledger_entries_payout on public.ledger_entries (payout_id);
create index if not exists notification_outbox_user on public.notification_outbox (user_id);
create index if not exists order_items_variant on public.order_items (variant_id);
create index if not exists package_status_history_package on public.package_status_history (package_id, created_at);
create index if not exists payments_order on public.payments (order_id);
create index if not exists return_requests_buyer on public.return_requests (buyer_id);
create index if not exists return_requests_package on public.return_requests (package_id);
create index if not exists return_requests_item on public.return_requests (order_item_id);
create index if not exists shops_owner on public.shops (owner_id);
create index if not exists wishlist_items_product on public.wishlist_items (product_id);
create index if not exists user_product_interest_product on public.user_product_interest (product_id);
