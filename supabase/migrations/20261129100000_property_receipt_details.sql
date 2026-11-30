-- Seller details for guest receipts and the bookkeeping export.
-- Receipts are only issued once legal name, organisation number and VAT number
-- are filled in. Accommodation in Sweden is normally taxed at 12 %.
alter table public.properties
  add column if not exists legal_name text,
  add column if not exists org_number text,
  add column if not exists vat_number text,
  add column if not exists legal_address text,
  add column if not exists accommodation_vat_rate smallint not null default 12;

alter table public.properties
  drop constraint if exists properties_receipt_details_check;
alter table public.properties
  add constraint properties_receipt_details_check check (
    accommodation_vat_rate in (0, 12, 25)
    and (org_number is null or org_number ~ '^\d{6}-?\d{4}$')
    and (vat_number is null or vat_number ~ '^SE\d{12}$')
    and char_length(coalesce(legal_name, '')) <= 160
    and char_length(coalesce(legal_address, '')) <= 300
  );
