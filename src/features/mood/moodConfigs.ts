import type { MoodConfig, MoodType } from '../../types';

export const MOOD_CONFIGS: Record<MoodType, MoodConfig> = {
  chill: {
    id: 'chill',
    label: 'Chill',
    description: 'Laid-back beats, lo-fi textures, and late-night quiet vibes.',
    emoji: '🌙',
    color: '#8B5CF6',
    bgGradient: 'from-[#2A1F4D] via-[#1C1633] to-[#121217]',
    accentBorder: 'border-violet-500/35 hover:border-violet-400/70',
  },
  relaxed: {
    id: 'relaxed',
    label: 'Relaxed',
    description: 'Gentle acoustics, ambient soundscapes, and calm breathing room.',
    emoji: '🍃',
    color: '#1DB954',
    bgGradient: 'from-[#133824] via-[#10271C] to-[#121217]',
    accentBorder: 'border-emerald-500/35 hover:border-emerald-400/70',
  },
  energetic: {
    id: 'energetic',
    label: 'Energetic',
    description: 'High BPM, driving synths, workout pulse, and luminous bass drops.',
    emoji: '⚡',
    color: '#F43F5E',
    bgGradient: 'from-[#3E182A] via-[#281320] to-[#121217]',
    accentBorder: 'border-rose-500/35 hover:border-rose-400/70',
  },
  focus: {
    id: 'focus',
    label: 'Focus',
    description: 'Instrumental flow states, coding focus, and binaural rhythms.',
    emoji: '🧠',
    color: '#3B82F6',
    bgGradient: 'from-[#162749] via-[#131C33] to-[#121217]',
    accentBorder: 'border-blue-500/35 hover:border-blue-400/70',
  },
  happy: {
    id: 'happy',
    label: 'Happy',
    description: 'Upbeat melodies, soulful warmth, and radiant evening grooves.',
    emoji: '☀️',
    color: '#F59E0B',
    bgGradient: 'from-[#3C2814] via-[#271C12] to-[#121217]',
    accentBorder: 'border-amber-500/35 hover:border-amber-400/70',
  },
};

export const ALL_MOODS: MoodConfig[] = [
  MOOD_CONFIGS.chill,
  MOOD_CONFIGS.relaxed,
  MOOD_CONFIGS.energetic,
  MOOD_CONFIGS.focus,
  MOOD_CONFIGS.happy,
];
