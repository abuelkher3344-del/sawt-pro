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

export type FilterCategory =
  | 'all'
  | 'girls'
  | 'men'
  | 'funny'
  | 'space'
  | 'custom';

export interface BleepRegion {
  id: string;
  startSec: number;
  endSec: number;
}

export interface VoiceEffectParams {
  /** Semitones: -12 to +12 (independent of speed when preservePitch is true) */
  pitch: number;
  /** Formant shift: -1.0 (deep/masculine vocal tract) to +1.0 (bright/feminine vocal tract) */
  formantShift?: number;
  /** Playback speed multiplier: 0.5 to 2.5 */
  speed: number;
  /** Keep original pitch when changing speed (default true) */
  preservePitch?: boolean;
  /** Echo / Reverb mix: 0 to 100 */
  echo: number;
  /** Echo delay in ms: 30 to 600 */
  echoDelay: number;
  /** Reverb decay in seconds: 0 to 3.5 */
  reverbDecay: number;
  /** Warm low-passed hall/mosque reverb tone */
  warmReverb?: boolean;
  /** Bass gain in dB: -15 to +15 */
  bass: number;
  /** Mid presence gain in dB: -12 to +12 */
  mid?: number;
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
  /** Subtle natural vocal vibrato/tremolo for elderly voice */
  vocalVibrato?: boolean;
  /** Playful resonant nasal meow formant modulation for Cat Voice */
  catMeowMode?: boolean;
  /** Broadcast / Podcast studio compressor, noise cut & clarity */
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
  badge?: string;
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
  | 'ambulance'
  | 'police'
  | 'cat-meow'
  | 'dog-bark'
  | 'lion-roar'
  | 'rooster'
  | 'bleep-1000'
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
  group: 'siren' | 'animal' | 'prank';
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

export type VideoOverlayKind = 'blur' | 'pixelate' | 'mask';

export type VideoOverlayShape = 'rect' | 'circle';

export interface VideoOverlayItem {
  id: string;
  kind: VideoOverlayKind;
  shape: VideoOverlayShape;
  /** Normalized 0..1 coordinates relative to video frame */
  x: number;
  y: number;
  w: number;
  h: number;
  /** For blur/pixelate intensity (1..10) */
  intensity: number;
  /** For mask/sticker type id */
  maskId?: string;
  /** Rotation in degrees */
  rotation?: number;
}
