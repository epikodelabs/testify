import fs from 'node:fs';
import path from 'node:path';
import JSONCleaner from './json-cleaner';
import { JasmineCLIMessages } from './log-messages';
import { logger } from './logger';
import { EXIT_CODES } from './exit-codes';
import { norm } from './utils';

export type VsCodeLaunchFlavor = 'testify' | 'jasmine';

export const vscodeLaunchConfigName = 'Debug current spec (testify)';
export const jasmineVsCodeLaunchConfigName = 'Debug current spec (jasmine)';

function launchConfigName(flavor: VsCodeLaunchFlavor): string {
  return flavor === 'jasmine'
    ? jasmineVsCodeLaunchConfigName
    : vscodeLaunchConfigName;
}

function getRuntimeEnv(): NodeJS.ProcessEnv {
  const runtimeProcess = (globalThis as any).process as NodeJS.Process | undefined;
  return runtimeProcess?.env ?? {};
}

function isRunningInVsCode(): boolean {
  const env = getRuntimeEnv();
  return (
    env.TERM_PROGRAM === 'vscode' ||
    typeof env.VSCODE_PID === 'string' ||
    typeof env.VSCODE_CWD === 'string' ||
    typeof env.VSCODE_INSPECTOR_OPTIONS === 'string'
  );
}

function getDefaultVsCodeLaunchConfiguration(
  flavor: VsCodeLaunchFlavor,
): Record<string, unknown> {
  const jasmine = flavor === 'jasmine';
  return {
    type: 'node',
    request: 'launch',
    name: launchConfigName(flavor),
    runtimeExecutable: 'node',
    runtimeArgs: ['--enable-source-maps'],
    program:
      '${workspaceFolder}/node_modules/@epikodelabs/testify/bin/' +
      (jasmine ? 'jasmine' : 'testify'),
    args: jasmine
      ? ['--spec', '${file}']
      : ['--browser', 'node', '--file', '${file}'],
    cwd: '${workspaceFolder}',
    console: 'integratedTerminal',
    skipFiles: ['<node_internals>/**'],
  };
}

function matchesSingleSpecConfig(
  candidate: any,
  flavor: VsCodeLaunchFlavor,
): boolean {
  if (!candidate || typeof candidate !== 'object') return false;
  if (candidate.name === launchConfigName(flavor)) return true;

  const program =
    typeof candidate.program === 'string'
      ? candidate.program.replace(/\\/g, '/')
      : '';
  const args = Array.isArray(candidate.args) ? candidate.args : [];
  const jasmineEntry =
    program.endsWith('/bin/jasmine') && args.includes('--spec');

  if (flavor === 'jasmine') return jasmineEntry;

  // `testify init` also migrates legacy jasmine single-spec entries.
  const testifyEntry =
    program.endsWith('/bin/testify') && args.includes('--file');
  return jasmineEntry || testifyEntry;
}

function writeVsCodeLaunchConfig(
  cwd: string,
  flavor: VsCodeLaunchFlavor,
): void {
  const vscodeDir = norm(path.resolve(cwd, '.vscode'));
  const launchJsonPath = norm(path.join(vscodeDir, 'launch.json'));
  const config = getDefaultVsCodeLaunchConfiguration(flavor);

  fs.mkdirSync(vscodeDir, { recursive: true });

  if (!fs.existsSync(launchJsonPath)) {
    const launchJson = { version: '0.2.0', configurations: [config] };
    fs.writeFileSync(launchJsonPath, `${JSON.stringify(launchJson, null, 2)}\n`);
    logger.println(JasmineCLIMessages.createdVsCodeLaunchConfig());
    logger.println(JasmineCLIMessages.addedVsCodeConfiguration(launchConfigName(flavor)));
    return;
  }

  const raw = fs.readFileSync(launchJsonPath, 'utf-8');
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    logger.error(`${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    try {
      parsed = new JSONCleaner().parse(raw);
    } catch (error) {
      logger.error(JasmineCLIMessages.failedToParseVsCodeConfig(launchJsonPath));
      logger.error(String(error));
      logger.println('');
      logger.println(JasmineCLIMessages.addConfigManually());
      logger.println(`${JSON.stringify(getDefaultVsCodeLaunchConfiguration(flavor), null, 2)}`);
      process.exit(EXIT_CODES.CONFIG_ERROR);
    }
  }

  if (!parsed || typeof parsed !== 'object') parsed = {};
  if (!Array.isArray(parsed.configurations)) parsed.configurations = [];

  const existingIndex = parsed.configurations.findIndex((c: any) =>
    matchesSingleSpecConfig(c, flavor),
  );

  parsed.version ??= '0.2.0';

  if (existingIndex !== -1) {
    parsed.configurations[existingIndex] = config;
    fs.writeFileSync(launchJsonPath, `${JSON.stringify(parsed, null, 2)}\n`);
    logger.println(JasmineCLIMessages.updatedVsCodeLaunchConfig());
    return;
  }

  parsed.configurations.unshift(config);
  fs.writeFileSync(launchJsonPath, `${JSON.stringify(parsed, null, 2)}\n`);
  logger.println(JasmineCLIMessages.updatedVsCodeLaunchConfig());
  logger.println(JasmineCLIMessages.addedVsCodeConfiguration(launchConfigName(flavor)));
}

/**
 * Creates or updates `.vscode/launch.json` with the current single-spec debug
 * configuration. The testify flavor runs the current file through the Testify
 * CLI in Node mode and also migrates legacy jasmine entries. The jasmine
 * flavor keeps the standalone jasmine CLI's `--spec` configuration. Unrelated
 * configurations are preserved in both cases.
 */
export function configureVsCodeLaunchConfig(
  cwd: string,
  flavor: VsCodeLaunchFlavor = 'testify',
): void {
  writeVsCodeLaunchConfig(cwd, flavor);

  if (!isRunningInVsCode()) {
    logger.println('VS Code was not detected, but .vscode/launch.json was configured successfully.');
  }
}
