import type { SmartSpeedProfile } from './runSpeed';

export interface RunMusicTrack {
  file: string;
  cues: readonly { at: number; line: string }[];
}

interface RunModeExperience {
  track?: RunMusicTrack;
  smartSpeed?: { profile: SmartSpeedProfile; description: string };
}

type RunMusicLyrics = Record<'running' | 'stubborn' | 'battle', RunMusicTrack['cues']>;
const lyrics: RunMusicLyrics | undefined = import.meta.glob<RunMusicLyrics>('./runMusicLyrics.json', {
  eager: true,
  import: 'default',
})['./runMusicLyrics.json'];

const weekendTrack: RunMusicTrack | undefined = lyrics?.running.length ? {
  file: 'yu-quan-running.mp3',
  cues: lyrics.running,
} : undefined;

const deskBreakTrack: RunMusicTrack | undefined = lyrics?.stubborn.length ? {
  file: 'mayday-stubborn.mp3',
  cues: lyrics.stubborn,
} : undefined;

const inclineTrack: RunMusicTrack | undefined = lyrics?.battle.length ? {
  file: 'jason-zhang-battle.mp3',
  cues: lyrics.battle,
} : undefined;

const modeExperiences = new Map<string, RunModeExperience>([
  ['tag:purpose:改善久坐状态', {
    track: deskBreakTrack,
    smartSpeed: { profile: 'desk-break', description: '轻松起步，逐渐提速' },
  }],
  ['tag:lifestyle:周末居家', {
    track: weekendTrack,
    smartSpeed: { profile: 'weekend-home', description: '匀速慢跑，平缓收尾' },
  }],
  ['tag:training:坡度训练', {
    track: inclineTrack,
    smartSpeed: { profile: 'incline', description: '分段提速与回落' },
  }],
]);

export const defaultRunExperience: RunModeExperience = { track: weekendTrack };

export function getRunModeExperience(modeId?: string): RunModeExperience {
  return (modeId ? modeExperiences.get(modeId) : undefined) ?? defaultRunExperience;
}
