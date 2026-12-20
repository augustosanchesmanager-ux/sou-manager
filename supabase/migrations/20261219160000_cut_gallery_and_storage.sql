-- ============================================================================
-- Migration: 20261219160000_cut_gallery_and_storage.sql
-- Purpose:
--   1. Cria bucket público 'public-barber-media' no Supabase Storage com RLS
--      por tenant_id para fotos de serviços e portfólio de cortes.
--   2. Cria tabela public.cut_gallery_photos com isolamento multi-tenant (RLS)
--      e menor privilégio (ADR-003 / ADR-012).
--   3. Atualiza public.get_public_tenant_profile para incluir 'cut_gallery'
--      preservando integralmente o contrato existente.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Bucket Supabase Storage para mídia pública da vitrine
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'public-barber-media',
  'public-barber-media',
  true,
  5242880, -- 5 MB
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'public_barber_media_select'
  ) THEN
    CREATE POLICY "public_barber_media_select"
    ON storage.objects
    FOR SELECT
    TO anon, authenticated
    USING (bucket_id = 'public-barber-media');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'public_barber_media_tenant_insert'
  ) THEN
    CREATE POLICY "public_barber_media_tenant_insert"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
      bucket_id = 'public-barber-media'
      AND (
        (storage.foldername(name))[1] = public.current_tenant_id_from_auth_uid()::text
        OR public.current_is_super_admin_from_auth_uid()
      )
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'public_barber_media_tenant_update'
  ) THEN
    CREATE POLICY "public_barber_media_tenant_update"
    ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (
      bucket_id = 'public-barber-media'
      AND (
        (storage.foldername(name))[1] = public.current_tenant_id_from_auth_uid()::text
        OR public.current_is_super_admin_from_auth_uid()
      )
    )
    WITH CHECK (
      bucket_id = 'public-barber-media'
      AND (
        (storage.foldername(name))[1] = public.current_tenant_id_from_auth_uid()::text
        OR public.current_is_super_admin_from_auth_uid()
      )
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'public_barber_media_tenant_delete'
  ) THEN
    CREATE POLICY "public_barber_media_tenant_delete"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
      bucket_id = 'public-barber-media'
      AND (
        (storage.foldername(name))[1] = public.current_tenant_id_from_auth_uid()::text
        OR public.current_is_super_admin_from_auth_uid()
      )
    );
  END IF;
END $$;

-- ============================================================================
-- 2. Tabela public.cut_gallery_photos (Portfólio de Cortes)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cut_gallery_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  service_id UUID NULL REFERENCES public.services(id) ON DELETE SET NULL,
  staff_id UUID NULL REFERENCES public.staff(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  caption TEXT NULL,
  image_url TEXT NOT NULL,
  storage_path TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cut_gallery_photos_tenant_active_sort
  ON public.cut_gallery_photos(tenant_id, is_active, sort_order, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cut_gallery_photos_tenant_service
  ON public.cut_gallery_photos(tenant_id, service_id)
  WHERE service_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cut_gallery_photos_tenant_staff
  ON public.cut_gallery_photos(tenant_id, staff_id)
  WHERE staff_id IS NOT NULL;

ALTER TABLE public.cut_gallery_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cut_gallery_photos_tenant_isolation" ON public.cut_gallery_photos;
CREATE POLICY "cut_gallery_photos_tenant_isolation"
  ON public.cut_gallery_photos
  FOR ALL
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR tenant_id = public.current_tenant_id_from_auth_uid()
  )
  WITH CHECK (
    public.current_is_super_admin_from_auth_uid()
    OR tenant_id = public.current_tenant_id_from_auth_uid()
  );

REVOKE ALL ON TABLE public.cut_gallery_photos FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cut_gallery_photos TO authenticated;

CREATE OR REPLACE FUNCTION public.set_cut_gallery_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cut_gallery_photos_updated_at ON public.cut_gallery_photos;
CREATE TRIGGER trg_cut_gallery_photos_updated_at
  BEFORE UPDATE ON public.cut_gallery_photos
  FOR EACH ROW
  EXECUTE FUNCTION public.set_cut_gallery_updated_at();

-- ============================================================================
-- 3. Atualizar public.get_public_tenant_profile para incluir cut_gallery
-- ============================================================================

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
