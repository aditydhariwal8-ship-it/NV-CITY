export type OverlayType =
  | 'hook'
  | 'growth-map'
  | 'connectivity-map'
  | 'radius-infra'
  | 'cta';

export interface ReelScene {
  id: string;
  indexLabel: string;
  title: string;
  subtitle: string;
  startTime: number;
  endTime: number;
  duration: number;
  imageUrl: string;
  imageAlt: string;
  visualDirection: string;
  headline: string;
  subHeadline: string;
  voiceover: string;
  overlayType: OverlayType;
  kenBurns: 'in' | 'pan';
}

export interface BrandSettings {
  brandName: string;
  phoneNumber: string;
  dmKeyword: string;
  plotSizes: string;
  urgencyLabel: string;
  voiceName: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  showCaptions: boolean;
}

export const DEFAULT_BRAND_SETTINGS: BrandSettings = {
  brandName: 'Sector 6 Kharkhoda Advisory',
  phoneNumber: '+91 98110 45890',
  dmKeyword: 'KHARKHODA',
  plotSizes: 'DDJAY Approved · 100–179 Sq. Yards',
  urgencyLabel: 'Limited Plots Available',
  voiceName: 'Puck',
  showCaptions: true,
};

export const INITIAL_REEL_SCENES: ReelScene[] = [
  {
    id: 'scene-1-hook',
    indexLabel: '01',
    title: 'The Hook',
    subtitle: 'High-Growth Property Opener',
    startTime: 0,
    endTime: 4,
    duration: 4,
    imageUrl: '/src/assets/images/reel_kmp_expressway_1796673554996.jpg',
    imageAlt: 'Aerial golden-hour shot of KMP Expressway leading toward Kharkhoda',
    visualDirection:
      'Fast drone shot ya tezi se chalti hui car ka shot KMP Expressway par, punchy high-energy opening hook.',
    headline: 'High-Growth Property in Delhi-NCR!',
    subHeadline: 'KMP Expressway · Kharkhoda Corridor',
    voiceover:
      'Delhi-NCR mein high-growth property dhoond rahe hain? Toh is jagah ko bilkul miss mat karna!',
    overlayType: 'hook',
    kenBurns: 'in',
  },
  {
    id: 'scene-2-sector6',
    indexLabel: '02',
    title: 'Sector 6 & Connectivity',
    subtitle: 'DDJAY Plots · KMP & NH-334B',
    startTime: 4,
    endTime: 14,
    duration: 10,
    imageUrl: '/src/assets/images/reel_sector6_township_1796673557168.jpg',
    imageAlt: 'Wide tree-lined avenue and gated entrance of Sector 6 Kharkhoda DDJAY residential township',
    visualDirection:
      'Gated society ke wide roads aur greenery ke B-rolls ke saath map par Sector 6 se KMP Expressway aur Delhi Highway NH-334B ki behtareen connectivity dikhayein.',
    headline: 'Sector 6, Kharkhoda · DDJAY Plots',
    subHeadline: 'Direct KMP Expressway & NH-334B Access',
    voiceover:
      'Main baat kar raha hoon Sector 6, Kharkhoda ki—jahan aapko milte hain Deen Dayal Jan Awas Yojana ke antargat premium residential plots! Yeh location seedha KMP Expressway aur Delhi Highway NH-334B ki behtareen connectivity par sthit hai.',
    overlayType: 'connectivity-map',
    kenBurns: 'in',
  },
  {
    id: 'scene-3-infra',
    indexLabel: '03',
    title: '2–3 KM Social Infra',
    subtitle: 'Schools, Hospitals & Civic Access',
    startTime: 14,
    endTime: 21,
    duration: 7,
    imageUrl: '/src/assets/images/reel_social_infra_1796673557489.jpg',
    imageAlt: 'Modern international school, multi-specialty hospital, and landscaped parks near Sector 6 Kharkhoda',
    visualDirection:
      'Quick cuts of International Schools, Colleges, Multi-Specialty Hospitals, aur Tehsil Office within 2–3 km radius.',
    headline: '2–3 KM Radius Mein Sab Kuch!',
    subHeadline: 'Schools · Colleges · Hospitals · Tehsil Office',
    voiceover:
      'Saath hi, sirf 2 se 3 kilometer ke daayre mein International Schools, Colleges, Hospitals, aur Tehsil Office maujood hain.',
    overlayType: 'radius-infra',
    kenBurns: 'pan',
  },
  {
    id: 'scene-4-growth',
    indexLabel: '04',
    title: 'The Growth Engine',
    subtitle: 'IMT Kharkhoda & 900-Acre Maruti Plant',
    startTime: 21,
    endTime: 38,
    duration: 17,
    imageUrl: '/src/assets/images/reel_maruti_plant_1796673556091.jpg',
    imageAlt: 'Aerial view of the operational 900-acre Maruti Suzuki manufacturing plant at IMT Kharkhoda',
    visualDirection:
      'Map animation aur aerial visuals dikhate hue IMT Kharkhoda aur 900-acre Maruti Suzuki mega plant ka scale highlight karein: 900 Acres | 5 Lakh Cars/Year | 10,000+ Workers.',
    headline: 'IMT Kharkhoda · 900-Acre Maruti Plant',
    subHeadline: 'Operational Mega Growth Engine',
    voiceover:
      'Aur iske bilkul sabse paas sthit hai IMT Kharkhoda—jahan 900 acre mein Maruti Suzuki ka mega plant aa chuka hai! Is plant mein har saal 5 lakh gaadiyan manufacture ho rahi hain aur 10,000 se zyada workers kaam kar rahe hain. Itni badi workforce ki wajah se yahan plots ki demand tezi se badh rahi hai!',
    overlayType: 'growth-map',
    kenBurns: 'pan',
  },
  {
    id: 'scene-5-cta',
    indexLabel: '05',
    title: 'Call to Action',
    subtitle: 'Book Your Plot & Site Visit',
    startTime: 38,
    endTime: 45,
    duration: 7,
    imageUrl: '/src/assets/images/reel_presenter_cta_1796673558355.jpg',
    imageAlt: 'Confident real estate advisor standing along a sunlit modern gated residential boulevard',
    visualDirection:
      'Presenter camera ki taraf dekh kar confident smile ke saath baat karein. Screen par contact number aur "Limited Plots Available" prominently highlight ho.',
    headline: 'Apna Plot Aaj Hi Book Karein!',
    subHeadline: 'Behtareen Amenities · Site Visit & Details',
    voiceover:
      'Behtareen amenities ke saath apna plot aaj hi book karein! Site visit aur details ke liye neeche diye gaye number par abhi call karein.',
    overlayType: 'cta',
    kenBurns: 'in',
  },
];

