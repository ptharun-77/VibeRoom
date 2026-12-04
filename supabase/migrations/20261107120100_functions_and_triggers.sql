-- ===================================================================
-- MIGRATION 2: HARDENED FUNCTIONS AND TRIGGERS
-- File: supabase/migrations/20261107120100_functions_and_triggers.sql
-- ===================================================================

-- 1. HELPER: Check room membership
CREATE OR REPLACE FUNCTION public.is_room_member(p_room_id TEXT, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = p_room_id
      AND user_id = p_user_id
      AND p_user_id IS NOT NULL
  );
$$;

-- 2. HELPER: Check room host or DJ role
CREATE OR REPLACE FUNCTION public.is_room_dj_or_host(p_room_id TEXT, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    LEFT JOIN public.room_members rm ON rm.room_id = r.id AND rm.user_id = p_user_id
    WHERE r.id = p_room_id
      AND p_user_id IS NOT NULL
      AND (r.created_by = p_user_id OR rm.role IN ('host', 'dj'))
  );
$$;

-- 3. TRIGGER FUNCTION: Enforce room_members immutability and owner protection
CREATE OR REPLACE FUNCTION public.protect_room_member_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id UUID;
BEGIN
  -- Prevent modifying member identity or room association
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.room_id IS DISTINCT FROM OLD.room_id THEN
    RAISE EXCEPTION 'Cannot transfer membership identity or room association.';
  END IF;

  -- Fetch room creator
  SELECT created_by INTO v_owner_id FROM public.rooms WHERE id = OLD.room_id;

  -- Prevent demoting or modifying role of the room owner
  IF OLD.user_id = v_owner_id THEN
    IF NEW.role IS DISTINCT FROM 'host' THEN
      RAISE EXCEPTION 'Room owner cannot be demoted or have their role altered.';
    END IF;
  ELSE
    -- Non-owners can only have role 'listener' or 'dj'
    IF NEW.role NOT IN ('listener', 'dj') THEN
      RAISE EXCEPTION 'Invalid role assignment: only listener and dj are permitted.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_room_member ON public.room_members;
CREATE TRIGGER trg_protect_room_member
  BEFORE UPDATE ON public.room_members
  FOR EACH ROW EXECUTE FUNCTION public.protect_room_member_fields();

-- 4. TRIGGER FUNCTION: Prevent deletion/removal of room owner
CREATE OR REPLACE FUNCTION public.protect_room_owner_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id UUID;
BEGIN
  SELECT created_by INTO v_owner_id FROM public.rooms WHERE id = OLD.room_id;
  IF OLD.user_id = v_owner_id THEN
    RAISE EXCEPTION 'Room owner cannot be removed from their own room.';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_room_owner_del ON public.room_members;
CREATE TRIGGER trg_protect_room_owner_del
  BEFORE DELETE ON public.room_members
  FOR EACH ROW EXECUTE FUNCTION public.protect_room_owner_removal();

-- 5. TRIGGER FUNCTION: Enforce safe initial state on queue item insertion
CREATE OR REPLACE FUNCTION public.protect_queue_item_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Force initial status to queued
  NEW.status := 'queued';
  -- Initialize vote score and count to 0.
  -- The subsequent auto_insert_submitter_vote trigger inserts the submitter's upvote into public.votes,
  -- which triggers update_queue_vote_count() and brings vote_score to 1 and vote_count to 1 atomically.
  NEW.vote_score := 0;
  NEW.vote_count := 0;
  -- Force added_by to authentic authenticated user
  NEW.added_by := auth.uid();
  NEW.created_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_queue_ins ON public.room_queue;
CREATE TRIGGER trg_protect_queue_ins
  BEFORE INSERT ON public.room_queue
  FOR EACH ROW EXECUTE FUNCTION public.protect_queue_item_insert();

