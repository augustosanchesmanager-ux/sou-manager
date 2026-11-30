-- Add image_url column to services for public booking illustrative photos
-- Related: front-end ServicesGridSelector and StaffSelectionModal photo support

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS image_url TEXT NULL;

-- Include image_url in the public booking tenant profile RPC
-- (updated in migration 20261029083338_online_booking_settings_and_product_showcase.sql)

GRANT SELECT (image_url) ON public.services TO anon;

COMMENT ON COLUMN public.services.image_url IS 'URL da foto ilustrativa do serviço para agendamento público';
