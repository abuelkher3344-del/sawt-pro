export type Language = 'ar' | 'en';

export type TabId =
  | 'studio'
  | 'video'
  | 'reverse'
  | 'tts'
  | 'mixer'
  | 'trimmer'
  | 'live'
  | 'library';

export type FilterCategory = 'all' | 'prank' | 'creator' | 'character' | 'space' | 'custom';

export interface VoiceEffectParams {
  /** Semitones: -12 to +12 */
  pitch: number;
  /** Playback speed multiplier: 0.5 to 2.0 */
  speed: number;
  /** Echo / Reverb mix: 0 to 100 */
  echo: number;
  /** Echo delay in ms: 40 to 600 */
  echoDelay: number;
  /** Reverb decay in seconds: 0 to 3.5 */
  reverbDecay: number;
  /** Bass gain in dB: -15 to +15 */
  bass: number;
  /** Treble gain in dB: -15 to +15 */
  treble: number;
  /** Distortion amount: 0 to 100 */
  distortion: number;
  /** Ring modulation frequency in Hz (0 = off) */
  ringModFreq?: number;
  /** Bandpass filter center Hz (0 = off) */
  bandpassFreq?: number;
  /** Bandpass Q factor */
  bandpassQ?: number;
  /** Lowpass cutoff Hz (0 = off) */
  lowpassFreq?: number;
  /** Highpass cutoff Hz (0 = off) */
  highpassFreq?: number;
  /** LFO wobble/tremolo rate Hz (0 = off) */
  lfoRate?: number;
  /** LFO wobble depth (0 to 1) */
  lfoDepth?: number;
  /** Broadcast / Podcast studio compressor & warmth */
  podcastMode?: boolean;
}

export interface VoiceFilterPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  category: Exclude<FilterCategory, 'all'>;
  emoji: string;
  params: VoiceEffectParams;
  isCustom?: boolean;
}

export type AmbientId =
  | 'none'
  | 'traffic'
  | 'airport'
  | 'rain'
  | 'cafe'
  | 'forest'
  | 'haunted'
  | 'stadium';

export interface AmbientPreset {
  id: AmbientId;
  nameAr: string;
  nameEn: string;
  emoji: string;
}

export type MemeSoundId =
  | 'police'
  | 'evil-laugh'
  | 'applause'
  | 'explosion'
  | 'airhorn'
  | 'dramatic';

export interface MemeSoundItem {
  id: MemeSoundId;
  nameAr: string;
  nameEn: string;
  emoji: string;
  color: string;
}

export interface SavedRecording {
  id: string;
  name: string;
  createdAt: number;
  duration: number;
  filterId: string;
  ambientId: AmbientId;
  ambientVolume: number;
  isFavorite: boolean;
  blob: Blob;
  mimeType: string;
  customParams?: VoiceEffectParams;
}

export interface CustomFilterRecord {
  id: string;
  name: string;
  createdAt: number;
  params: VoiceEffectParams;
}
