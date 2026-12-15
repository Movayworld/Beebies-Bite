begin;

-- Newsletter consent, unsubscribe links, and administrator email alerts.
alter table public.newsletter_subscribers
  add column if not exists unsubscribe_token uuid not null default gen_random_uuid();
create unique index if not exists newsletter_subscribers_unsubscribe_token_uq
  on public.newsletter_subscribers(unsubscribe_token);
alter table public.admin_notification_recipients
  add column if not exists email text;
alter table public.admin_notification_recipients
  alter column phone drop not null;
alter table public.admin_notification_recipients
  drop constraint if exists admin_notification_recipients_contact_check;
alter table public.admin_notification_recipients
  add constraint admin_notification_recipients_contact_check check (phone is not null or email is not null);

insert into public.notification_templates(channel,template_key,subject,body,is_enabled) values
 ('email','newsletter_welcome','Welcome to Beebies Bites','<p>Hello {{customer_name}},</p><p>You are subscribed to Beebies Bites news and offers. We will share occasional food updates and special deals.</p><p><a href="{{unsubscribe_url}}">Unsubscribe from these emails</a></p>',true),
 ('email','order_received_admin','New Beebies Bites order','<p>New order <strong>#{{order_number}}</strong> for {{order_total}} from {{customer_name}}.</p><p>Open the admin workspace to review it.</p>',true),
 ('email','payment_received_admin','Payment received','<p>Payment received for order <strong>#{{order_number}}</strong> ({{order_total}}).</p>',true),
 ('email','order_cancelled_admin','Order cancelled','<p>Order <strong>#{{order_number}}</strong> for {{customer_name}} was cancelled.</p>',true),
 ('email','courier_assignment_admin','Courier assigned','<p>A courier was assigned to order <strong>#{{order_number}}</strong>.</p>',true),
 ('email','delivery_completed_admin','Order delivered','<p>Order <strong>#{{order_number}}</strong> has been delivered.</p>',true),
 ('email','reservation_received_admin','New reservation request','<p>New reservation request from {{customer_name}} for {{reservation_date}} at {{reservation_time}}, {{guest_count}} guests.</p>',true)
on conflict(channel,template_key) do nothing;

commit;
