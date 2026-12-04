-- ===================================================================
-- MIGRATION 3: ROW LEVEL SECURITY POLICIES & PERMISSIONS
-- File: supabase/migrations/20261107120200_row_level_security.sql
-- ===================================================================

-- 1. ENABLE ROW LEVEL SECURITY ON ALL TABLES
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playback_state ENABLE ROW LEVEL SECURITY;

-- 2. PROFILES POLICIES & TABLE PRIVILEGES
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE ON TABLE public.profiles TO authenticated;

DROP POLICY IF EXISTS "Public profiles are readable by everyone" ON public.profiles;
CREATE POLICY "Public profiles are readable by everyone"
  ON public.profiles FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can update their own profile only" ON public.profiles;
CREATE POLICY "Users can update their own profile only"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 3. TRACKS POLICIES
DROP POLICY IF EXISTS "Tracks are readable by everyone" ON public.tracks;
CREATE POLICY "Tracks are readable by everyone"
  ON public.tracks FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can add validated tracks" ON public.tracks;
CREATE POLICY "Authenticated users can add validated tracks"
  ON public.tracks FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (provider != 'youtube' OR audio_url IS NULL)
    AND (provider = 'youtube' OR audio_url IS NOT NULL)
    AND (provider != 'youtube' OR provider_item_id ~ '^[a-zA-Z0-9_-]{11}$')
    AND duration_seconds BETWEEN 5 AND 86400
    AND artwork_url ~ '^https?://[^\s]+'
  );

-- 4. ROOMS POLICIES (All rooms are public)
DROP POLICY IF EXISTS "Public rooms are discoverable by everyone" ON public.rooms;
CREATE POLICY "Public rooms are discoverable by everyone"
  ON public.rooms FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can create rooms" ON public.rooms;
CREATE POLICY "Authenticated users can create rooms"
  ON public.rooms FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = created_by);

DROP POLICY IF EXISTS "Only Room Host can update room metadata" ON public.rooms;
CREATE POLICY "Only Room Host can update room metadata"
  ON public.rooms FOR UPDATE
  TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Only Room Host can delete their room" ON public.rooms;
CREATE POLICY "Only Room Host can delete their room"
  ON public.rooms FOR DELETE
  TO authenticated
  USING (created_by = auth.uid());

-- 5. ROOM MEMBERS POLICIES
DROP POLICY IF EXISTS "Room members are viewable by everyone" ON public.room_members;
CREATE POLICY "Room members are viewable by everyone"
  ON public.room_members FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can join rooms as listeners only" ON public.room_members;
CREATE POLICY "Users can join rooms as listeners only"
  ON public.room_members FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND role = 'listener'
  );

DROP POLICY IF EXISTS "Only Room Owner can change member roles" ON public.room_members;
CREATE POLICY "Only Room Owner can change member roles"
  ON public.room_members FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = room_members.room_id
        AND r.created_by = auth.uid()
    )
    AND user_id != (SELECT created_by FROM public.rooms WHERE id = room_members.room_id)
  )
  WITH CHECK (
    role IN ('listener', 'dj')
    AND user_id != (SELECT created_by FROM public.rooms WHERE id = room_members.room_id)
  );

DROP POLICY IF EXISTS "Users can leave rooms or Owner can kick" ON public.room_members;
CREATE POLICY "Users can leave rooms or Owner can kick"
  ON public.room_members FOR DELETE
  TO authenticated
  USING (
    (
      auth.uid() = user_id
      AND user_id != (SELECT created_by FROM public.rooms WHERE id = room_members.room_id)
    )
    OR (
      EXISTS (
        SELECT 1 FROM public.rooms r
        WHERE r.id = room_members.room_id
          AND r.created_by = auth.uid()
      )
      AND user_id != (SELECT created_by FROM public.rooms WHERE id = room_members.room_id)
    )
  );

