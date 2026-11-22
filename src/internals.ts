/**
 * Unstable Testify implementation APIs.
 *
 * No compatibility guarantee is made for this subpath.
 */
export {
  CatalogState,
  diffTestCatalogs,
  fingerprintTestCatalog,
} from './catalog-state.js';

export type {
  CatalogChangeSet,
} from './catalog-state.js';

export {
  PlanningEngine,
} from './planning-engine.js';

export type {
  PlanningEngineStats,
} from './planning-engine.js';

export {
  createExecutionPlan,
  createFileExecutionPlan,
  createSpecExecutionPlan,
  createSuiteExecutionPlan,
  partitionExecutionPlan,
  shardExecutionPlan,
} from './execution-plan.js';

export {
  summarizeExecutionResults,
} from './execution-result.js';

export {
  CatalogQuery,
} from './catalog-query-builder.js';

export {
  listCatalogFiles,
  listCatalogSuites,
  listCatalogTests,
} from './catalog-query.js';

export type {
  FileListRow,
  SuiteListRow,
  TestListRow,
} from './catalog-query.js';

export {
  createTestCatalogIndex,
  normalizeSearchText,
  searchIndexEntries,
} from './test-catalog-index.js';

export type {
  SearchIndexEntry,
  TestCatalogIndex,
} from './test-catalog-index.js';

export {
  findCatalogSpecs,
  findCatalogSuites,
  getSpecIdsForFiles,
  resolveTestSelector,
} from './test-selection.js';

export {
  embedClassSource,
  embedFunctionSource,
} from './embedded-source.js';
