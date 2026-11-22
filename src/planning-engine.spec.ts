import {
  PlanningEngine,
} from './planning-engine';
import type {
  TestCatalog,
} from './test-catalog';

describe('PlanningEngine', () => {
  const catalog: TestCatalog = {
    suites: [
      {
        id: 'suite1',
        description: 'Forms',
        fullName: 'Forms',
      },
    ],
    specs: [
      {
        id: 'spec1',
        description: 'one',
        fullName: 'Forms one',
        suiteId: 'suite1',
        file: 'forms.spec.mjs',
      },
      {
        id: 'spec2',
        description: 'two',
        fullName: 'Forms two',
        suiteId: 'suite1',
        file: 'forms.spec.mjs',
      },
      {
        id: 'spec3',
        description: 'three',
        fullName: 'Forms three',
        suiteId: 'suite1',
        file: 'forms.spec.mjs',
      },
    ],
  };

  it('caches equivalent plans within a catalog revision', () => {
    const planner =
      new PlanningEngine(
        catalog,
      );

    planner.plan({
      suite: 'suite1',
    });

    planner.plan({
      suite: 'suite1',
    });

    expect(
      planner.stats(),
    ).toEqual({
      catalogVersion: 1,
      cachedPlans: 1,
      cacheHits: 1,
      cacheMisses: 1,
    });
  });

  it('invalidates plans only when catalog content changes', () => {
    const planner =
      new PlanningEngine(
        catalog,
      );

    planner.plan();

    planner.update({
      ...catalog,
      suites:
        catalog.suites.map(
          (suite) => ({
            ...suite,
          }),
        ),
      specs:
        catalog.specs.map(
          (spec) => ({
            ...spec,
          }),
        ),
    });

    expect(
      planner.stats()
        .cachedPlans,
    ).toBe(1);

    planner.update({
      ...catalog,
      specs:
        catalog.specs.slice(
          0,
          2,
        ),
    });

    expect(
      planner.stats()
        .cachedPlans,
    ).toBe(0);

    expect(
      planner.version,
    ).toBe(2);
  });

  it('partitions a plan without overlap', () => {
    const planner =
      new PlanningEngine(
        catalog,
      );

    const partitions =
      planner.partition(
        planner.plan(),
        2,
      );

    expect(
      partitions[0]
        .specIds,
    ).toEqual([
      'spec1',
      'spec3',
    ]);

    expect(
      partitions[1]
        .specIds,
    ).toEqual([
      'spec2',
    ]);
  });

  it('keeps combined selector cache keys distinct', () => {
    const catalog: TestCatalog = {
      suites: [
        { id: 'suite1', description: 'Forms', fullName: 'Forms' },
      ],
      specs: [
        { id: 'spec1', description: 'one', fullName: 'Forms one', suiteId: 'suite1', file: 'a.spec.mjs' },
        { id: 'spec2', description: 'two', fullName: 'Forms two', suiteId: 'suite1', file: 'b.spec.mjs' },
      ],
    };
    const engine = new PlanningEngine(catalog);

    expect(engine.plan({ suite: 'Forms', file: 'a.spec.ts' }).specIds).toEqual(['spec1']);
    expect(engine.plan({ suite: 'Forms', file: 'b.spec.ts' }).specIds).toEqual(['spec2']);
  });

  it('does not collide selectors that contain cache delimiters', () => {
    const delimiterCatalog: TestCatalog = {
      suites: [
        { id: 'suite1', description: 'S1', fullName: 'S1' },
      ],
      specs: [
        { id: 'x', description: 'x', fullName: 'x', suiteId: 'suite1', file: 'x.spec.mjs' },
      ],
    };

    const textFirst = new PlanningEngine(delimiterCatalog);
    expect(textFirst.plan({ spec: 'x&suite:S1' }).specIds).toEqual([]);
    expect(textFirst.plan({ spec: 'x', suite: 'S1' }).specIds).toEqual(['x']);

    const combinedFirst = new PlanningEngine(delimiterCatalog);
    expect(combinedFirst.plan({ spec: 'x', suite: 'S1' }).specIds).toEqual(['x']);
    expect(combinedFirst.plan({ spec: 'x&suite:S1' }).specIds).toEqual([]);
  });

  it('keeps regular expressions with different flags in distinct cache entries', () => {
    const flagCatalog: TestCatalog = {
      suites: [],
      specs: [
        { id: 'upper', description: 'UPPER', fullName: 'UPPER', file: 'upper.spec.mjs' },
        { id: 'lower', description: 'lower', fullName: 'lower', file: 'lower.spec.mjs' },
      ],
    };
    const engine = new PlanningEngine(flagCatalog);

    engine.plan({ spec: /upper/ });
    engine.plan({ spec: /upper/i });

    expect(engine.stats()).toEqual({
      catalogVersion: 1,
      cachedPlans: 2,
      cacheHits: 0,
      cacheMisses: 2,
    });
  });

  it('does not cache random plans that lack an explicit seed', () => {
    const engine = new PlanningEngine(catalog);
    spyOn(Math, 'random').and.returnValues(0.123456789, 0.987654321);

    const first = engine.plan(undefined, { random: true });
    const second = engine.plan(undefined, { random: true });

    expect(first.seed).toBeDefined();
    expect(second.seed).toBeDefined();
    expect(second.seed).not.toBe(first.seed);
    expect(engine.stats()).toEqual({
      catalogVersion: 1,
      cachedPlans: 0,
      cacheHits: 0,
      cacheMisses: 2,
    });
  });

  it('caches random plans that carry an explicit seed', () => {
    const engine = new PlanningEngine(catalog);

    const first = engine.plan(undefined, { random: true, seed: 42 });
    const second = engine.plan(undefined, { random: true, seed: 42 });

    expect(first.seed).toBe(42);
    expect(second.seed).toBe(42);
    expect(engine.stats()).toEqual({
      catalogVersion: 1,
      cachedPlans: 1,
      cacheHits: 1,
      cacheMisses: 1,
    });
  });

});

