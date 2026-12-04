export type MoodType = 'happy' | 'chill' | 'focus' | 'energetic' | 'relaxed';

export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url?: string;
  bio?: string;
  favorite_mood?: MoodType;
  created_at: string;
}

export type MusicProvider = 'youtube' | 'jamendo' | 'local';

export interface Track {
  id: string;
  provider: MusicProvider;
  provider_item_id: string;
  title: string;
  artist: string;
  album?: string;
  language?: string;
  duration_seconds: number;
  artwork_url: string;
  audio_url: string | null; // Strictly null for YouTube tracks
  genre: string;
  mood: MoodType;
  created_at?: string;
  // Frontend compatibility aliases
  duration?: number;
  cover_url?: string;
  videoId?: string;
}

export interface Room {
  id: string;
  name: string;
  description: string;
  mood: MoodType;
  genre: string;
  community_tag?: string;
  is_private?: boolean; // V1 supports public rooms only
  created_by: string;
  created_at: string;
  updated_at?: string;
  current_track_id?: string | null;
  // Computed / joined fields
  host?: UserProfile;
  member_count?: number;
  current_track?: Track;
}

export type RoomRole = 'host' | 'dj' | 'listener';

export interface RoomMember {
  id: string;
  room_id: string;
  user_id: string;
  role: RoomRole;
  joined_at: string;
  profile?: UserProfile;
}

export type QueueItemStatus = 'queued' | 'playing' | 'played';

export interface QueueItem {
  id: string;
  room_id: string;
  track_id: string;
  added_by: string;
  status: QueueItemStatus;
  vote_score: number;
  vote_count: number;
  created_at: string;
  track?: Track;
  added_by_profile?: UserProfile;
  has_voted?: boolean;
  my_vote_value?: 1 | -1;
}

export interface Vote {
  id: string;
  queue_item_id: string;
  user_id: string;
  room_id?: string;
  vote_value: 1 | -1;
  created_at: string;
}

export interface PlaybackState {
  room_id: string;
  track_id: string | null;
  is_playing: boolean;
  position_seconds: number;
  version: number; // Server-controlled monotonic sequence version
  updated_by?: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  room_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profile?: UserProfile;
  deliveryStatus?: 'sending' | 'sent' | 'failed';
  deliveryError?: string;
}

export interface LiveReaction {
  id: string;
  room_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface MoodConfig {
  id: MoodType;
  label: string;
  description: string;
  emoji: string;
  color: string;
  bgGradient: string;
  accentBorder: string;
}

