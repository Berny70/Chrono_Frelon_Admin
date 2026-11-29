-- ════════════════════════════════════════════════════════════
--  Bilan d'efficacité — zones suivies (carrés nommés)
-- ════════════════════════════════════════════════════════════
--  À exécuter UNE FOIS dans l'éditeur SQL de Supabase (rôle postgres).
--  Le script peut être relancé sans danger.
--
--  Une zone suivie = un carré centré sur un point, avec un nom
--  (ex. « Les Jurins »), gardé d'une année à l'autre pour comparer
--  les notes. Utilise _vc_caller (créé par vigiechrono.sql et son
--  correctif) pour reconnaître le pilote connecté.
--
--  Droits (comme les nids de ChassNid) :
--   - lecture : tout pilote, admin départemental ou superadmin connecté ;
--   - création : tout pilote connecté ;
--   - renommage / suppression : son auteur, l'admin départemental de
--     celui-ci, ou un superadmin.
-- ════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.bilan_zones (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom          text NOT NULL,
  lat          double precision NOT NULL,
  lon          double precision NOT NULL,
  surface_km2  numeric NOT NULL DEFAULT 10,
  pilot_id     uuid NOT NULL REFERENCES public.admin_profiles(id),
  pilot_nom    text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bilan_zones ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public._bz_can_edit(p_caller public.admin_profiles, p_zone_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $function$
  SELECT p_caller.role = 'superadmin'
      OR EXISTS (
           SELECT 1 FROM public.bilan_zones z
           LEFT JOIN public.admin_profiles owner ON owner.id = z.pilot_id
           WHERE z.id = p_zone_id
             AND (z.pilot_id = p_caller.id
                  OR (p_caller.role = 'admin_dept' AND owner.parent_id = p_caller.id))
         );
$function$;

CREATE OR REPLACE FUNCTION public.chassnid_bz_list(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_caller public.admin_profiles%ROWTYPE;
BEGIN
  v_caller := public._vc_caller(p_token);
  IF v_caller.id IS NULL THEN RETURN jsonb_build_object('error', 'Session invalide ou expirée'); END IF;
  RETURN jsonb_build_object('zones', coalesce((
    SELECT jsonb_agg(row_to_json(t) ORDER BY t.nom)
    FROM (
      SELECT z.id, z.nom, z.lat, z.lon, z.surface_km2, z.pilot_id, z.pilot_nom, z.created_at,
             public._bz_can_edit(v_caller, z.id) AS editable
      FROM public.bilan_zones z
    ) t), '[]'::jsonb));
END;
$function$;

CREATE OR REPLACE FUNCTION public.chassnid_bz_create(
  p_token text, p_nom text, p_lat double precision, p_lon double precision, p_surface numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_caller public.admin_profiles%ROWTYPE;
  v_id uuid;
BEGIN
  v_caller := public._vc_caller(p_token);
  IF v_caller.id IS NULL THEN RETURN jsonb_build_object('error', 'Session invalide ou expirée'); END IF;
  IF coalesce(trim(p_nom), '') = '' THEN RETURN jsonb_build_object('error', 'Donnez un nom à la zone'); END IF;
  IF p_lat IS NULL OR p_lon IS NULL OR abs(p_lat) > 90 OR abs(p_lon) > 180 THEN
    RETURN jsonb_build_object('error', 'Position invalide');
  END IF;
  IF p_surface IS NULL OR p_surface <= 0 OR p_surface > 100 THEN
    RETURN jsonb_build_object('error', 'Taille de carré invalide');
  END IF;
  INSERT INTO public.bilan_zones (nom, lat, lon, surface_km2, pilot_id, pilot_nom)
  VALUES (left(trim(p_nom), 80), p_lat, p_lon, p_surface, v_caller.id, v_caller.prenom || ' ' || v_caller.nom)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.chassnid_bz_rename(p_token text, p_zone_id uuid, p_nom text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_caller public.admin_profiles%ROWTYPE;
BEGIN
  v_caller := public._vc_caller(p_token);
  IF v_caller.id IS NULL THEN RETURN jsonb_build_object('error', 'Session invalide ou expirée'); END IF;
  IF NOT public._bz_can_edit(v_caller, p_zone_id) THEN RETURN jsonb_build_object('error', 'Accès refusé'); END IF;
  IF coalesce(trim(p_nom), '') = '' THEN RETURN jsonb_build_object('error', 'Donnez un nom à la zone'); END IF;
  UPDATE public.bilan_zones SET nom = left(trim(p_nom), 80) WHERE id = p_zone_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.chassnid_bz_delete(p_token text, p_zone_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_caller public.admin_profiles%ROWTYPE;
BEGIN
  v_caller := public._vc_caller(p_token);
  IF v_caller.id IS NULL THEN RETURN jsonb_build_object('error', 'Session invalide ou expirée'); END IF;
  IF NOT public._bz_can_edit(v_caller, p_zone_id) THEN RETURN jsonb_build_object('error', 'Accès refusé'); END IF;
  DELETE FROM public.bilan_zones WHERE id = p_zone_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.chassnid_bz_list(text)                                                 TO anon;
GRANT EXECUTE ON FUNCTION public.chassnid_bz_create(text, text, double precision, double precision, numeric) TO anon;
GRANT EXECUTE ON FUNCTION public.chassnid_bz_rename(text, uuid, text)                                   TO anon;
GRANT EXECUTE ON FUNCTION public.chassnid_bz_delete(text, uuid)                                         TO anon;
REVOKE EXECUTE ON FUNCTION public._bz_can_edit(public.admin_profiles, uuid) FROM PUBLIC, anon, authenticated;
