-- ===================================================================
-- PROJECT VIBEROOM — CONSOLIDATED PRODUCTION DATABASE SCHEMA & RLS
-- Target Supabase Project: nepkjbljrhvnawfuyklv
-- Migration Files:
--   1. supabase/migrations/20261107120000_core_schema.sql
--   2. supabase/migrations/20261107120100_functions_and_triggers.sql
--   3. supabase/migrations/20261107120200_row_level_security.sql
--   4. supabase/migrations/20261107120300_realtime_and_seed.sql
-- ===================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ===================================================================
-- 2. TABLES & CONSTRAINTS
-- ===================================================================

-- 2.1 PROFILES (1:1 with auth.users; zero email exposure)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL CHECK (username ~ '^[a-zA-Z0-9_]{3,30}$'),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) >= 1 AND length(display_name) <= 100),
  avatar_url TEXT CHECK (avatar_url IS NULL OR avatar_url ~ '^https?://[^\s]+'),
  bio TEXT DEFAULT 'Listening to synchronized frequencies.' CHECK (length(bio) <= 500),
  favorite_mood TEXT DEFAULT 'chill' CHECK (favorite_mood IN ('happy', 'chill', 'focus', 'energetic', 'relaxed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- 2.2 TRACKS (Multi-Provider Catalog without Extracted YouTube Audio)
CREATE TABLE IF NOT EXISTS public.tracks (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('youtube', 'jamendo', 'local')),
  provider_item_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) >= 1 AND length(title) <= 250),
  artist TEXT NOT NULL CHECK (length(trim(artist)) >= 1 AND length(artist) <= 150),
  album TEXT CHECK (album IS NULL OR length(album) <= 200),
  language TEXT DEFAULT 'Tamil' CHECK (length(language) <= 50),
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds BETWEEN 5 AND 86400),
  artwork_url TEXT NOT NULL CHECK (artwork_url ~ '^https?://[^\s]+'),
  audio_url TEXT CHECK (audio_url IS NULL OR audio_url ~ '^https?://[^\s]+'),
  genre TEXT NOT NULL DEFAULT 'Tamil Melody' CHECK (length(genre) <= 100),
  mood TEXT NOT NULL CHECK (mood IN ('happy', 'chill', 'focus', 'energetic', 'relaxed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE(provider, provider_item_id),
  CONSTRAINT chk_youtube_no_audio_url CHECK (provider != 'youtube' OR audio_url IS NULL),
  CONSTRAINT chk_non_youtube_audio_url CHECK (provider = 'youtube' OR audio_url IS NOT NULL),
  CONSTRAINT chk_youtube_id_format CHECK (provider != 'youtube' OR provider_item_id ~ '^[a-zA-Z0-9_-]{11}$')
);

-- 2.3 ROOMS (Public Listening Lounges)
CREATE TABLE IF NOT EXISTS public.rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) >= 3 AND length(name) <= 100),
  description TEXT CHECK (description IS NULL OR length(description) <= 500),
  mood TEXT NOT NULL DEFAULT 'chill' CHECK (mood IN ('happy', 'chill', 'focus', 'energetic', 'relaxed')),
  genre TEXT NOT NULL DEFAULT 'Tamil Melody' CHECK (length(genre) <= 100),
  community_tag TEXT CHECK (community_tag IS NULL OR length(community_tag) <= 50),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_track_id TEXT REFERENCES public.tracks(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- 2.4 ROOM MEMBERS (Presence and Role Permissions)
CREATE TABLE IF NOT EXISTS public.room_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'listener' CHECK (role IN ('host', 'dj', 'listener')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE(room_id, user_id)
);

-- 2.5 DEMOCRATIC QUEUE (Separated Vote Score and Count)
CREATE TABLE IF NOT EXISTS public.room_queue (
  id TEXT PRIMARY KEY DEFAULT ('q-' || substr(md5(random()::text), 1, 8)),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  added_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'playing', 'played')),
  vote_score INTEGER NOT NULL DEFAULT 0, -- Initialized to 0; submitter upvote trigger sets to 1
  vote_count INTEGER NOT NULL DEFAULT 0 CHECK (vote_count >= 0), -- Initialized to 0; submitter upvote trigger sets to 1
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- 2.6 VOTES (Upvoting, Downvoting, Changing, and Retraction)
CREATE TABLE IF NOT EXISTS public.votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_item_id TEXT NOT NULL REFERENCES public.room_queue(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  vote_value SMALLINT NOT NULL DEFAULT 1 CHECK (vote_value IN (-1, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE(queue_item_id, user_id)
);

-- 2.7 MESSAGES (Live In-Room Chat)
CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY DEFAULT ('msg-' || substr(md5(random()::text), 1, 8)),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (length(trim(content)) > 0 AND length(content) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- 2.8 FAVORITES (User Personal Music Collection)
CREATE TABLE IF NOT EXISTS public.favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE(user_id, track_id)
);

-- 2.9 PLAYBACK STATE (Versioned with Optimistic Concurrency Protection)
CREATE TABLE IF NOT EXISTS public.playback_state (
  room_id TEXT PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  track_id TEXT REFERENCES public.tracks(id) ON DELETE SET NULL,
  is_playing BOOLEAN NOT NULL DEFAULT FALSE,
  position_seconds NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (position_seconds >= 0),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- 2.10 INDEXES
CREATE INDEX IF NOT EXISTS idx_tracks_provider ON public.tracks(provider, provider_item_id);
CREATE INDEX IF NOT EXISTS idx_rooms_mood_genre ON public.rooms(mood, genre);
CREATE INDEX IF NOT EXISTS idx_rooms_created_by ON public.rooms(created_by);
CREATE INDEX IF NOT EXISTS idx_room_members_room ON public.room_members(room_id);
CREATE INDEX IF NOT EXISTS idx_room_members_user ON public.room_members(user_id);
CREATE INDEX IF NOT EXISTS idx_room_queue_room_score ON public.room_queue(room_id, status, vote_score DESC);
CREATE INDEX IF NOT EXISTS idx_votes_queue_item ON public.votes(queue_item_id);
CREATE INDEX IF NOT EXISTS idx_votes_user ON public.votes(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_room_created ON public.messages(room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_favorites_user ON public.favorites(user_id);

-- ===================================================================
-- 3. FUNCTIONS & TRIGGERS (SECURITY DEFINER with SET search_path = '')
-- ===================================================================

CREATE OR REPLACE FUNCTION public.is_room_member(p_room_id TEXT, p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = p_room_id
      AND user_id = p_user_id
      AND p_user_id IS NOT NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_room_dj_or_host(p_room_id TEXT, p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    LEFT JOIN public.room_members rm ON rm.room_id = r.id AND rm.user_id = p_user_id
    WHERE r.id = p_room_id
      AND p_user_id IS NOT NULL
      AND (r.created_by = p_user_id OR rm.role IN ('host', 'dj'))
  );
$$;

CREATE OR REPLACE FUNCTION public.protect_room_member_fields()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_owner_id UUID;
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.room_id IS DISTINCT FROM OLD.room_id THEN
    RAISE EXCEPTION 'Cannot transfer membership identity or room association.';
  END IF;

  SELECT created_by INTO v_owner_id FROM public.rooms WHERE id = OLD.room_id;

  IF OLD.user_id = v_owner_id THEN
    IF NEW.role IS DISTINCT FROM 'host' THEN
      RAISE EXCEPTION 'Room owner cannot be demoted or have their role altered.';
    END IF;
  ELSE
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

CREATE OR REPLACE FUNCTION public.protect_room_owner_removal()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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

CREATE OR REPLACE FUNCTION public.protect_queue_item_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.status := 'queued';
  NEW.vote_score := 0;
  NEW.vote_count := 0;
  NEW.added_by := auth.uid();
  NEW.created_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_queue_ins ON public.room_queue;
CREATE TRIGGER trg_protect_queue_ins
  BEFORE INSERT ON public.room_queue
  FOR EACH ROW EXECUTE FUNCTION public.protect_queue_item_insert();

CREATE OR REPLACE FUNCTION public.auto_insert_submitter_vote()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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

CREATE OR REPLACE FUNCTION public.protect_queue_item_fields()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Direct client updates (depth <= 1) cannot tamper with vote_score or vote_count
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

CREATE OR REPLACE FUNCTION public.enforce_vote_integrity()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_queue_room_id TEXT;
  v_is_member BOOLEAN;
BEGIN
  SELECT room_id INTO v_queue_room_id FROM public.room_queue WHERE id = NEW.queue_item_id;
  IF v_queue_room_id IS NULL THEN
    RAISE EXCEPTION 'Target queue item does not exist.';
  END IF;

  NEW.room_id := v_queue_room_id;

  SELECT EXISTS (
    SELECT 1 FROM public.room_members
    WHERE room_id = v_queue_room_id AND user_id = NEW.user_id
  ) INTO v_is_member;

  IF NOT v_is_member THEN
    RAISE EXCEPTION 'User must be an active room member to vote.';
  END IF;

  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_vote ON public.votes;
CREATE TRIGGER trg_enforce_vote
  BEFORE INSERT OR UPDATE ON public.votes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_vote_integrity();

CREATE OR REPLACE FUNCTION public.update_queue_vote_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE public.room_queue
    SET
      vote_score = vote_score + NEW.vote_value,
      vote_count = vote_count + 1
    WHERE id = NEW.queue_item_id;
    RETURN NEW;
  ELSIF (TG_OP = 'UPDATE') THEN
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

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  v_raw_username := COALESCE(
    NEW.raw_user_meta_data->>'username',
    split_part(COALESCE(NEW.email, 'user'), '@', 1),
    'user'
  );

  v_clean_username := regexp_replace(v_raw_username, '[^a-zA-Z0-9_]', '_', 'g');
  IF length(v_clean_username) < 3 THEN
    v_clean_username := 'user_' || substr(NEW.id::text, 1, 6);
  END IF;
  v_clean_username := substr(v_clean_username, 1, 20);

  v_candidate := v_clean_username;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = v_candidate AND id != NEW.id) LOOP
    v_candidate := substr(v_clean_username, 1, 18) || '_' || substr(md5(NEW.id::text || v_suffix::text), 1, 5);
    v_suffix := v_suffix + 1;
  END LOOP;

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
    INSERT INTO public.profiles (id, username, display_name, created_at, updated_at)
    VALUES (NEW.id, 'vibe_' || substr(NEW.id::text, 1, 12), 'VibeRoom Listener', pg_catalog.now(), pg_catalog.now())
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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

CREATE OR REPLACE FUNCTION public.handle_new_room()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.room_members (room_id, user_id, role, joined_at)
  VALUES (NEW.id, NEW.created_by, 'host', pg_catalog.now())
  ON CONFLICT (room_id, user_id) DO NOTHING;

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

CREATE OR REPLACE FUNCTION public.handle_playback_version()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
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
  IF NOT public.is_room_dj_or_host(p_room_id, auth.uid()) THEN
    RAISE EXCEPTION 'Permission denied: Only Room Host or designated DJs can control playback.';
  END IF;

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

REVOKE ALL ON FUNCTION public.is_room_member(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_room_member(TEXT, UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_room_dj_or_host(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_room_dj_or_host(TEXT, UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.update_playback_state(TEXT, TEXT, BOOLEAN, NUMERIC, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_playback_state(TEXT, TEXT, BOOLEAN, NUMERIC, BIGINT) TO authenticated;

-- ===================================================================
-- 4. ROW LEVEL SECURITY (RLS) POLICIES
-- ===================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playback_state ENABLE ROW LEVEL SECURITY;

-- 4.1 PROFILES (Hardened table grants + RLS self-update)
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE ON TABLE public.profiles TO authenticated;

DROP POLICY IF EXISTS "Public profiles are readable by everyone" ON public.profiles;
CREATE POLICY "Public profiles are readable by everyone" ON public.profiles FOR SELECT USING (true);

DROP POLICY IF EXISTS "Users can update their own profile only" ON public.profiles;
CREATE POLICY "Users can update their own profile only" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- 4.2 TRACKS
DROP POLICY IF EXISTS "Tracks are readable by everyone" ON public.tracks;
CREATE POLICY "Tracks are readable by everyone" ON public.tracks FOR SELECT USING (true);

DROP POLICY IF EXISTS "Authenticated users can add validated tracks" ON public.tracks;
CREATE POLICY "Authenticated users can add validated tracks" ON public.tracks FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (provider != 'youtube' OR audio_url IS NULL)
    AND (provider = 'youtube' OR audio_url IS NOT NULL)
    AND (provider != 'youtube' OR provider_item_id ~ '^[a-zA-Z0-9_-]{11}$')
    AND duration_seconds BETWEEN 5 AND 86400
    AND artwork_url ~ '^https?://[^\s]+'
  );

-- 4.3 ROOMS
DROP POLICY IF EXISTS "Public rooms are discoverable by everyone" ON public.rooms;
CREATE POLICY "Public rooms are discoverable by everyone" ON public.rooms FOR SELECT USING (true);

DROP POLICY IF EXISTS "Authenticated users can create rooms" ON public.rooms;
CREATE POLICY "Authenticated users can create rooms" ON public.rooms FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);

DROP POLICY IF EXISTS "Only Room Host can update room metadata" ON public.rooms;
CREATE POLICY "Only Room Host can update room metadata" ON public.rooms FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Only Room Host can delete their room" ON public.rooms;
CREATE POLICY "Only Room Host can delete their room" ON public.rooms FOR DELETE TO authenticated USING (created_by = auth.uid());

-- 4.4 ROOM MEMBERS
DROP POLICY IF EXISTS "Room members are viewable by everyone" ON public.room_members;
CREATE POLICY "Room members are viewable by everyone" ON public.room_members FOR SELECT USING (true);

DROP POLICY IF EXISTS "Users can join rooms as listeners only" ON public.room_members;
CREATE POLICY "Users can join rooms as listeners only" ON public.room_members FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND role = 'listener');

DROP POLICY IF EXISTS "Only Room Owner can change member roles" ON public.room_members;
CREATE POLICY "Only Room Owner can change member roles" ON public.room_members FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_members.room_id AND r.created_by = auth.uid()) AND user_id != (SELECT created_by FROM public.rooms WHERE id = room_members.room_id))
  WITH CHECK (role IN ('listener', 'dj') AND user_id != (SELECT created_by FROM public.rooms WHERE id = room_members.room_id));

DROP POLICY IF EXISTS "Users can leave rooms or Owner can kick" ON public.room_members;
CREATE POLICY "Users can leave rooms or Owner can kick" ON public.room_members FOR DELETE TO authenticated
  USING ((auth.uid() = user_id AND user_id != (SELECT created_by FROM public.rooms WHERE id = room_members.room_id)) OR (EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = room_members.room_id AND r.created_by = auth.uid()) AND user_id != (SELECT created_by FROM public.rooms WHERE id = room_members.room_id)));

-- 4.5 ROOM QUEUE
DROP POLICY IF EXISTS "Room members can view queue" ON public.room_queue;
CREATE POLICY "Room members can view queue" ON public.room_queue FOR SELECT TO authenticated USING (public.is_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can suggest tracks" ON public.room_queue;
CREATE POLICY "Room members can suggest tracks" ON public.room_queue FOR INSERT TO authenticated WITH CHECK (auth.uid() = added_by AND public.is_room_member(room_id, auth.uid()) AND status = 'queued' AND vote_score = 0 AND vote_count = 0);

DROP POLICY IF EXISTS "Host and DJs can update queue status" ON public.room_queue;
CREATE POLICY "Host and DJs can update queue status" ON public.room_queue FOR UPDATE TO authenticated USING (public.is_room_dj_or_host(room_id, auth.uid())) WITH CHECK (public.is_room_dj_or_host(room_id, auth.uid()));

DROP POLICY IF EXISTS "Authorized users can remove queue items" ON public.room_queue;
CREATE POLICY "Authorized users can remove queue items" ON public.room_queue FOR DELETE TO authenticated USING (auth.uid() = added_by OR public.is_room_dj_or_host(room_id, auth.uid()));

-- 4.6 VOTES
DROP POLICY IF EXISTS "Room members can view votes" ON public.votes;
CREATE POLICY "Room members can view votes" ON public.votes FOR SELECT TO authenticated USING (public.is_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can vote" ON public.votes;
CREATE POLICY "Room members can vote" ON public.votes FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND public.is_room_member(room_id, auth.uid()) AND vote_value IN (-1, 1));

DROP POLICY IF EXISTS "Users can change their vote" ON public.votes;
CREATE POLICY "Users can change their vote" ON public.votes FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND vote_value IN (-1, 1));

DROP POLICY IF EXISTS "Users can retract their vote" ON public.votes;
CREATE POLICY "Users can retract their vote" ON public.votes FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 4.7 MESSAGES
DROP POLICY IF EXISTS "Room members can read chat messages" ON public.messages;
CREATE POLICY "Room members can read chat messages" ON public.messages FOR SELECT TO authenticated USING (public.is_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can send chat messages" ON public.messages;
CREATE POLICY "Room members can send chat messages" ON public.messages FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND public.is_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Sender or host can delete messages" ON public.messages;
CREATE POLICY "Sender or host can delete messages" ON public.messages FOR DELETE TO authenticated USING (auth.uid() = user_id OR public.is_room_dj_or_host(room_id, auth.uid()));

-- 4.8 FAVORITES
DROP POLICY IF EXISTS "Users can view only their own favorites" ON public.favorites;
CREATE POLICY "Users can view only their own favorites" ON public.favorites FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can add favorites" ON public.favorites;
CREATE POLICY "Users can add favorites" ON public.favorites FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove their own favorites" ON public.favorites;
CREATE POLICY "Users can remove their own favorites" ON public.favorites FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 4.9 PLAYBACK STATE (Hardened: No direct mutation)
DROP POLICY IF EXISTS "Room members can view playback state" ON public.playback_state;
CREATE POLICY "Room members can view playback state" ON public.playback_state FOR SELECT TO authenticated USING (public.is_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Only Room Host or DJs can control playback" ON public.playback_state;
REVOKE ALL ON TABLE public.playback_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.playback_state TO authenticated;

-- 4.10 REALTIME AUTHORIZATION POLICIES (Private Broadcast & Presence Channels)
-- Note: RLS is already enabled on Supabase-managed realtime.messages; do not ALTER TABLE realtime.messages.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'realtime' AND tablename = 'messages') THEN
    EXECUTE 'DROP POLICY IF EXISTS "Room members can receive realtime broadcasts" ON realtime.messages';
    EXECUTE 'CREATE POLICY "Room members can receive realtime broadcasts"
      ON realtime.messages FOR SELECT
      TO authenticated
      USING (
        topic LIKE ''room:%''
        AND public.is_room_member(split_part(topic, '':'', 2), auth.uid())
      )';

    EXECUTE 'DROP POLICY IF EXISTS "Room members can send realtime broadcasts" ON realtime.messages';
    EXECUTE 'CREATE POLICY "Room members can send realtime broadcasts"
      ON realtime.messages FOR INSERT
      TO authenticated
      WITH CHECK (
        topic LIKE ''room:%''
        AND public.is_room_member(split_part(topic, '':'', 2), auth.uid())
      )';
  END IF;
END $$;

-- ===================================================================
-- 5. REALTIME REPLICATION & SEED DATA
-- ===================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.pubname = 'supabase_realtime'
      AND n.nspname = 'public'
      AND c.relname = 'playback_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.playback_state;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.pubname = 'supabase_realtime'
      AND n.nspname = 'public'
      AND c.relname = 'room_queue'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.room_queue;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.pubname = 'supabase_realtime'
      AND n.nspname = 'public'
      AND c.relname = 'votes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.votes;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.pubname = 'supabase_realtime'
      AND n.nspname = 'public'
      AND c.relname = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.pubname = 'supabase_realtime'
      AND n.nspname = 'public'
      AND c.relname = 'room_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.room_members;
  END IF;
END $$;

DO $$
DECLARE
  u RECORD;
  v_raw TEXT;
  v_clean TEXT;
  v_candidate TEXT;
  v_suffix INTEGER;
  v_display TEXT;
  v_avatar TEXT;
  v_mood TEXT;
  v_bio TEXT;
BEGIN
  FOR u IN
    SELECT au.*
    FROM auth.users au
    LEFT JOIN public.profiles p ON p.id = au.id
    WHERE p.id IS NULL
  LOOP
    v_raw := COALESCE(
      u.raw_user_meta_data->>'username',
      split_part(COALESCE(u.email, 'user'), '@', 1),
      'user'
    );
    v_clean := regexp_replace(v_raw, '[^a-zA-Z0-9_]', '_', 'g');
    IF length(v_clean) < 3 THEN
      v_clean := 'user_' || substr(u.id::text, 1, 6);
    END IF;
    v_clean := substr(v_clean, 1, 20);
    v_candidate := v_clean;
    v_suffix := 1;

    WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = v_candidate AND id != u.id) LOOP
      v_candidate := substr(v_clean, 1, 18) || '_' || substr(md5(u.id::text || v_suffix::text), 1, 5);
      v_suffix := v_suffix + 1;
    END LOOP;

    v_display := substr(COALESCE(NULLIF(trim(u.raw_user_meta_data->>'display_name'), ''), v_candidate), 1, 100);
    v_avatar := CASE
      WHEN u.raw_user_meta_data->>'avatar_url' ~ '^https?://[^\s]+'
        THEN u.raw_user_meta_data->>'avatar_url'
      ELSE 'https://api.dicebear.com/7.x/bottts/svg?seed=' || u.id::text
    END;
    v_mood := CASE
      WHEN u.raw_user_meta_data->>'favorite_mood' IN ('happy', 'chill', 'focus', 'energetic', 'relaxed')
        THEN u.raw_user_meta_data->>'favorite_mood'
      ELSE 'chill'
    END;
    v_bio := substr(
      COALESCE(NULLIF(trim(u.raw_user_meta_data->>'bio'), ''), 'Listening to synchronized frequencies.'),
      1,
      500
    );

    INSERT INTO public.profiles (id, username, display_name, avatar_url, bio, favorite_mood, created_at, updated_at)
    VALUES (u.id, v_candidate, v_display, v_avatar, v_bio, v_mood, COALESCE(u.created_at, pg_catalog.now()), pg_catalog.now())
    ON CONFLICT (id) DO NOTHING;
  END LOOP;
END $$;

INSERT INTO public.tracks (id, provider, provider_item_id, title, artist, album, language, duration_seconds, artwork_url, audio_url, genre, mood)
VALUES
  (
    'youtube:LGBYwL-3S3U',
    'youtube',
    'LGBYwL-3S3U',
    '90’s & 2K Tamil Melody Hits | Songs That Still Live in Our Hearts',
    'A.R. Rahman • Harris Jayaraj • Yuvan',
    'Tamil Nostalgia',
    'Tamil',
    6136,
    'https://i.ytimg.com/vi/LGBYwL-3S3U/hqdefault.jpg',
    NULL,
    'Tamil Melody',
    'relaxed'
  ),
  (
    'youtube:jR3rWCBeO6M',
    'youtube',
    'jR3rWCBeO6M',
    '@SaiAbhyankkar - Radhimaa (Music Video) | Think Indie',
    'Sai Abhyankkar',
    'Think Indie',
    'Tamil',
    348,
    'https://i.ytimg.com/vi/jR3rWCBeO6M/hqdefault.jpg',
    NULL,
    'Tamil Indie',
    'happy'
  ),
  (
    'youtube:Y_dGio-KbT4',
    'youtube',
    'Y_dGio-KbT4',
    'AR Rahman 90s Hit Songs Audio Jukebox | Evergreen Hits',
    'A.R. Rahman',
    'Evergreen Jukebox',
    'Tamil',
    5267,
    'https://i.ytimg.com/vi/Y_dGio-KbT4/hqdefault.jpg',
    NULL,
    'Tamil Melody',
    'chill'
  ),
  (
    'local:tamil-1',
    'local',
    'tamil-1',
    'Munbe Vaa (Acoustic Strings)',
    'A.R. Rahman • Shreya Ghoshal',
    'Sillunu Oru Kaadhal',
    'Tamil',
    358,
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
    'Tamil Melody',
    'relaxed'
  ),
  (
    'local:tamil-2',
    'local',
    'tamil-2',
    'Nenjukkul Peidhidum (Midnight Echo)',
    'Harris Jayaraj • Hariharan',
    'Vaaranam Aayiram',
    'Tamil',
    372,
    'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&w=600&q=80',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    'Tamil Acoustic',
    'chill'
  ),
  (
    'local:tamil-3',
    'local',
    'tamil-3',
    'Badass (Cyber Kuthu Drop)',
    'Anirudh Ravichander',
    'Leo',
    'Tamil',
    235,
    'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',
    'Tamil Kuthu / Electronic',
    'energetic'
  ),
  (
    'local:tamil-4',
    'local',
    'tamil-4',
    'Kadhale Kadhale (Violin & Flute Resonance)',
    'Govind Vasantha • Chinmayi',
    '96',
    'Tamil',
    320,
    'https://images.unsplash.com/photo-1447752875215-b2761acb3c5d?auto=format&fit=crop&w=600&q=80',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3',
    'Tamil Soul',
    'chill'
  ),
  (
    'local:tamil-5',
    'local',
    'tamil-5',
    'Arabic Kuthu (Euphoria Mix)',
    'Anirudh Ravichander • Jonita Gandhi',
    'Beast',
    'Tamil',
    280,
    'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
    'Tamil Dance Pop',
    'happy'
  ),
  (
    'local:tamil-6',
    'local',
    'tamil-6',
    'Ilayaraja Binaural Meditation',
    'Ilaiyaraaja • Strings Flow',
    'How to Name It?',
    'Tamil / Instrumental',
    410,
    'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=600&q=80',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    'Classical Fusion / Flow',
    'focus'
  )
ON CONFLICT (provider, provider_item_id) DO NOTHING;
