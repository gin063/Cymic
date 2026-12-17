import type { MediaState, SpectrumFrame } from "../types/media";

export interface DemoTrack
  extends Omit<
    MediaState,
    | "isPlaying"
    | "positionSec"
    | "volume"
    | "muted"
    | "shuffle"
    | "repeatMode"
    | "trackId"
    | "trackUri"
    | "artistId"
    | "albumId"
    | "albumUri"
    | "hdCoverUrl"
    | "isLiked"
  > {
  id: string;
  bpm: number;
  lyrics: Array<{ time: number; text: string }>;
}

function makeCoverSvg(
  c1: string,
  c2: string,
  c3: string,
  accent: string,
  glyph: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="52%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="${c3}"/>
      </linearGradient>
      <radialGradient id="orb1" cx="28%" cy="24%" r="60%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="orb2" cx="80%" cy="82%" r="55%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="240" height="240" fill="url(#bg)"/>
    <rect width="240" height="240" fill="url(#orb1)"/>
    <rect width="240" height="240" fill="url(#orb2)"/>
    <circle cx="120" cy="120" r="68" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
    <circle cx="120" cy="120" r="46" fill="rgba(0,0,0,0.22)" stroke="rgba(255,255,255,0.34)" stroke-width="1.2"/>
    <text x="120" y="133" text-anchor="middle" fill="rgba(255,255,255,0.92)" font-family="Segoe UI, sans-serif" font-size="38" font-weight="300" letter-spacing="2">${glyph}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const DEMO_TRACKS: DemoTrack[] = [
  {
    id: "midnight-city",
    title: "Midnight City",
    artist: "M83",
    album: "Hurry Up, We're Dreaming",
    coverUrl: makeCoverSvg("#12092e", "#5b21b6", "#0891b2", "#ec4899", "M83"),
    palette: ["#a855f7", "#22d3ee", "#ec4899"],
    durationSec: 243,
    sourceApp: "Spotify",
    bpm: 105,
    lyrics: [
      { time: 0, text: "Waiting in a car, waiting for a ride in the dark" },
      { time: 18, text: "The night city grows, look and see her eyes, they glow" },
      { time: 38, text: "Waiting in a car, waiting for a ride in the dark" },
      { time: 62, text: "Drinking in the lounge, following the neon signs" },
      { time: 92, text: "Waiting for a word, looking at the milky skyline" },
      { time: 130, text: "The city is my church, it wraps me in the sparkling twilight" },
    ],
  },
  {
    id: "blinding-lights",
    title: "Blinding Lights",
    artist: "The Weeknd",
    album: "After Hours",
    coverUrl: makeCoverSvg("#26040c", "#b91c1c", "#d97706", "#fb7185", "AH"),
    palette: ["#f43f5e", "#f59e0b", "#fb7185"],
    durationSec: 200,
    sourceApp: "Spotify",
    bpm: 171,
    lyrics: [
      { time: 0, text: "I've been tryna call, I've been on my own for long enough" },
      { time: 20, text: "Maybe you can show me how to love, maybe" },
      { time: 42, text: "I'm going through withdrawals, you don't even have to do too much" },
      { time: 66, text: "I said, ooh, I'm blinded by the lights" },
      { time: 95, text: "No, I can't sleep until I feel your touch" },
    ],
  },
  {
    id: "luvsic-pt3",
    title: "Luv(sic) pt3 (feat. Shing02)",
    artist: "Nujabes",
    album: "Modal Soul",
    coverUrl: makeCoverSvg("#04241e", "#0f766e", "#ca8a04", "#34d399", "MS"),
    palette: ["#10b981", "#38bdf8", "#fbbf24"],
    durationSec: 336,
    sourceApp: "Spotify",
    bpm: 94,
    lyrics: [
      { time: 0, text: "I sing a song of love, the rhythm gently carries on" },
      { time: 26, text: "From Tokyo midnight skies to warm vinyl crackle" },
      { time: 58, text: "Every chord drifts soft through the city windowpane" },
      { time: 96, text: "Music is mine, music is yours, timeless in the glow" },
    ],
  },
  {
    id: "nocturne",
    title: "夜曲",
    artist: "周杰伦",
    album: "十一月的萧邦",
    coverUrl: makeCoverSvg("#1c110a", "#78350f", "#27272a", "#f59e0b", "夜"),
    palette: ["#f59e0b", "#fb923c", "#fde68a"],
    durationSec: 226,
    sourceApp: "Spotify",
    bpm: 84,
    lyrics: [
      { time: 0, text: "一群嗜血的蚂蚁 被腐肉所吸引" },
      { time: 18, text: "我面无表情 看孤独的风景" },
      { time: 38, text: "为你弹奏萧邦的夜曲 纪念我死去的爱情" },
      { time: 62, text: "跟夜风一样的声音 心碎的很好听" },
      { time: 96, text: "手在键盘敲很轻 我给的思念很小心" },
    ],
  },
];

export function getLyricForTime(
  lyrics: Array<{ time: number; text: string }>,
  positionSec: number
): string {
  let current = lyrics[0]?.text ?? "";
  for (const item of lyrics) {
    if (positionSec >= item.time) {
      current = item.text;
    } else {
      break;
    }
  }
  return current;
}

/**
 * Generates a realistic, BPM-locked 32-band FFT spectrum with smooth attack/release inertia
 * for browser prototyping before WASAPI Loopback is connected via Rust.
 */
export function createProceduralSpectrumSampler() {
  const prevBins = new Array<number>(32).fill(0);
  let prevBass = 0;

  return function sample(
    nowSec: number,
    bpm: number,
    isPlaying: boolean,
    volume: number
  ): SpectrumFrame {
    const volScale = 0.25 + 0.75 * volume;
    const beatFreq = bpm / 60;
    const beatPhase = (nowSec * beatFreq) % 1;
    const kick = Math.pow(Math.max(0, 1 - beatPhase * 2.8), 2.4);
    const snarePhase = ((nowSec * beatFreq + 0.5) % 1);
    const snare = Math.pow(Math.max(0, 1 - snarePhase * 4.2), 2.8) * 0.75;
    const barWave = 0.65 + 0.35 * Math.sin(nowSec * beatFreq * Math.PI * 0.25);

    let sum = 0;
    let bassSum = 0;

    for (let i = 0; i < 32; i++) {
      const norm = i / 31;
      let target = 0;
      if (isPlaying) {
        const subBass = Math.exp(-Math.pow(norm / 0.18, 2)) * (0.45 + 0.55 * kick);
        const midHarmony =
          Math.exp(-Math.pow((norm - 0.38) / 0.26, 2)) *
          (0.32 + 0.38 * Math.sin(nowSec * 3.1 + i * 0.45) * 0.5 + 0.3 * snare + 0.22 * barWave);
        const hiSparkle =
          Math.exp(-Math.pow((norm - 0.76) / 0.22, 2)) *
          (0.18 + 0.34 * Math.abs(Math.sin(nowSec * 7.4 + i * 1.13)) + 0.24 * snare);
        const organicRipple = 0.08 * Math.sin(nowSec * 5.2 + i * 0.78) + 0.08;
        target = Math.min(1, Math.max(0.03, (subBass + midHarmony + hiSparkle + organicRipple) * volScale));
      }

      // Fast attack, graceful release like real audio meters
      const alpha = target > prevBins[i] ? 0.52 : 0.18;
      prevBins[i] = prevBins[i] + (target - prevBins[i]) * alpha;
      sum += prevBins[i];
      if (i < 6) bassSum += prevBins[i];
    }

    const bassTarget = isPlaying ? Math.min(1, bassSum / 6) : 0;
    prevBass = prevBass + (bassTarget - prevBass) * (bassTarget > prevBass ? 0.45 : 0.14);

    return {
      bins: prevBins.slice(),
      bassEnergy: prevBass,
      overallEnergy: sum / 32,
    };
  };
}
