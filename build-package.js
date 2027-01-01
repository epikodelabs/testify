import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const buildFilePath =
  fileURLToPath(
    import.meta.url,
  );

const buildDirectory =
  path.dirname(
    buildFilePath,
  );

const mainPackage =
  JSON.parse(
    fs.readFileSync(
      path.join(
        buildDirectory,
        'package.json',
      ),
      'utf8',
    ),
  );

const distRoot =
  path.join(
    buildDirectory,
    'dist/testify',
  );

function ensureDir(
  dirPath,
) {
  fs.mkdirSync(
    dirPath,
    { recursive: true },
  );
}

function copyFile(
  from,
  to,
) {
  ensureDir(
    path.dirname(to),
  );

  fs.copyFileSync(
    from,
    to,
  );
}

const distPackage = {
  name:
    mainPackage.name,
  version:
    mainPackage.version,
  description:
    mainPackage.description,
  type:
    'module',
  types:
    mainPackage.types,
  exports:
    mainPackage.exports,
  bin:
    mainPackage.bin,
  files: [
    'README.md',
    'CHANGELOG.md',
    'LICENSE',
    'package.json',
    'assets/',
    'bin/',
    'lib/',
  ],
  repository:
    mainPackage.repository,
  bugs:
    mainPackage.bugs,
  homepage:
    mainPackage.homepage,
  keywords:
    mainPackage.keywords ?? [],
  author:
    mainPackage.author,
  license:
    mainPackage.license,
  engines:
    mainPackage.engines,
  dependencies:
    mainPackage.dependencies ?? {},
  peerDependencies:
    mainPackage.peerDependencies ?? {},
  publishConfig:
    mainPackage.publishConfig,
  testifySetup: {
    jasmineTypesVersion:
      mainPackage.devDependencies?.[
        '@types/jasmine'
      ],
  },
};

ensureDir(
  distRoot,
);

fs.writeFileSync(
  path.join(
    distRoot,
    'package.json',
  ),
  JSON.stringify(
    distPackage,
    null,
    2,
  ) + '\n',
);

for (const assetFile of [
  'favicon.ico',
  'sticker_01_bug_pinch.png',
  'sticker_02_thumbs_up_x.png',
  'sticker_03_thinking.png',
  'sticker_04_high_five.png',
  'sticker_05_finger_gun.png',
  'sticker_06_ok_hand.png',
  'sticker_07_thumbs_up_front.png',
  'sticker_08_confused_scratch.png',
  'sticker_09_shaka.png',
  'sticker_10_thumbs_up_side.png',
]) {
  copyFile(
    path.join(
      buildDirectory,
      'assets',
      assetFile,
    ),
    path.join(
      distRoot,
      'assets',
      assetFile,
    ),
  );
}

for (const file of ['README.md', 'CHANGELOG.md', 'LICENSE']) {
  copyFile(
    path.join(
      buildDirectory,
      file,
    ),
    path.join(
      distRoot,
      file,
    ),
  );
}
