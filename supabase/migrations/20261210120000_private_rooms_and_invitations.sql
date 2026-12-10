-- ===================================================================
-- MIGRATION 5: PRIVATE ROOMS, HASHED INVITATIONS & MEMBERSHIP RLS
-- File: supabase/migrations/20261210120000_private_rooms_and_invitations.sql
-- ===================================================================

-- 1. ADD VISIBILITY COLUMN TO PUBLIC.ROOMS
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_rooms_visibility_created
  ON public.rooms(is_private, created_at DESC);

-- Prevent tampering with created_by, created_at, or flipping room visibility after creation
CREATE OR REPLACE FUNCTION public.protect_room_core_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.id := OLD.id;
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  NEW.is_private := OLD.is_private;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_room_core ON public.rooms;
CREATE TRIGGER trg_protect_room_core
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.protect_room_core_fields();

-- 2. SECURE HELPER: Check whether a room is public (bypasses RLS safely without recursion)
CREATE OR REPLACE FUNCTION public.is_public_room(p_room_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.rooms
    WHERE id = p_room_id
      AND is_private = FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_room(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_room(TEXT) TO anon, authenticated;

-- 3. HASHED INVITATIONS TABLE (Zero plaintext invitation tokens or codes stored)
CREATE TABLE IF NOT EXISTS public.room_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  code_hash TEXT UNIQUE NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  use_count INTEGER NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_invitation_expiry_after_create CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_room_invitations_room_active
  ON public.room_invitations(room_id, revoked_at, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_room_invitations_token_hash
  ON public.room_invitations(token_hash);
CREATE INDEX IF NOT EXISTS idx_room_invitations_code_hash
  ON public.room_invitations(code_hash);

-- Enable RLS and REVOKE all direct table privileges so token_hash/code_hash are never directly readable or writable
ALTER TABLE public.room_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.room_invitations FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Host only defense policy on room_invitations" ON public.room_invitations;
CREATE POLICY "Host only defense policy on room_invitations"
  ON public.room_invitations FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.rooms r
      WHERE r.id = room_invitations.room_id
        AND r.created_by = auth.uid()
    )
  );

-- 4. PRESERVE PUBLIC ROOMS & HARDEN PRIVATE ROOMS VISIBILITY RLS
GRANT SELECT ON TABLE public.rooms TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.rooms TO authenticated;

DROP POLICY IF EXISTS "Public rooms are discoverable by everyone" ON public.rooms;
DROP POLICY IF EXISTS "Public or member rooms are readable" ON public.rooms;
CREATE POLICY "Public or member rooms are readable"
  ON public.rooms FOR SELECT
  USING (
    is_private = FALSE
    OR (
      auth.uid() IS NOT NULL
      AND (
        created_by = auth.uid()
        OR public.is_room_member(id, auth.uid())
      )
    )
  );

-- 5. HARDEN ROOM_MEMBERS RLS:
--    - Public room members remain viewable for public discovery counts
--    - Private room members are visible ONLY to members of that private room
--    - Direct INSERT into room_members is permitted ONLY for public rooms;
--      private rooms MUST be joined via accept_room_invitation() RPC
GRANT SELECT ON TABLE public.room_members TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.room_members TO authenticated;

DROP POLICY IF EXISTS "Room members are viewable by everyone" ON public.room_members;
DROP POLICY IF EXISTS "Room members are viewable by public or room members" ON public.room_members;
CREATE POLICY "Room members are viewable by public or room members"
  ON public.room_members FOR SELECT
  USING (
    public.is_public_room(room_id)
    OR (
      auth.uid() IS NOT NULL
      AND public.is_room_member(room_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can join rooms as listeners only" ON public.room_members;
DROP POLICY IF EXISTS "Users can join public rooms as listeners only" ON public.room_members;
CREATE POLICY "Users can join public rooms as listeners only"
  ON public.room_members FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND role = 'listener'
    AND public.is_public_room(room_id)
  );

-- 6. SERVER-SIDE INVITATION CREATION / REGENERATION (Host-only, hashes secrets before storing)
CREATE OR REPLACE FUNCTION public.create_room_invitation(
  p_room_id TEXT,
  p_expires_in_hours INTEGER DEFAULT 168
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_room RECORD;
  v_hours INTEGER;
  v_expires_at TIMESTAMPTZ;
  v_now TIMESTAMPTZ := pg_catalog.now();
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_alphabet CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_rand_bytes BYTEA;
  v_code_chars TEXT := '';
  v_raw_code TEXT;
  v_norm_code TEXT;
  v_code_hash TEXT;
  v_invitation_id UUID;
  v_i INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a room invitation.';
  END IF;

  SELECT id, created_by, is_private
  INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.';
  END IF;

  IF v_room.created_by != v_user_id THEN
    RAISE EXCEPTION 'Permission denied: only the Room Host can generate invitations.';
  END IF;

  IF v_room.is_private IS NOT TRUE THEN
    RAISE EXCEPTION 'Invitations can only be generated for private rooms.';
  END IF;

  v_hours := GREATEST(1, LEAST(COALESCE(p_expires_in_hours, 168), 720));
  v_expires_at := v_now + pg_catalog.make_interval(hours => v_hours);

  -- Revoke any currently unrevoked invitations for this room (clean rotation)
  UPDATE public.room_invitations
  SET revoked_at = v_now
  WHERE room_id = p_room_id
    AND revoked_at IS NULL;

  -- Generate 192-bit cryptographic URL token (48 hex chars)
  v_raw_token := pg_catalog.encode(gen_random_bytes(24), 'hex');
  v_token_hash := pg_catalog.encode(
    digest(pg_catalog.convert_to(v_raw_token, 'UTF8'), 'sha256'::text),
    'hex'
  );

  -- Generate unbiased 8-char human-readable invitation code (VR-XXXX-XXXX)
  v_rand_bytes := gen_random_bytes(8);
  FOR v_i IN 0..7 LOOP
    v_code_chars := v_code_chars || pg_catalog.substr(
      v_alphabet,
      (pg_catalog.get_byte(v_rand_bytes, v_i) % 32) + 1,
      1
    );
  END LOOP;

  v_raw_code := 'VR-' || pg_catalog.substr(v_code_chars, 1, 4) || '-' || pg_catalog.substr(v_code_chars, 5, 4);
  v_norm_code := 'VR' || v_code_chars;
  v_code_hash := pg_catalog.encode(
    digest(pg_catalog.convert_to(v_norm_code, 'UTF8'), 'sha256'::text),
    'hex'
  );

  INSERT INTO public.room_invitations (
    room_id,
    token_hash,
    code_hash,
    created_by,
    expires_at,
    created_at
  )
  VALUES (
    p_room_id,
    v_token_hash,
    v_code_hash,
    v_user_id,
    v_expires_at,
    v_now
  )
  RETURNING id INTO v_invitation_id;

  RETURN jsonb_build_object(
    'invitation_id', v_invitation_id,
    'room_id', p_room_id,
    'invite_token', v_raw_token,
    'invite_code', v_raw_code,
    'expires_at', v_expires_at,
    'created_at', v_now
  );
END;
$$;

-- 7. SERVER-SIDE INVITATION REVOCATION (Host-only)
CREATE OR REPLACE FUNCTION public.revoke_room_invitations(p_room_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_owner_id UUID;
  v_revoked_count INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to revoke invitations.';
  END IF;

  SELECT created_by INTO v_owner_id
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.';
  END IF;

  IF v_owner_id != v_user_id THEN
    RAISE EXCEPTION 'Permission denied: only the Room Host can revoke invitations.';
  END IF;

  UPDATE public.room_invitations
  SET revoked_at = pg_catalog.now()
  WHERE room_id = p_room_id
    AND revoked_at IS NULL;

  GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'room_id', p_room_id,
    'revoked_count', v_revoked_count
  );
END;
$$;

-- 8. SERVER-SIDE INVITATION METADATA LOOKUP (Host-only, zero hashes or secrets returned)
CREATE OR REPLACE FUNCTION public.get_room_invitation_status(p_room_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_room RECORD;
  v_inv RECORD;
  v_status TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT id, created_by, is_private
  INTO v_room
  FROM public.rooms
  WHERE id = p_room_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.';
  END IF;

  IF v_room.created_by != v_user_id THEN
    RAISE EXCEPTION 'Permission denied: only the Room Host can view invitation status.';
  END IF;

  SELECT id, expires_at, revoked_at, use_count, last_used_at, created_at
  INTO v_inv
  FROM public.room_invitations
  WHERE room_id = p_room_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'has_invitation', FALSE,
      'status', 'none'
    );
  END IF;

  IF v_inv.revoked_at IS NOT NULL THEN
    v_status := 'revoked';
  ELSIF v_inv.expires_at <= pg_catalog.now() THEN
    v_status := 'expired';
  ELSE
    v_status := 'active';
  END IF;

  RETURN jsonb_build_object(
    'has_invitation', TRUE,
    'invitation_id', v_inv.id,
    'status', v_status,
    'expires_at', v_inv.expires_at,
    'revoked_at', v_inv.revoked_at,
    'use_count', v_inv.use_count,
    'last_used_at', v_inv.last_used_at,
    'created_at', v_inv.created_at
  );
END;
$$;

-- 9. SERVER-SIDE INVITATION VALIDATION (Authenticated callers only; does not mutate membership)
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

-- 10. SERVER-SIDE AUTHENTICATED INVITATION ACCEPTANCE (Atomic listener join + duplicate prevention)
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

-- 11. STRICT EXECUTE GRANTS FOR INVITATION FUNCTIONS (No anonymous access)
REVOKE ALL ON FUNCTION public.create_room_invitation(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_room_invitation(TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.revoke_room_invitations(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_room_invitations(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_room_invitation_status(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_room_invitation_status(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.validate_room_invitation(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_room_invitation(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.accept_room_invitation(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_room_invitation(TEXT) TO authenticated;
