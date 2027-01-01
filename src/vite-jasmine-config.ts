import type { TestSelector } from './test-selection';
import type { InlineConfig } from "vite";
import type { RolldownOptions, WarningHandlerWithDefault } from "rolldown";

export interface ImportEntry {
  name: string;
  path: string;
}

export interface ViteJasmineConfig {
  srcDirs: string[];
  testDirs: string[];
  exclude: string[];
  outDir: string;
  lockFilePath?: string;

  browser?: string;
  port?: number;
  coverage?: boolean;
  headless?: boolean;
  watch?: boolean;
  suppressConsoleLogs?: boolean;
  preserveOutputs: boolean;
  noCache?: boolean;
  ansi?: boolean;
  selector?: TestSelector;
  fileFilter?: string;
  
  tsconfig?: string;
  viteConfig?: InlineConfig;
  viteBuildOptions?: {
    target?: string;
    sourcemap?: boolean;
    minify?: boolean;
    preserveModules?: boolean;
    preserveModulesRoot?: string;
  };
  jasmineConfig?: {
    env?: { 
      stopSpecOnExpectationFailure?: boolean; 
      random?: boolean; 
      seed?: number;
      timeout?: number; 
    };
  };
  htmlOptions?: {
    title?: string;
    preludeModules?: string[];
  };
  angularOptions?: {
    enableJitCompiler?: boolean;
  };
  project?: string;
}

// Type-safe Rollup options with onwarn handler
export interface TypedRollupOptions extends Partial<RolldownOptions> {
  onwarn?: WarningHandlerWithDefault;
}
