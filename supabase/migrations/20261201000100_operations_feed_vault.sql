-- Only the server can retrieve the verifier. The integration secret stays in Vault.
create or replace function public.operations_feed_vault_config()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', p.slug,
    'digest', encode(extensions.digest(conf.value->>'token', 'sha256'), 'hex'))
  from (select decrypted_secret::jsonb as value from vault.decrypted_secrets
        where name = 'operations_feed_config') conf
  join public.properties p on p.id::text = conf.value->>'property_id'
  where length(conf.value->>'token') >= 32
$$;
revoke all on function public.operations_feed_vault_config() from public, anon, authenticated;
grant execute on function public.operations_feed_vault_config() to service_role;
