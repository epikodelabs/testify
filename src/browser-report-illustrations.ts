import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ReportIllustration {
  src: string;
  caption: string;
}

export interface ReportIllustrations {
  passed: ReportIllustration[];
  failed: ReportIllustration[];
  empty: ReportIllustration[];
}

interface IllustrationDefinition {
  file: string;
  caption: string;
}

const ILLUSTRATION_DEFINITIONS: Record<keyof ReportIllustrations, readonly IllustrationDefinition[]> = {
  passed: [
    { file: 'sticker_04_high_five.png', caption: 'Up top! All green' },
    { file: 'sticker_05_finger_gun.png', caption: 'Nailed it' },
    { file: 'sticker_06_ok_hand.png', caption: "Chef's kiss" },
    { file: 'sticker_07_thumbs_up_front.png', caption: 'The thumb approves' },
    { file: 'sticker_09_shaka.png', caption: 'Hang loose, all green' },
    { file: 'sticker_10_thumbs_up_side.png', caption: 'Smooth approval' },
  ],
  failed: [
    { file: 'sticker_01_bug_pinch.png', caption: 'Gotcha, bug' },
    { file: 'sticker_02_thumbs_up_x.png', caption: 'Good vibes, bad tests' },
    { file: 'sticker_03_thinking.png', caption: 'Let me overthink this' },
    { file: 'sticker_08_confused_scratch.png', caption: '404: clue not found' },
  ],
  empty: [
    { file: 'sticker_03_thinking.png', caption: 'Where are the specs?' },
  ],
};

let cachedIllustrations: ReportIllustrations | null = null;

function loadIllustration(
  roots: readonly string[],
  fileName: string,
): string | null {
  for (const root of roots) {
    const filePath = path.join(root, fileName);
    if (!fs.existsSync(filePath)) continue;
    try {
      const base64 = fs.readFileSync(filePath).toString('base64');
      return `data:image/png;base64,${base64}`;
    } catch (error) {
      // Unreadable illustration file: try the next root, then fall back to emoji.
      continue;
    }
  }
  return null;
}

function loadGroup(
  roots: readonly string[],
  definitions: readonly IllustrationDefinition[],
): ReportIllustration[] {
  const illustrations: ReportIllustration[] = [];
  for (const definition of definitions) {
    const src = loadIllustration(roots, definition.file);
    if (!src) continue;
    illustrations.push({ src, caption: definition.caption });
  }
  return illustrations;
}

export function getReportIllustrations(): ReportIllustrations {
  if (cachedIllustrations) return cachedIllustrations;
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const roots = [
    path.resolve(process.cwd(), 'assets'),
    path.resolve(moduleDir, '../assets'),
    path.resolve(moduleDir, '../../assets'),
  ];
  cachedIllustrations = {
    passed: loadGroup(roots, ILLUSTRATION_DEFINITIONS.passed),
    failed: loadGroup(roots, ILLUSTRATION_DEFINITIONS.failed),
    empty: loadGroup(roots, ILLUSTRATION_DEFINITIONS.empty),
  };
  return cachedIllustrations;
}
