-- ===================================================================
-- STAGING REPAIR SCRIPT: REPLACE INVALID pg_catalog.trim WITH pg_catalog.btrim
-- File: supabase/migrations/20261210130000_repair_invitation_btrim.sql
--
-- Target: STAGING Supabase ONLY (tgvtwwsoqinjtyldohvc)
-- Purpose: Safely repairs validate_room_invitation and accept_room_invitation
--          via CREATE OR REPLACE FUNCTION without rerunning full Migration 5.
-- ===================================================================

CREATE OR REPLACE FUNCTION public.validate_room_invitation(p_token_or_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_raw TEXT := pg_catalog.btrim(COALESCE(p_token_or_code, ''));
  v_norm_token TEXT;
  v_token_hash TEXT;
  v_alpha TEXT;
  v_code_hash TEXT;
  v_inv RECORD;
  v_already_member BOOLEAN := FALSE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to validate a private room invitation.';
  END IF;

  IF v_raw = '' THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'status', 'invalid',
      'message', 'Please enter an invitation link or code.'
    );
  END IF;

  v_norm_token := pg_catalog.lower(v_raw);
  v_token_hash := pg_catalog.encode(
    digest(pg_catalog.convert_to(v_norm_token, 'UTF8'), 'sha256'::text),
    'hex'
  );

  v_alpha := pg_catalog.regexp_replace(pg_catalog.upper(v_raw), '[^A-Z0-9]', '', 'g');
  IF pg_catalog.length(v_alpha) = 8 THEN
    v_alpha := 'VR' || v_alpha;
  END IF;
  v_code_hash := pg_catalog.encode(
    digest(pg_catalog.convert_to(v_alpha, 'UTF8'), 'sha256'::text),
    'hex'
  );

  SELECT
    inv.id,
    inv.room_id,
    inv.expires_at,
    inv.revoked_at,
    r.name AS room_name,
    r.mood,
    r.genre,
    r.is_private,
    p.display_name AS host_name
  INTO v_inv
  FROM public.room_invitations inv
  JOIN public.rooms r ON r.id = inv.room_id
  LEFT JOIN public.profiles p ON p.id = r.created_by
  WHERE inv.token_hash = v_token_hash
     OR (pg_catalog.length(v_alpha) = 10 AND inv.code_hash = v_code_hash)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'status', 'invalid',
      'message', 'This invitation link or code is invalid.'
    );
  END IF;

  IF v_inv.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'status', 'revoked',
      'message', 'This invitation has been revoked by the Room Host.'
    );
  END IF;

  IF v_inv.expires_at <= pg_catalog.now() THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'status', 'expired',
      'message', 'This invitation has expired. Ask the Room Host for a new invite.'
    );
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.room_members rm
    WHERE rm.room_id = v_inv.room_id
      AND rm.user_id = v_user_id
  ) INTO v_already_member;

  RETURN jsonb_build_object(
    'valid', TRUE,
    'status', 'valid',
    'message', 'Invitation verified.',
    'room_id', v_inv.room_id,
    'room_name', v_inv.room_name,
    'mood', v_inv.mood,
    'genre', v_inv.genre,
    'is_private', v_inv.is_private,
    'host_name', v_inv.host_name,
    'expires_at', v_inv.expires_at,
    'already_member', v_already_member
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_room_invitation(p_token_or_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_raw TEXT := pg_catalog.btrim(COALESCE(p_token_or_code, ''));
  v_norm_token TEXT;
  v_token_hash TEXT;
  v_alpha TEXT;
  v_code_hash TEXT;
  v_inv public.room_invitations%ROWTYPE;
  v_existing_role TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: You must sign in before joining a private room.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user_id) THEN
    RAISE EXCEPTION 'PROFILE_MISSING: User profile could not be found.';
  END IF;

  IF v_raw = '' THEN
    RAISE EXCEPTION 'INVITE_INVALID: Please provide an invitation link or code.';
  END IF;

  v_norm_token := pg_catalog.lower(v_raw);
  v_token_hash := pg_catalog.encode(
    digest(pg_catalog.convert_to(v_norm_token, 'UTF8'), 'sha256'::text),
    'hex'
  );

  v_alpha := pg_catalog.regexp_replace(pg_catalog.upper(v_raw), '[^A-Z0-9]', '', 'g');
  IF pg_catalog.length(v_alpha) = 8 THEN
    v_alpha := 'VR' || v_alpha;
  END IF;
  v_code_hash := pg_catalog.encode(
    digest(pg_catalog.convert_to(v_alpha, 'UTF8'), 'sha256'::text),
    'hex'
  );

  SELECT *
  INTO v_inv
  FROM public.room_invitations
  WHERE token_hash = v_token_hash
     OR (pg_catalog.length(v_alpha) = 10 AND code_hash = v_code_hash)
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITE_INVALID: This invitation link or code is invalid.';
  END IF;

  IF v_inv.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'INVITE_REVOKED: This invitation has been revoked by the Room Host.';
  END IF;

  IF v_inv.expires_at <= pg_catalog.now() THEN
    RAISE EXCEPTION 'INVITE_EXPIRED: This invitation has expired.';
  END IF;

  SELECT role
  INTO v_existing_role
  FROM public.room_members
  WHERE room_id = v_inv.room_id
    AND user_id = v_user_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'room_id', v_inv.room_id,
      'already_member', TRUE,
      'role', v_existing_role
    );
  END IF;

  INSERT INTO public.room_members (room_id, user_id, role, joined_at)
  VALUES (v_inv.room_id, v_user_id, 'listener', pg_catalog.now())
  ON CONFLICT (room_id, user_id) DO NOTHING;

  UPDATE public.room_invitations
  SET
    use_count = use_count + 1,
    last_used_at = pg_catalog.now()
  WHERE id = v_inv.id;

  RETURN jsonb_build_object(
    'room_id', v_inv.room_id,
    'already_member', FALSE,
    'role', 'listener'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_room_invitation(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_room_invitation(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.accept_room_invitation(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_room_invitation(TEXT) TO authenticated;