-- 6. TRIGGER FUNCTION: Automatically insert submitter's initial vote into votes table
CREATE OR REPLACE FUNCTION public.auto_insert_submitter_vote()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.votes (queue_item_id, user_id, room_id, vote_value, created_at, updated_at)
  VALUES (NEW.id, NEW.added_by, NEW.room_id, 1, pg_catalog.now(), pg_catalog.now())
  ON CONFLICT (queue_item_id, user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_submitter_vote ON public.room_queue;
CREATE TRIGGER trg_auto_submitter_vote
  AFTER INSERT ON public.room_queue
  FOR EACH ROW EXECUTE FUNCTION public.auto_insert_submitter_vote();

-- 7. TRIGGER FUNCTION: Prevent direct client manipulation of queue score and ownership
CREATE OR REPLACE FUNCTION public.protect_queue_item_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- When updated directly by a client (depth <= 1), prevent tampering with vote_score and vote_count.
  -- Internal vote triggers execute at depth > 1 and are permitted to recalculate scores.
  IF pg_catalog.pg_trigger_depth() <= 1 THEN
    NEW.vote_score := OLD.vote_score;
    NEW.vote_count := OLD.vote_count;
  END IF;
  NEW.added_by := OLD.added_by;
  NEW.room_id := OLD.room_id;
  NEW.track_id := OLD.track_id;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_queue ON public.room_queue;
CREATE TRIGGER trg_protect_queue
  BEFORE UPDATE ON public.room_queue
  FOR EACH ROW EXECUTE FUNCTION public.protect_queue_item_fields();

-- 8. TRIGGER FUNCTION: Enforce genuine room_id and member validity on votes
CREATE OR REPLACE FUNCTION public.enforce_vote_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_queue_room_id TEXT;
  v_is_member BOOLEAN;
BEGIN
  -- 1. Ensure target queue item exists and fetch true room_id
  SELECT room_id INTO v_queue_room_id
  FROM public.room_queue
  WHERE id = NEW.queue_item_id;

  IF v_queue_room_id IS NULL THEN
    RAISE EXCEPTION 'Target queue item does not exist.';
  END IF;

  -- 2. Force room_id to match queue item's genuine room
  NEW.room_id := v_queue_room_id;

  -- 3. Verify voter is an active member of this room
  SELECT EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = v_queue_room_id AND user_id = NEW.user_id
  ) INTO v_is_member;

  IF NOT v_is_member THEN
    RAISE EXCEPTION 'User must be an active room member to vote.';
  END IF;

  -- 4. Update timestamp
  NEW.updated_at := pg_catalog.now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_vote ON public.votes;
CREATE TRIGGER trg_enforce_vote
  BEFORE INSERT OR UPDATE ON public.votes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_vote_integrity();

-- 9. TRIGGER FUNCTION: Atomic calculation of queue vote_score and vote_count
-- Separates net score from vote count; correctly handles upvotes, downvotes, switching, and retraction
CREATE OR REPLACE FUNCTION public.update_queue_vote_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE public.room_queue
    SET
      vote_score = vote_score + NEW.vote_value,
      vote_count = vote_count + 1
    WHERE id = NEW.queue_item_id;
    RETURN NEW;
  ELSIF (TG_OP = 'UPDATE') THEN
    -- If user switched vote (e.g. from -1 to +1: delta = +2; from +1 to -1: delta = -2)
    IF (NEW.vote_value IS DISTINCT FROM OLD.vote_value) THEN
      UPDATE public.room_queue
      SET vote_score = vote_score + (NEW.vote_value - OLD.vote_value)
      WHERE id = NEW.queue_item_id;
    END IF;
    RETURN NEW;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE public.room_queue
    SET
      vote_score = vote_score - OLD.vote_value,
      vote_count = GREATEST(0, vote_count - 1)
    WHERE id = OLD.queue_item_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_vote_change ON public.votes;
CREATE TRIGGER trg_vote_change
  AFTER INSERT OR UPDATE OR DELETE ON public.votes
  FOR EACH ROW EXECUTE FUNCTION public.update_queue_vote_count();

-- 10. TRIGGER FUNCTION: Resilient auto-create profile on auth.user signup
-- Safely handles absent metadata, invalid characters, invalid mood/URL, and duplicate username collisions
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_username TEXT;
  v_clean_username TEXT;
  v_candidate TEXT;
  v_display_name TEXT;
  v_avatar_url TEXT;
  v_favorite_mood TEXT;
  v_bio TEXT;
  v_suffix INTEGER := 1;
