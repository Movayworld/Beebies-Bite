begin;

alter table public.delivery_assignments
  add column if not exists tracking_token uuid not null default gen_random_uuid(),
  add column if not exists live_latitude numeric(10,7),
  add column if not exists live_longitude numeric(10,7),
  add column if not exists location_updated_at timestamptz,
  add column if not exists location_sharing boolean not null default false;

create unique index if not exists delivery_assignments_tracking_token_uq
  on public.delivery_assignments(tracking_token);

alter table public.delivery_assignments
  drop constraint if exists delivery_assignments_live_location_valid;
alter table public.delivery_assignments
  add constraint delivery_assignments_live_location_valid check (
    (live_latitude is null and live_longitude is null)
    or (live_latitude between -90 and 90 and live_longitude between -180 and 180)
  );

update public.notification_templates
set body = case
  when template_key='order_ready' and channel='sms' then 'Your Beebies Bites meal #{{order_number}} is freshly prepared and ready for delivery. We will text you when the courier is on the way.'
  when channel='sms' then 'Your Beebies Bites order #{{order_number}} is on its way! We will share live tracking when the courier starts the delivery.'
  else body
end
where channel='sms' and template_key in ('order_dispatched','order_ready');

insert into public.notification_templates(channel,template_key,subject,body,is_enabled)
values ('sms','courier_live_tracking',null,'Your order #{{order_number}} has been handed to the courier and is on its way. Track the delivery live: {{tracking_url}}',true)
on conflict(channel,template_key) do update
set body=excluded.body,is_enabled=true,updated_at=now();

commit;
