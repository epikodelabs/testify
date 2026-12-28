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

copyFile(
  path.join(
    buildDirectory,
    'assets/favicon.ico',
  ),
  path.join(
    distRoot,
    'assets/favicon.ico',
  ),
);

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