export function recalculateTimeline(scenes: ReelScene[]): ReelScene[] {
  let cursor = 0;
  return scenes.map((scene) => {
    const startTime = cursor;
    const endTime = cursor + scene.duration;
    cursor = endTime;
    return { ...scene, startTime, endTime };
  });
}

export function getTotalDuration(scenes: ReelScene[]): number {
  return scenes.reduce((sum, s) => sum + s.duration, 0);
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatPreciseTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  const whole = Math.floor(secs);
  const tenths = Math.floor((secs - whole) * 10);
  return `${mins}:${whole.toString().padStart(2, '0')}.${tenths}`;
}

export interface ActiveCaptionLine {
  words: string[];
  activeWordIndex: number;
  fullLine: string;
}

export function getActiveCaptionLine(
  voiceover: string,
  sceneProgress: number
): ActiveCaptionLine {
  const allWords = voiceover.trim().split(/\s+/).filter(Boolean);
  if (allWords.length === 0) {
    return { words: [], activeWordIndex: -1, fullLine: '' };
  }

  // Weight each word by character length + pause punctuation for natural spoken sync
  const weights = allWords.map((w) => {
    const base = Math.max(2, w.replace(/[^a-zA-Z0-9]/g, '').length);
    const pauseBoost = /[.!?—…]$/.test(w) ? 4.5 : /[,;:]$/.test(w) ? 2.2 : 0;
    return base + pauseBoost;
  });
  const totalWeight = weights.reduce((acc, v) => acc + v, 0);
  const targetWeight = Math.min(0.999, Math.max(0, sceneProgress)) * totalWeight;

  let running = 0;
  let globalActiveIdx = allWords.length - 1;
  for (let i = 0; i < weights.length; i++) {
    running += weights[i];
    if (running >= targetWeight) {
      globalActiveIdx = i;
      break;
    }
  }

  // Group into crisp 5-word Reel caption lines
  const wordsPerLine = 5;
  const lineIdx = Math.floor(globalActiveIdx / wordsPerLine);
  const start = lineIdx * wordsPerLine;
  const lineWords = allWords.slice(start, start + wordsPerLine);
  const activeWordIndex = globalActiveIdx - start;

  return {
    words: lineWords,
    activeWordIndex,
    fullLine: lineWords.join(' '),
  };
}