-- 6. DEMOCRATIC QUEUE POLICIES
DROP POLICY IF EXISTS "Room members can view queue" ON public.room_queue;
CREATE POLICY "Room members can view queue"
  ON public.room_queue FOR SELECT
  TO authenticated
  USING (public.is_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can suggest tracks" ON public.room_queue;
CREATE POLICY "Room members can suggest tracks"
  ON public.room_queue FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = added_by
    AND public.is_room_member(room_id, auth.uid())
    AND status = 'queued'
    AND vote_score = 0
    AND vote_count = 0
  );

DROP POLICY IF EXISTS "Host and DJs can update queue status" ON public.room_queue;
CREATE POLICY "Host and DJs can update queue status"
  ON public.room_queue FOR UPDATE
  TO authenticated
  USING (public.is_room_dj_or_host(room_id, auth.uid()))
  WITH CHECK (public.is_room_dj_or_host(room_id, auth.uid()));

DROP POLICY IF EXISTS "Authorized users can remove queue items" ON public.room_queue;
CREATE POLICY "Authorized users can remove queue items"
  ON public.room_queue FOR DELETE
  TO authenticated
  USING (
    auth.uid() = added_by
    OR public.is_room_dj_or_host(room_id, auth.uid())
  );

-- 7. VOTES POLICIES
DROP POLICY IF EXISTS "Room members can view votes" ON public.votes;
CREATE POLICY "Room members can view votes"
  ON public.votes FOR SELECT
  TO authenticated
  USING (public.is_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can vote" ON public.votes;
CREATE POLICY "Room members can vote"
  ON public.votes FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_room_member(room_id, auth.uid())
    AND vote_value IN (-1, 1)
  );

DROP POLICY IF EXISTS "Users can change their vote" ON public.votes;
CREATE POLICY "Users can change their vote"
  ON public.votes FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND vote_value IN (-1, 1)
  );

DROP POLICY IF EXISTS "Users can retract their vote" ON public.votes;
CREATE POLICY "Users can retract their vote"
  ON public.votes FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8. ROOM MESSAGES (LIVE CHAT) POLICIES
DROP POLICY IF EXISTS "Room members can read chat messages" ON public.messages;
CREATE POLICY "Room members can read chat messages"
  ON public.messages FOR SELECT
  TO authenticated
  USING (public.is_room_member(room_id, auth.uid()));

DROP POLICY IF EXISTS "Room members can send chat messages" ON public.messages;
CREATE POLICY "Room members can send chat messages"
  ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_room_member(room_id, auth.uid())
  );

DROP POLICY IF EXISTS "Sender or host can delete messages" ON public.messages;
CREATE POLICY "Sender or host can delete messages"
  ON public.messages FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id
    OR public.is_room_dj_or_host(room_id, auth.uid())
  );

-- 9. FAVORITES POLICIES
DROP POLICY IF EXISTS "Users can view only their own favorites" ON public.favorites;
CREATE POLICY "Users can view only their own favorites"
  ON public.favorites FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can add favorites" ON public.favorites;
CREATE POLICY "Users can add favorites"
  ON public.favorites FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove their own favorites" ON public.favorites;
CREATE POLICY "Users can remove their own favorites"
  ON public.favorites FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 10. PLAYBACK STATE SECURITY (CRITICAL CORRECTION)
-- Room members can read playback state for synchronization
DROP POLICY IF EXISTS "Room members can view playback state" ON public.playback_state;
CREATE POLICY "Room members can view playback state"
  ON public.playback_state FOR SELECT
  TO authenticated
  USING (public.is_room_member(room_id, auth.uid()));

-- REMOVE DIRECT UPDATE POLICY:
-- No client may perform direct UPDATE/INSERT/DELETE against playback_state.
DROP POLICY IF EXISTS "Only Room Host or DJs can control playback" ON public.playback_state;

-- REVOKE ALL DIRECT TABLE PRIVILEGES:
-- Absolutely no direct mutations allowed. Only SELECT is permitted for authenticated users under RLS.
REVOKE ALL ON TABLE public.playback_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.playback_state TO authenticated;

-- 11. REALTIME AUTHORIZATION POLICIES (Private Broadcast & Presence Channels)
-- Note: RLS is already enabled on Supabase-managed realtime.messages (owned by supabase_realtime_admin).
-- Do not run ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY (causes ERROR 42501).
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
