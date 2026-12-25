create or replace function public.request_online_report_pdf_variant(
  p_report_id uuid,
  p_locale text,
  p_owner_id uuid default null,
  p_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number bigint;
  v_variant private.online_report_pdf_variants%rowtype;
begin
  if p_locale is null or p_locale not in ('ro', 'en') then
    return null;
  end if;

  if p_token is null then
    select r.number into v_number
    from public.online_reports r
    where r.id = p_report_id and r.status = 'ready' and r.owner_id = p_owner_id;
  else
    select r.number into v_number
    from public.resolve_report_share_link(p_report_id, p_token) r;
  end if;

  if v_number is null then
    return null;
  end if;

  select * into v_variant
  from private.online_report_pdf_variants
  where report_id = p_report_id and locale = p_locale;

  if not found then
    insert into private.online_report_pdf_variants (report_id, locale)
    values (p_report_id, p_locale)
    on conflict (report_id, locale) do nothing;
  elsif v_variant.failed_at <= now() - interval '5 minutes' then
    update private.online_report_pdf_variants
    set requested_at = now(), failed_at = null
    where report_id = p_report_id and locale = p_locale
      and failed_at <= now() - interval '5 minutes';
  elsif v_variant.storage_path is null and v_variant.failed_at is null then
    update private.online_report_pdf_variants
    set requested_at = now()
    where id = (
      select v.id
      from private.online_report_pdf_variants v
      join public.online_reports r on r.id = v.report_id
      where v.id = v_variant.id
        and v.storage_path is null
        and v.failed_at is null
        and v.requested_at <= r.generated_at
      for update of v skip locked
    );
  end if;

  select * into v_variant
  from private.online_report_pdf_variants
  where report_id = p_report_id and locale = p_locale;

  if v_variant.storage_path is not null then
    return jsonb_build_object('status', 'ready', 'path', v_variant.storage_path, 'number', v_number);
  elsif v_variant.failed_at is not null then
    return jsonb_build_object('status', 'unavailable');
  end if;
  return jsonb_build_object('status', 'pending');
end;
$$;

comment on function public.request_online_report_pdf_variant(uuid, text, uuid, text) is 'Returns the PDF of a report in one language, or queues it. The first request for a PDF the worker had queued by itself marks it as asked for, so it goes before the ones nobody waits for. A PDF being rendered at that moment is left alone and the caller does not wait for it.';