describe('PlanningEngine programmable plans', () => {
  const catalog = {
    suites: [],
    specs: [
      {
        id: 'spec1',
        description: 'one',
        fullName: 'one',
        file: 'one.spec.ts',
      },
      {
        id: 'spec2',
        description: 'two',
        fullName: 'two',
        file: 'two.spec.ts',
      },
    ],
  };

  it('returns programmable plans on cache hits', () => {
    const planner =
      new PlanningEngine(catalog);

    planner.plan();

    const cached =
      planner.plan();

    expect(
      cached.tests().map(
        (test) => test.id,
      ),
    ).toEqual([
      'spec1',
      'spec2',
    ]);

    expect(
      cached.filter(
        (test) =>
          test.id === 'spec2',
      ).specIds,
    ).toEqual([
      'spec2',
    ]);
  });

  it('preserves plan operations through sharding and partitioning', () => {
    const planner =
      new PlanningEngine(catalog);
    const plan =
      planner.plan();

    const shard =
      planner.shard(
        plan,
        0,
        2,
      );

    expect(
      shard.tests().map(
        (test) => test.id,
      ),
    ).toEqual([
      'spec1',
    ]);

    const partitions =
      planner.partition(
        plan,
        2,
      );

    expect(
      partitions[1]
        .slice(0, 1)
        .specIds,
    ).toEqual([
      'spec2',
    ]);
  });

  it('keeps combined selector cache keys distinct', () => {
    const catalog: TestCatalog = {
      suites: [
        { id: 'suite1', description: 'Forms', fullName: 'Forms' },
      ],
      specs: [
        { id: 'spec1', description: 'one', fullName: 'Forms one', suiteId: 'suite1', file: 'a.spec.mjs' },
        { id: 'spec2', description: 'two', fullName: 'Forms two', suiteId: 'suite1', file: 'b.spec.mjs' },
      ],
    };
    const engine = new PlanningEngine(catalog);

    expect(engine.plan({ suite: 'Forms', file: 'a.spec.ts' }).specIds).toEqual(['spec1']);
    expect(engine.plan({ suite: 'Forms', file: 'b.spec.ts' }).specIds).toEqual(['spec2']);
  });

});
