-- ===================================================================
-- MIGRATION 4: REALTIME REPLICATION & INITIAL SEED DATA
-- File: supabase/migrations/20261107120300_realtime_and_seed.sql
-- ===================================================================

-- 1. ENABLE REALTIME LOGICAL REPLICATION FOR POSTGRES CHANGES (Idempotent)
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

-- 2. IDEMPOTENT BACKFILL FOR PRE-EXISTING AUTH.USERS (e.g., Phase 2 signups before Phase 3 SQL)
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

-- 3. SEED VERIFIED TRACKS (No Extracted YouTube Audio URLs)
INSERT INTO public.tracks (
  id,
  provider,
  provider_item_id,
  title,
  artist,
  album,
  language,
  duration_seconds,
  artwork_url,
  audio_url,
  genre,
  mood
)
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
    NULL, -- Strictly NULL for YouTube: playback happens via official IFrame API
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
