import type { MoodConfig, MoodType } from '../../types';

export const MOOD_CONFIGS: Record<MoodType, MoodConfig> = {
  chill: {
    id: 'chill',
    label: 'Chill',
    description: 'Laid-back beats, lo-fi textures, and late-night quiet vibes.',
    emoji: '🌙',
    color: '#B69AFF',
    bgGradient: 'from-[#D85CBA]/85 via-[#8B5CF6]/75 to-[#4C2A85]/85',
    accentBorder: 'border-[#F09ACB]/45 hover:border-[#F8F4FC]/70',
  },
  relaxed: {
    id: 'relaxed',
    label: 'Relaxed',
    description: 'Gentle acoustics, ambient soundscapes, and calm breathing room.',
    emoji: '🍃',
    color: '#52B788',
    bgGradient: 'from-[#3B8270]/85 via-[#2D6A5F]/75 to-[#1F4A47]/85',
    accentBorder: 'border-emerald-300/35 hover:border-emerald-200/70',
  },
  energetic: {
    id: 'energetic',
    label: 'Energetic',
    description: 'High BPM, driving synths, workout pulse, and luminous bass drops.',
    emoji: '⚡',
    color: '#F09ACB',
    bgGradient: 'from-[#E26A5B]/85 via-[#C94B63]/75 to-[#8E294D]/85',
    accentBorder: 'border-rose-300/40 hover:border-rose-200/70',
  },
  focus: {
    id: 'focus',
    label: 'Focus',
    description: 'Instrumental flow states, coding focus, and binaural rhythms.',
    emoji: '🧠',
    color: '#849BFF',
    bgGradient: 'from-[#2E5AE0]/85 via-[#2443A8]/75 to-[#19286E]/85',
    accentBorder: 'border-[#849BFF]/45 hover:border-[#B69AFF]/75',
  },
  happy: {
    id: 'happy',
    label: 'Happy',
    description: 'Upbeat melodies, soulful warmth, and radiant evening grooves.',
    emoji: '☀️',
    color: '#D89B74',
    bgGradient: 'from-[#9A594B]/85 via-[#7A4447]/75 to-[#542A3A]/85',
    accentBorder: 'border-amber-200/35 hover:border-amber-100/65',
  },
};

export const ALL_MOODS: MoodConfig[] = [
  MOOD_CONFIGS.chill,
  MOOD_CONFIGS.relaxed,
  MOOD_CONFIGS.energetic,
  MOOD_CONFIGS.focus,
  MOOD_CONFIGS.happy,
];
