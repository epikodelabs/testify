import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FileDiscoveryService,
} from './file-discovery-service';
import { logger } from './logger';

describe('FileDiscoveryService', () => {
  function createConfig(
    root: string,
    browser: string,
  ) {
    return {
      srcDirs: [
        path.join(root, 'src'),
      ],
      testDirs: [
        path.join(root, 'tests'),
      ],
      exclude: [],
      outDir: path.join(root, 'dist'),
      browser,
      preserveOutputs: false,
    } as any;
  }

  it('discovers the same files from absolute and relative directories', async () => {
    const root = fs.mkdtempSync(path.join(process.cwd(), '.testify-discovery-'));

    try {
      fs.mkdirSync(path.join(root, 'src'));
      fs.mkdirSync(path.join(root, 'tests'));
      fs.writeFileSync(path.join(root, 'src', 'entry.ts'), 'export {};\n');
      fs.writeFileSync(path.join(root, 'tests', 'entry.spec.ts'), 'export {};\n');

      const absolute = new FileDiscoveryService(createConfig(root, 'node'));
      const relative = new FileDiscoveryService(
        createConfig(path.relative(process.cwd(), root), 'node'),
      );

      const result = await absolute.discoverAllSources();
      expect(result.srcFiles.map(file => path.basename(file))).toEqual(['entry.ts']);
      expect(result.specFiles.map(file => path.basename(file))).toEqual(['entry.spec.ts']);
      expect(await relative.discoverAllSources()).toEqual(result);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('discovers .test files as specs and excludes them from sources', async () => {
    const root = fs.mkdtempSync(path.join(process.cwd(), '.testify-discovery-'));

    try {
      fs.mkdirSync(path.join(root, 'src'));
      fs.mkdirSync(path.join(root, 'tests'));
      fs.writeFileSync(path.join(root, 'src', 'entry.ts'), 'export {};\n');
      fs.writeFileSync(path.join(root, 'src', 'colocated.test.ts'), 'export {};\n');
      fs.writeFileSync(path.join(root, 'tests', 'entry.test.ts'), 'export {};\n');
      fs.writeFileSync(path.join(root, 'tests', 'entry.spec.ts'), 'export {};\n');

      const service = new FileDiscoveryService(createConfig(root, 'node'));
      const result = await service.discoverAllSources();

      expect(result.srcFiles.map(file => path.basename(file))).toEqual(['entry.ts']);
      expect(result.specFiles.map(file => path.basename(file)).sort((a, b) => a.localeCompare(b))).toEqual([
        'entry.spec.ts',
        'entry.test.ts',
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('skips Node-only specs in browser mode', async () => {
    const root =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-discovery-',
        ),
      );

    try {
      fs.mkdirSync(
        path.join(root, 'src'),
        { recursive: true },
      );
      fs.mkdirSync(
        path.join(root, 'tests'),
        { recursive: true },
      );

      fs.writeFileSync(
        path.join(root, 'src', 'browser.ts'),
        [
          "// import 'node:fs';",
          "import type { Stats } from 'node:fs';",
          'export const snippet = "import \'node:fs\'";',
          'export const pattern = /process.pid/;',
          'export const answer = 42;',
        ].join('\n'),
      );
      fs.writeFileSync(
        path.join(root, 'src', 'node-helper.ts'),
        "import fs from 'fs';\nexport const nodeFs = fs;\n",
      );
      fs.writeFileSync(
        path.join(root, 'src', 'node-global-helper.ts'),
        'export const pid = process.pid;\n',
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'browser.spec.ts'),
        "import { answer } from '../src/browser';\nvoid answer;\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'node-only.spec.ts'),
        "import fs from 'fs';\nvoid fs;\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'transitive-node.spec.ts'),
        "import { nodeFs } from '../src/node-helper';\nvoid nodeFs;\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'process-global.spec.ts'),
        'void process.pid;\n',
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'template-global.spec.ts'),
        'void `pid=${process.pid}`;\n',
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'transitive-process.spec.ts'),
        "import { pid } from '../src/node-global-helper';\nvoid pid;\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'env-marked-node.spec.ts'),
        "import { ndescribe } from '../src/env.spec';\nndescribe('node only', () => { void process.pid; });\n",
      );

      const service =
        new FileDiscoveryService(
          createConfig(
            root,
            'chrome',
          ),
        );

      const result =
        await service.discoverSources();

      expect(
        result.specFiles.map(
          (file) =>
            path.basename(file),
        ).sort((a, b) => a.localeCompare(b)),
      ).toEqual([
        'browser.spec.ts',
        'env-marked-node.spec.ts',
      ]);

      expect(
        result.srcFiles.map(
          (file) =>
            path.basename(file),
        ).sort((a, b) => a.localeCompare(b)),
      ).toEqual([
        'browser.ts',
      ]);
    } finally {
      fs.rmSync(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });

  it('keeps Node-only specs in Node mode', async () => {
    const root =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-discovery-',
        ),
      );

    try {
      fs.mkdirSync(
        path.join(root, 'tests'),
        { recursive: true },
      );

      fs.writeFileSync(
        path.join(root, 'tests', 'browser.spec.ts'),
        "describe('browser', () => undefined);\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'node-only.spec.ts'),
        "import path from 'path';\nvoid path;\n",
      );

      const service =
        new FileDiscoveryService(
          createConfig(
            root,
            'node',
          ),
        );

      const result =
        await service.discoverSources();

      expect(
        result.specFiles.map(
          (file) =>
            path.basename(file),
        ).sort((a, b) => a.localeCompare(b)),
      ).toEqual([
        'browser.spec.ts',
        'node-only.spec.ts',
      ]);
    } finally {
      fs.rmSync(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });

  it('does not log errors for extensionless local imports that resolve to TypeScript files', async () => {
    const root =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-discovery-',
        ),
      );

    const errorSpy =
      spyOn(
        logger,
        'error',
      );

    try {
      fs.mkdirSync(
        path.join(root, 'src'),
        { recursive: true },
      );
      fs.mkdirSync(
        path.join(root, 'tests'),
        { recursive: true },
      );

      fs.writeFileSync(
        path.join(root, 'src', 'dep.ts'),
        'export const value = 1;\n',
      );
      fs.writeFileSync(
        path.join(root, 'src', 'entry.ts'),
        "export * from './dep';\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'entry.spec.ts'),
        "import { value } from '../src/entry';\nvoid value;\n",
      );

      const service =
        new FileDiscoveryService(
          createConfig(
            root,
            'chrome',
          ),
        );

      const result =
        await service.discoverSources();

      expect(
        result.srcFiles.map(
          (file) =>
            path.basename(file),
        ).sort((a, b) => a.localeCompare(b)),
      ).toEqual([
        'dep.ts',
        'entry.ts',
      ]);

      expect(
        result.specFiles.map(
          (file) =>
            path.basename(file),
        ),
      ).toEqual([
        'entry.spec.ts',
      ]);

      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });

  it('does not try to read a directory when a local import resolves through index.ts', async () => {
    const root =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-discovery-',
        ),
      );

    const errorSpy =
      spyOn(
        logger,
        'error',
      );

    try {
      fs.mkdirSync(
        path.join(root, 'src', 'nested'),
        { recursive: true },
      );
      fs.mkdirSync(
        path.join(root, 'tests'),
        { recursive: true },
      );

      fs.writeFileSync(
        path.join(root, 'src', 'nested', 'index.ts'),
        'export const value = 1;\n',
      );
      fs.writeFileSync(
        path.join(root, 'src', 'entry.ts'),
        "export * from './nested';\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'entry.spec.ts'),
        "import { value } from '../src/entry';\nvoid value;\n",
      );

      const service =
        new FileDiscoveryService(
          createConfig(
            root,
            'chrome',
          ),
        );

      const result =
        await service.discoverSources();

      expect(
        result.srcFiles.map(
          (file) =>
            path.basename(file),
        ).sort((a, b) => a.localeCompare(b)),
      ).toEqual([
        'entry.ts',
        'index.ts',
      ]);

      expect(
        result.specFiles.map(
          (file) =>
            path.basename(file),
        ),
      ).toEqual([
        'entry.spec.ts',
      ]);

      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });

  it('resolves import cycles to the order-independent compatibility verdict', async () => {
    const root =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-discovery-cycle-',
        ),
      );

    try {
      fs.mkdirSync(
        path.join(root, 'src'),
        { recursive: true },
      );
      fs.mkdirSync(
        path.join(root, 'tests'),
        { recursive: true },
      );

      // cycle-a is incompatible through its own import; cycle-b only via the
      // cycle back to cycle-a. The first optimistic pass may assume cycle-b
      // is compatible; the refinement passes must correct it.
      fs.writeFileSync(
        path.join(root, 'src', 'cycle-a.ts'),
        "import { b } from './cycle-b';\nimport { nodeFs } from './node-only';\nexport const a = { b, nodeFs };\n",
      );
      fs.writeFileSync(
        path.join(root, 'src', 'cycle-b.ts'),
        "import { a } from './cycle-a';\nexport const b = a;\n",
      );
      fs.writeFileSync(
        path.join(root, 'src', 'node-only.ts'),
        "import fs from 'fs';\nexport const nodeFs = fs;\n",
      );
      // A clean cycle must survive the pessimistic corrections.
      fs.writeFileSync(
        path.join(root, 'src', 'ok-a.ts'),
        "import { okB } from './ok-b';\nexport const okA = okB;\n",
      );
      fs.writeFileSync(
        path.join(root, 'src', 'ok-b.ts'),
        "import { okA } from './ok-a';\nexport const okB = okA;\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'cycle.spec.ts'),
        "import { b } from '../src/cycle-b';\nvoid b;\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'ok-cycle.spec.ts'),
        "import { okA } from '../src/ok-a';\nvoid okA;\n",
      );

      const service =
        new FileDiscoveryService(
          createConfig(
            root,
            'chrome',
          ),
        );

      const result =
        await service.discoverSources();

      expect(
        result.specFiles.map(
          (file) =>
            path.basename(file),
        ),
      ).toEqual([
        'ok-cycle.spec.ts',
      ]);

      expect(
        result.srcFiles.map(
          (file) =>
            path.basename(file),
        ).sort((a, b) => a.localeCompare(b)),
      ).toEqual([
        'ok-a.ts',
        'ok-b.ts',
      ]);
    } finally {
      fs.rmSync(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });

  it('reports browser exclusions as a summary without per-file details', async () => {
    const root =
      fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          'testify-discovery-report-',
        ),
      );

    try {
      fs.mkdirSync(
        path.join(root, 'src'),
        { recursive: true },
      );
      fs.mkdirSync(
        path.join(root, 'tests'),
        { recursive: true },
      );

      fs.writeFileSync(
        path.join(root, 'src', 'node-only.ts'),
        "import fs from 'fs';\nexport const nodeFs = fs;\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'uses-node.spec.ts'),
        "import { nodeFs } from '../src/node-only';\nvoid nodeFs;\n",
      );
      fs.writeFileSync(
        path.join(root, 'tests', 'browser.spec.ts'),
        'void describe;\n',
      );

      const warnSpy =
        spyOn(logger, 'warn');

      const service =
        new FileDiscoveryService(
          createConfig(
            root,
            'chrome',
          ),
        );

      await service.discoverSources();

      expect(warnSpy).toHaveBeenCalledWith(
        jasmine.stringContaining(
          'excluded 1 spec file(s) and 1 source file(s)',
        ),
      );
      expect(warnSpy).toHaveBeenCalledWith(
        jasmine.stringContaining(
          'via Node-only imports',
        ),
      );
      const warning = String(warnSpy.calls.mostRecent().args[0]);
      expect(warning).not.toContain('uses-node.spec.ts');
      expect(warning).not.toContain('(imports "fs")');
    } finally {
      fs.rmSync(
        root,
        {
          recursive: true,
          force: true,
        },
      );
    }
  });

  it('reuses parsed browser inspections across runs until file content changes', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'testify-discovery-cache-'));
    try {
      fs.mkdirSync(path.join(root, 'src'), { recursive: true });
      fs.mkdirSync(path.join(root, 'tests'), { recursive: true });
      const sourceFile = path.join(root, 'src', 'value.ts');
      const specFile = path.join(root, 'tests', 'value.spec.ts');
      fs.writeFileSync(sourceFile, 'export const value = 1;\n');
      fs.writeFileSync(
        specFile,
        "import { value } from '../src/value';\ndescribe('value', () => { void value; });\n",
      );
      const config = createConfig(root, 'chrome');

      const first = new FileDiscoveryService(config);
      const firstResult = await first.discoverSources();
      expect(firstResult.specFiles.map((file) => path.basename(file))).toEqual(['value.spec.ts']);
      expect(firstResult.srcFiles.map((file) => path.basename(file))).toEqual(['value.ts']);
      expect(fs.existsSync(path.join(root, 'dist', '.testify-dependency-cache.json'))).toBeTrue();

      const second = new FileDiscoveryService(config);
      const inspectSpy = spyOn(second as any, 'inspectBrowserSource').and.callThrough();
      const secondResult = await second.discoverSources();
      expect(secondResult).toEqual(firstResult);
      expect(inspectSpy).not.toHaveBeenCalled();

      fs.writeFileSync(specFile, "import fs from 'fs';\nvoid fs;\n");
      const third = new FileDiscoveryService(config);
      const thirdResult = await third.discoverSources();
      expect(thirdResult.specFiles).toEqual([]);
      expect(thirdResult.srcFiles.map((file) => path.basename(file))).toEqual(['value.ts']);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

});