BEGIN
  -- Handle missing metadata and email safely
  v_raw_username := COALESCE(
    NEW.raw_user_meta_data->>'username',
    split_part(COALESCE(NEW.email, 'user'), '@', 1),
    'user'
  );

  -- Sanitize username: keep only alphanumeric and underscore
  v_clean_username := regexp_replace(v_raw_username, '[^a-zA-Z0-9_]', '_', 'g');

  IF length(v_clean_username) < 3 THEN
    v_clean_username := 'user_' || substr(NEW.id::text, 1, 6);
  END IF;
  v_clean_username := substr(v_clean_username, 1, 20);

  -- Collision avoidance loop: resolve duplicate usernames automatically
  v_candidate := v_clean_username;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = v_candidate AND id != NEW.id) LOOP
    v_candidate := substr(v_clean_username, 1, 18) || '_' || substr(md5(NEW.id::text || v_suffix::text), 1, 5);
    v_suffix := v_suffix + 1;
  END LOOP;

  -- Sanitize display_name, avatar_url, favorite_mood, and bio against table CHECK constraints
  v_display_name := substr(
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''), v_candidate),
    1,
    100
  );

  v_avatar_url := CASE
    WHEN NEW.raw_user_meta_data->>'avatar_url' ~ '^https?://[^\s]+'
      THEN NEW.raw_user_meta_data->>'avatar_url'
    ELSE 'https://api.dicebear.com/7.x/bottts/svg?seed=' || NEW.id::text
  END;

  v_favorite_mood := CASE
    WHEN NEW.raw_user_meta_data->>'favorite_mood' IN ('happy', 'chill', 'focus', 'energetic', 'relaxed')
      THEN NEW.raw_user_meta_data->>'favorite_mood'
    ELSE 'chill'
  END;

  v_bio := substr(
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'bio'), ''), 'Listening to synchronized frequencies.'),
    1,
    500
  );

  INSERT INTO public.profiles (id, username, display_name, avatar_url, bio, favorite_mood, created_at, updated_at)
  VALUES (
    NEW.id,
    v_candidate,
    v_display_name,
    v_avatar_url,
    v_bio,
    v_favorite_mood,
    pg_catalog.now(),
    pg_catalog.now()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Fallback to guarantee signup is never aborted due to non-critical profile error
    INSERT INTO public.profiles (id, username, display_name, created_at, updated_at)
    VALUES (
      NEW.id,
      'vibe_' || substr(NEW.id::text, 1, 12),
      'VibeRoom Listener',
      pg_catalog.now(),
      pg_catalog.now()
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 10b. TRIGGER FUNCTION: Protect immutable profile columns and enforce server updated_at
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.id := OLD.id;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_fields();

-- 11. TRIGGER FUNCTION: Initialize Host and Playback State on room creation
CREATE OR REPLACE FUNCTION public.handle_new_room()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Insert creator as Host
  INSERT INTO public.room_members (room_id, user_id, role, joined_at)
  VALUES (NEW.id, NEW.created_by, 'host', pg_catalog.now())
  ON CONFLICT (room_id, user_id) DO NOTHING;

  -- Initialize safe default playback state with version 1
  INSERT INTO public.playback_state (room_id, is_playing, position_seconds, version, updated_by, updated_at)
  VALUES (NEW.id, FALSE, 0.00, 1, NEW.created_by, pg_catalog.now())
  ON CONFLICT (room_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_room_created ON public.rooms;
CREATE TRIGGER on_room_created
  AFTER INSERT ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_room();

-- 12. TRIGGER FUNCTION: Server-controlled monotonic versioning on playback updates
CREATE OR REPLACE FUNCTION public.handle_playback_version()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Increment version monotonically exactly once
  NEW.version := OLD.version + 1;
  NEW.updated_at := pg_catalog.now();
  NEW.updated_by := COALESCE(auth.uid(), OLD.updated_by);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_playback_version ON public.playback_state;
CREATE TRIGGER trg_playback_version
  BEFORE UPDATE ON public.playback_state
  FOR EACH ROW EXECUTE FUNCTION public.handle_playback_version();

-- 13. RPC FUNCTION: Atomic optimistic concurrency update for playback state
CREATE OR REPLACE FUNCTION public.update_playback_state(
  p_room_id TEXT,
  p_track_id TEXT,
  p_is_playing BOOLEAN,
  p_position_seconds NUMERIC,
  p_expected_version BIGINT
)
RETURNS public.playback_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result public.playback_state;
BEGIN
  -- Verify caller is authorized Host or DJ
  IF NOT public.is_room_dj_or_host(p_room_id, auth.uid()) THEN
    RAISE EXCEPTION 'Permission denied: Only Room Host or designated DJs can control playback.';
  END IF;

  -- Atomic update with optimistic lock check against p_expected_version.
  -- Does NOT manually increment version (handle_playback_version trigger increments it automatically).
  UPDATE public.playback_state
  SET
    track_id = p_track_id,
    is_playing = p_is_playing,
    position_seconds = p_position_seconds
  WHERE room_id = p_room_id
    AND version = p_expected_version
  RETURNING * INTO v_result;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Playback conflict: Current playback version does not match expected version %.', p_expected_version;
  END IF;

  RETURN v_result;
END;
$$;

-- 14. EXPLICIT EXECUTION GRANTS
REVOKE ALL ON FUNCTION public.is_room_member(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_room_member(TEXT, UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_room_dj_or_host(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_room_dj_or_host(TEXT, UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.update_playback_state(TEXT, TEXT, BOOLEAN, NUMERIC, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_playback_state(TEXT, TEXT, BOOLEAN, NUMERIC, BIGINT) TO authenticated;