export function getActiveCaptionChunk(
  voiceover: string,
  sceneProgress: number
): string {
  return getActiveCaptionLine(voiceover, sceneProgress).fullLine;
}

export function buildProductionSheet(
  scenes: ReelScene[],
  brand: BrandSettings
): string {
  const total = getTotalDuration(scenes);
  const lines: string[] = [
    `SECTOR 6 & IMT KHARKHODA — INSTAGRAM REEL / YOUTUBE SHORTS PRODUCTION SHEET`,
    `Target Duration: ~${total}s (Normal-to-Fast Pace) | Format: 9:16 Vertical | Language: Hinglish`,
    `Contact: ${brand.phoneNumber} | Offer: ${brand.plotSizes}`,
    `================================================================================`,
    '',
  ];

  for (const scene of scenes) {
    lines.push(
      `[${formatTimecode(scene.startTime)} - ${formatTimecode(scene.endTime)}] ${scene.indexLabel}. ${scene.title.toUpperCase()} (${scene.subtitle})`
    );
    lines.push(`On-Screen Headline: ${scene.headline}`);
    lines.push(`Visual Direction:   ${scene.visualDirection}`);
    lines.push(`Voiceover (Hinglish):`);
    lines.push(`"${scene.voiceover}"`);
    lines.push('');
  }

  return lines.join('\n');
}

export function buildSocialCaption(brand: BrandSettings): string {
  return [
    `Delhi-NCR mein High-Growth Property: Sector 6, Kharkhoda!`,
    ``,
    `Deen Dayal Jan Awas Yojana (DDJAY) ke antargat premium residential plots, seedha KMP Expressway aur Delhi Highway NH-334B ki behtareen connectivity par sthit.`,
    ``,
    `- 2–3 KM Radius: International Schools, Colleges, Hospitals & Tehsil Office`,
    `- Bilkul Paas IMT Kharkhoda: 900-Acre Maruti Suzuki Mega Plant aa chuka hai`,
    `- 5 Lakh Cars/Year Manufacturing · 10,000+ Active Workers`,
    `- Behtareen Amenities ke saath apna plot aaj hi book karein (${brand.plotSizes})`,
    ``,
    `Site visit aur details ke liye abhi call karein: ${brand.phoneNumber}`,
    ``,
    `#Sector6Kharkhoda #IMTKharkhoda #DDJAYPlots #MarutiSuzukiKharkhoda #KMPExpressway #NH334B #DelhiNCRRealEstate #KharkhodaPlots #NCRInvestment`,
  ].join('\n');
}
