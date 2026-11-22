import {
  embedClassSource,
  embedFunctionSource,
} from './embedded-source.js';
import type {
  TestCatalog,
} from './test-catalog.js';
import type {
  TestSelector,
} from './test-selection.js';
import {
  createExecutionPlan,
  partitionExecutionPlan,
  shardExecutionPlan,
  createPlannedExecution,
  type ExecutionPlan,
  type ExecutionPlanOptions,
  type PlannedExecution,
} from './execution-plan.js';
import {
  CatalogState,
  type CatalogChangeSet,
} from './catalog-state.js';
import type {
  TestCatalogIndex,
} from './test-catalog-index.js';

export interface PlanningEngineStats {
  catalogVersion: number;
  cachedPlans: number;
  cacheHits: number;
  cacheMisses: number;
}

export class PlanningEngine {
  private readonly state:
    CatalogState;

  private readonly planCache =
    new Map<
      string,
      ExecutionPlan
    >();

  private cacheHitsValue = 0;
  private cacheMissesValue = 0;

  constructor(
    catalog: TestCatalog,
  ) {
    this.state =
      new CatalogState(
        catalog,
      );
  }

  get catalog(): TestCatalog {
    return this.state.catalog;
  }

  get index(): TestCatalogIndex {
    return this.state.index;
  }

  get version(): number {
    return this.state.version;
  }

  get changes():
    CatalogChangeSet {
    return this.state.changes;
  }

  update(
    catalog: TestCatalog,
  ): CatalogChangeSet {
    const changes =
      this.state.update(
        catalog,
      );

    if (changes.changed) {
      this.planCache.clear();
    }

    return changes;
  }

  plan(
    selector?: TestSelector,
    options:
      ExecutionPlanOptions = {},
  ): PlannedExecution {
    // A random plan without an explicit seed resolves a fresh seed each call.
    // Caching it would replay the first generated seed and defeat random
    // ordering, so only cacheable requests participate in the cache.
    const cacheable =
      !(options.random === true && !options.seed);

    const key =
      cacheable
        ? createPlanCacheKey(
            this.version,
            selector,
            options,
          )
        : undefined;

    if (key !== undefined) {
      const cached =
        this.planCache.get(key);

      if (cached) {
        this.cacheHitsValue++;

        return createPlannedExecution(
          cloneExecutionPlan(
            cached,
          ),
          this.catalog,
        );
      }
    }

    this.cacheMissesValue++;

    const plan =
      createExecutionPlan(
        this.catalog,
        selector,
        options,
      );

    plan.catalogVersion =
      this.version;

    if (key !== undefined) {
      this.planCache.set(
        key,
        cloneExecutionPlan(
          plan,
        ),
      );
    }

    return plan;
  }

  shard(
    plan: PlannedExecution,
    index: number,
    count: number,
  ): PlannedExecution;
  shard(
    plan: ExecutionPlan,
    index: number,
    count: number,
  ): ExecutionPlan;
  shard(
    plan: ExecutionPlan,
    index: number,
    count: number,
  ): ExecutionPlan {
    return shardExecutionPlan(
      plan,
      index,
      count,
    );
  }

  partition(
    plan: PlannedExecution,
    count: number,
  ): PlannedExecution[];
  partition(
    plan: ExecutionPlan,
    count: number,
  ): ExecutionPlan[];
  partition(
    plan: ExecutionPlan,
    count: number,
  ): ExecutionPlan[] {
    return partitionExecutionPlan(
      plan,
      count,
    );
  }

  invalidate(): void {
    this.planCache.clear();
  }

  stats():
    PlanningEngineStats {
    return {
      catalogVersion:
        this.version,
      cachedPlans:
        this.planCache.size,
      cacheHits:
        this.cacheHitsValue,
      cacheMisses:
        this.cacheMissesValue,
    };
  }
}

function createPlanCacheKey(
  version: number,
  selector: TestSelector | undefined,
  options: ExecutionPlanOptions,
): string {
  // A structured JSON tuple keeps components unambiguous: selector text such
  // as `x&suite:S1` can no longer collide with a combined selector object
  // when the old string delimiters were concatenated.
  return JSON.stringify([
    version,
    serializeSelector(
      selector,
    ),
    options.random ?? false,
    options.seed ?? null,
    options.stopOnFailure ?? false,
  ]);
}

function serializeSelector(
  selector:
    | TestSelector
    | undefined,
): unknown[] {
  if (selector === undefined) {
    return ['all'];
  }

  if (
    typeof selector === 'string'
  ) {
    return ['text', selector];
  }

  if (
    selector instanceof RegExp
  ) {
    return [
      'regexp',
      selector.source,
      selector.flags,
    ];
  }

  return [
    'combined',
    selector.spec
      ? serializeSelectorValue(selector.spec)
      : null,
    selector.suite
      ? serializeSelectorValue(selector.suite)
      : null,
    selector.file
      ? serializeSelectorValue(selector.file)
      : null,
  ];
}

function serializeSelectorValue(
  selector: string | RegExp,
): unknown[] {
  return typeof selector ===
    'string'
    ? ['string', selector]
    : ['regexp', selector.source, selector.flags];
}

function cloneExecutionPlan(
  plan: ExecutionPlan,
): ExecutionPlan {
  return {
    ...plan,
    specIds: [
      ...plan.specIds,
    ],
    source: {
      ...plan.source,
    },
    shard:
      plan.shard
        ? { ...plan.shard }
        : undefined,
  };
}

export function getEmbeddedPlanningEngineSource():
  string {
  return [
    embedFunctionSource(
      createPlanCacheKey,
    ),
    embedFunctionSource(
      serializeSelector,
    ),
    embedFunctionSource(
      serializeSelectorValue,
    ),
    embedFunctionSource(
      cloneExecutionPlan,
    ),
    embedClassSource(
      'PlanningEngine',
      PlanningEngine,
    ),
  ].join('\n\n');
}
