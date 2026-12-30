-- Optional WhatsApp Business contact for click-to-chat.
alter table public.shops add column if not exists whatsapp_number text;
