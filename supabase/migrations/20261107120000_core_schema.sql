-- ===================================================================
-- MIGRATION 1: CORE SCHEMA
-- File: supabase/migrations/20261107120000_core_schema.sql
-- ===================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. PROFILES TABLE (Linked 1:1 with Supabase auth.users; zero email exposure)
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

-- 3. TRACKS TABLE (Multi-provider music metadata with strict identifier validation)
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
  -- SECURITY RULES:
  -- A. YouTube tracks stream via official IFrame API; storing extracted audio URLs is strictly forbidden.
  CONSTRAINT chk_youtube_no_audio_url CHECK (provider != 'youtube' OR audio_url IS NULL),
  -- B. Non-YouTube tracks must provide a valid streaming audio URL.
  CONSTRAINT chk_non_youtube_audio_url CHECK (provider = 'youtube' OR audio_url IS NOT NULL),
  -- C. YouTube video identifiers must match standard 11-character format.
  CONSTRAINT chk_youtube_id_format CHECK (provider != 'youtube' OR provider_item_id ~ '^[a-zA-Z0-9_-]{11}$')
);

-- 4. ROOMS TABLE (Public listening lounges only)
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

-- 5. ROOM MEMBERS TABLE (Presence and role permissions)
CREATE TABLE IF NOT EXISTS public.room_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'listener' CHECK (role IN ('host', 'dj', 'listener')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE(room_id, user_id)
);

-- 6. DEMOCRATIC QUEUE TABLE (Separated vote score and count; protected from direct manipulation)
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

-- 7. VOTES TABLE (Upvoting, Downvoting, vote changing, and retraction)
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

-- 8. ROOM MESSAGES TABLE (Live in-room chat)
CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY DEFAULT ('msg-' || substr(md5(random()::text), 1, 8)),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (length(trim(content)) > 0 AND length(content) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- 9. FAVORITES TABLE (User Personal Music Collection)
CREATE TABLE IF NOT EXISTS public.favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES public.tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE(user_id, track_id)
);

-- 10. PLAYBACK STATE (Versioned with optimistic concurrency protection)
CREATE TABLE IF NOT EXISTS public.playback_state (
  room_id TEXT PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  track_id TEXT REFERENCES public.tracks(id) ON DELETE SET NULL,
  is_playing BOOLEAN NOT NULL DEFAULT FALSE,
  position_seconds NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (position_seconds >= 0),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- 11. INDEXES FOR PERFORMANCE AND JOIN EFFICIENCY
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
