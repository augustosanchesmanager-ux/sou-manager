-- ============================================================================
-- Migration: 20261220061000_public_tenant_rating_summary.sql
-- Purpose:
--   Atualiza public.get_public_tenant_profile(TEXT) para expor:
--     1. rating_summary: { avg_rating, reviews_count } reais a partir de
--        public.tenant_reviews e public.tenant_reviews_cache (visíveis),
--        sem expor PII ou comentários individuais de tenant_reviews.
--     2. public_reschedule_window_minutes em booking_rules (alinhado à Fase 1).
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_tenant_profile(
  p_tenant_identifier TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_tenant_id UUID;
  v_tenant RECORD;
  v_tenant_json JSONB;
  v_settings RECORD;
  v_obs RECORD;
  v_is_active BOOLEAN;
  v_services JSONB;
  v_staff JSONB;
  v_showcase_products JSONB := '[]'::jsonb;
  v_cut_gallery JSONB := '[]'::jsonb;
  v_reviews_count INTEGER := 0;
  v_reviews_avg NUMERIC(3,1) := NULL;
  v_display_name TEXT;
  v_effective_slug TEXT;
  v_address TEXT;
  v_logo_url TEXT;
  v_cover_url TEXT;
  v_primary_color TEXT;
  v_theme_mode TEXT;
  v_slogan TEXT;
  v_about_text TEXT;
  v_instagram TEXT;
  v_whatsapp TEXT;
  v_maps TEXT;
  v_website TEXT;
BEGIN
  v_tenant_id := public.resolve_public_booking_tenant_id(p_tenant_identifier);

  IF v_tenant_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_tenant FROM public.tenants WHERE id = v_tenant_id;
  v_tenant_json := to_jsonb(v_tenant);

  SELECT * INTO v_settings FROM public.tenant_settings WHERE tenant_id = v_tenant_id;
  SELECT * INTO v_obs FROM public.online_booking_settings WHERE tenant_id = v_tenant_id;

  v_is_active := COALESCE(v_obs.is_active, v_settings.booking_enabled, false);
  IF NOT v_is_active THEN
    RETURN NULL;
  END IF;

  v_display_name := COALESCE(NULLIF(btrim(COALESCE(v_obs.display_name, '')), ''), v_tenant.name);
  v_effective_slug := COALESCE(NULLIF(btrim(COALESCE(v_obs.slug, '')), ''), v_tenant.slug);

  v_logo_url := COALESCE(
    NULLIF(btrim(COALESCE(v_obs.logo_url, '')), ''),
    NULLIF(btrim(COALESCE(v_settings.business_hours #>> '{_branding,logo_url}', '')), ''),
    NULLIF(btrim(COALESCE(v_tenant_json ->> 'logo_url', '')), '')
  );

  v_cover_url := COALESCE(
    NULLIF(btrim(COALESCE(v_obs.cover_banner_url, '')), ''),
    NULLIF(btrim(COALESCE(v_settings.business_hours #>> '{_branding,cover_url}', '')), '')
  );

  v_primary_color := COALESCE(NULLIF(btrim(COALESCE(v_obs.primary_color, '')), ''), '#B88A44');
  v_theme_mode := CASE
    WHEN v_obs.theme_mode IN ('dark', 'light') THEN v_obs.theme_mode
    ELSE 'dark'
  END;

  v_slogan := COALESCE(
    NULLIF(btrim(COALESCE(v_obs.slogan, '')), ''),
    NULLIF(btrim(COALESCE(v_settings.business_hours #>> '{_branding,slogan}', '')), '')
  );

  v_about_text := COALESCE(
    NULLIF(btrim(COALESCE(v_obs.about_text, '')), ''),
    NULLIF(btrim(COALESCE(v_settings.business_hours #>> '{_branding,about_text}', '')), '')
  );

  v_instagram := NULLIF(btrim(COALESCE(
    v_obs.instagram_url,
    v_settings.instagram_url,
    v_tenant_json #>> '{social_links,instagram}',
    ''
  )), '');

  v_whatsapp := NULLIF(btrim(COALESCE(
    v_obs.phone_whatsapp,
    v_settings.whatsapp_number,
    v_tenant_json #>> '{social_links,whatsapp}',
    ''
  )), '');

  v_maps := NULLIF(btrim(COALESCE(
    v_obs.google_maps_url,
    v_settings.maps_url,
    ''
  )), '');

  v_website := NULLIF(btrim(COALESCE(v_tenant_json #>> '{social_links,website}', '')), '');

  v_address := COALESCE(
    NULLIF(btrim(COALESCE(v_obs.display_address, '')), ''),
    NULLIF(btrim(COALESCE(v_tenant_json ->> 'address', '')), ''),
    NULLIF(btrim(concat_ws(', ',
      NULLIF(btrim(COALESCE(v_settings.address_street, '')), ''),
      NULLIF(btrim(COALESCE(v_settings.address_number, '')), ''),
      NULLIF(btrim(COALESCE(v_settings.address_city, '')), ''),
      NULLIF(btrim(COALESCE(v_settings.address_state, '')), '')
    )), '')
  );

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'name', s.name,
      'price', s.price,
      'duration', s.duration,
      'active', s.active,
      'category', s.category,
      'description', s.description,
      'image_url', s.image_url
    ) ORDER BY s.name ASC
  ), '[]'::jsonb) INTO v_services
    FROM public.services s
   WHERE s.tenant_id = v_tenant_id
     AND s.active = true
     AND COALESCE(s.show_in_booking, true) = true;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', st.id,
      'name', st.name,
      'status', st.status,
      'role', st.role,
      'avatar_url', st.avatar
    )
    ORDER BY st.name
  ), '[]'::jsonb) INTO v_staff
    FROM public.staff st
   WHERE st.tenant_id = v_tenant_id
     AND st.status = 'active'
     AND lower(st.role) IN ('barber', 'manager');

  IF COALESCE(v_obs.show_products, false) THEN
    v_showcase_products := public.get_public_showcase_products(v_effective_slug);
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', cg.id,
      'title', cg.title,
      'caption', cg.caption,
      'image_url', cg.image_url,
      'service_id', cg.service_id,
      'service_name', s.name,
      'staff_id', cg.staff_id,
      'staff_name', st.name
    ) ORDER BY cg.sort_order ASC, cg.created_at DESC
  ), '[]'::jsonb) INTO v_cut_gallery
    FROM public.cut_gallery_photos cg
    LEFT JOIN public.services s
      ON s.id = cg.service_id
     AND s.tenant_id = v_tenant_id
    LEFT JOIN public.staff st
      ON st.id = cg.staff_id
     AND st.tenant_id = v_tenant_id
   WHERE cg.tenant_id = v_tenant_id
     AND cg.is_active = true;

  SELECT
    COUNT(*)::INTEGER,
    ROUND(AVG(combined.rating)::numeric, 1)
    INTO v_reviews_count, v_reviews_avg
    FROM (
      SELECT r.rating
        FROM public.tenant_reviews r
       WHERE r.tenant_id = v_tenant_id
         AND r.rating BETWEEN 1 AND 5
      UNION ALL
      SELECT rc.rating
        FROM public.tenant_reviews_cache rc
       WHERE rc.tenant_id = v_tenant_id
         AND rc.is_visible = true
         AND rc.rating BETWEEN 1 AND 5
    ) combined;

  RETURN jsonb_build_object(
    'tenant_id', v_tenant.id,
    'name', v_display_name,
    'display_name', v_display_name,
    'slug', v_effective_slug,
    'logo_url', v_logo_url,
    'cover_url', v_cover_url,
    'cover_banner_url', v_cover_url,
    'primary_color', v_primary_color,
    'theme_mode', v_theme_mode,
    'slogan', v_slogan,
    'about_text', v_about_text,
    'address', v_address,
    'display_address', v_address,
    'phone', COALESCE(v_whatsapp, NULLIF(btrim(COALESCE(v_settings.phone, '')), ''), v_tenant_json ->> 'phone'),
    'instagram_url', v_instagram,
    'whatsapp_number', v_whatsapp,
    'maps_url', v_maps,
    'show_products', COALESCE(v_obs.show_products, false),
    'featured_product_ids', COALESCE(to_jsonb(v_obs.featured_product_ids), '[]'::jsonb),
    'featured_service_ids', COALESCE(to_jsonb(v_obs.featured_service_ids), '[]'::jsonb),
    'showcase_products', v_showcase_products,
    'cut_gallery', v_cut_gallery,
    'rating_summary', jsonb_build_object(
      'avg_rating', v_reviews_avg,
      'reviews_count', COALESCE(v_reviews_count, 0)
    ),
    'weekly_schedule', COALESCE(v_obs.weekly_schedule, v_settings.business_hours),
    'social_links', jsonb_build_object(
      'instagram', COALESCE(v_instagram, ''),
      'whatsapp', COALESCE(v_whatsapp, ''),
      'website', COALESCE(v_website, ''),
      'maps_url', COALESCE(v_maps, '')
    ),
    'booking_enabled', v_is_active,
    'booking_rules', jsonb_build_object(
      'horizon_days', COALESCE(v_settings.booking_horizon_days, 30),
      'min_booking_notice_minutes', COALESCE(v_settings.min_booking_notice_minutes, 30),
      'auto_confirm_online_bookings', COALESCE(v_settings.auto_confirm_online_bookings, true),
      'public_cancel_window_minutes', COALESCE(v_settings.public_cancel_window_minutes, 120),
      'public_reschedule_window_minutes', COALESCE(v_settings.public_reschedule_window_minutes, 120),
      'appointment_interval_minutes', COALESCE(v_settings.appointment_interval_minutes, 30),
      'default_appointment_duration_minutes', COALESCE(v_settings.default_appointment_duration_minutes, 60),
      'timezone', COALESCE(v_settings.timezone, 'America/Sao_Paulo')
    ),
    'services', v_services,
    'staff', v_staff
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_tenant_profile(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tenant_profile(TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
