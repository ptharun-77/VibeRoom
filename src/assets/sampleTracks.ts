import type { Track } from '../types';

/**
 * Curated local audio tracks aligned 1:1 with supabase/migrations/20261107120300_realtime_and_seed.sql.
 */
export const SAMPLE_TRACKS: Track[] = [
  {
    id: 'local:tamil-1',
    provider: 'local',
    provider_item_id: 'tamil-1',
    title: 'Munbe Vaa (Acoustic Strings)',
    artist: 'A.R. Rahman • Shreya Ghoshal',
    album: 'Sillunu Oru Kaadhal',
    language: 'Tamil',
    duration_seconds: 358,
    duration: 358,
    artwork_url:
      'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80',
    cover_url:
      'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80',
    audio_url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
    genre: 'Tamil Melody',
    mood: 'relaxed',
  },
  {
    id: 'local:tamil-2',
    provider: 'local',
    provider_item_id: 'tamil-2',
    title: 'Nenjukkul Peidhidum (Midnight Echo)',
    artist: 'Harris Jayaraj • Hariharan',
    album: 'Vaaranam Aayiram',
    language: 'Tamil',
    duration_seconds: 372,
    duration: 372,
    artwork_url:
      'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&w=600&q=80',
    cover_url:
      'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&w=600&q=80',
    audio_url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    genre: 'Tamil Acoustic',
    mood: 'chill',
  },
  {
    id: 'local:tamil-3',
    provider: 'local',
    provider_item_id: 'tamil-3',
    title: 'Badass (Cyber Kuthu Drop)',
    artist: 'Anirudh Ravichander',
    album: 'Leo',
    language: 'Tamil',
    duration_seconds: 235,
    duration: 235,
    artwork_url:
      'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80',
    cover_url:
      'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80',
    audio_url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',
    genre: 'Tamil Kuthu / Electronic',
    mood: 'energetic',
  },
  {
    id: 'local:tamil-4',
    provider: 'local',
    provider_item_id: 'tamil-4',
    title: 'Kadhale Kadhale (Violin & Flute Resonance)',
    artist: 'Govind Vasantha • Chinmayi',
    album: '96',
    language: 'Tamil',
    duration_seconds: 320,
    duration: 320,
    artwork_url:
      'https://images.unsplash.com/photo-1447752875215-b2761acb3c5d?auto=format&fit=crop&w=600&q=80',
    cover_url:
      'https://images.unsplash.com/photo-1447752875215-b2761acb3c5d?auto=format&fit=crop&w=600&q=80',
    audio_url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3',
    genre: 'Tamil Soul',
    mood: 'chill',
  },
  {
    id: 'local:tamil-5',
    provider: 'local',
    provider_item_id: 'tamil-5',
    title: 'Arabic Kuthu (Euphoria Mix)',
    artist: 'Anirudh Ravichander • Jonita Gandhi',
    album: 'Beast',
    language: 'Tamil',
    duration_seconds: 280,
    duration: 280,
    artwork_url:
      'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80',
    cover_url:
      'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=600&q=80',
    audio_url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
    genre: 'Tamil Dance Pop',
    mood: 'happy',
  },
  {
    id: 'local:tamil-6',
    provider: 'local',
    provider_item_id: 'tamil-6',
    title: 'Ilayaraja Binaural Meditation',
    artist: 'Ilaiyaraaja • Strings Flow',
    album: 'How to Name It?',
    language: 'Tamil / Instrumental',
    duration_seconds: 410,
    duration: 410,
    artwork_url:
      'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=600&q=80',
    cover_url:
      'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=600&q=80',
    audio_url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    genre: 'Classical Fusion / Flow',
    mood: 'focus',
  },
];
