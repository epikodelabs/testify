export function getBrowserHmrClientScript(): string {
  return `
// HMR Client Runtime
window.HMRClient = (function() {
  const moduleRegistry = new Map();
  let messageQueue = Promise.resolve();
  let updateVersion = 0;

  function enqueueMessage(message) {
    const task = messageQueue.then(() => handleMessage(message));
    messageQueue = task.catch(() => {
      // The caller reports the rejection. Keep later messages runnable.
    });
    return task;
  }

  function reportWatchStatus(state, message) {
    if (typeof window.__testifyWatchStatus === 'function') {
      window.__testifyWatchStatus(state, message);
    }
  }

  function specFileLabel(count) {
    return count + ' spec ' + (count === 1 ? 'file' : 'files');
  }

  function normalizeHmrPath(filePath) {
    if (
      typeof normalizeTestifyFilePath === 'function'
    ) {
      return normalizeTestifyFilePath(
        filePath,
      );
    }

    return String(filePath)
      .replace(/\\\\/g, '/')
      .replace(/\\/+/g, '/')
      .replace(/^\\/+/, '');
  }

  function getEnv() {
    return window.jasmine?.getEnv?.();
  }

  function detachFilePathSuites(filePath) {
    const normalizedFilePath =
      normalizeHmrPath(filePath);

    const env = getEnv();
    if (!env) return;

    const topSuite = env.topSuite();
    if (!topSuite) return;

    const catalog =
      window.jasmine?.getCatalog?.() ??
      createTestCatalogFromJasmineEnv(env);

    const specIds = new Set(
      catalog.specs
        .filter(
          (spec) =>
            normalizeHmrPath(
              spec.file ?? '',
            ) === normalizedFilePath,
        )
        .map(spec => spec.id)
    );

    const suiteIds = new Set(
      catalog.suites
        .filter(
          (suite) =>
            normalizeHmrPath(
              suite.file ?? '',
            ) === normalizedFilePath,
        )
        .map(suite => suite.id)
    );

    function cleanSuite(suite) {
      if (!suite || !Array.isArray(suite.children)) return;

      const keep = [];

      for (const child of suite.children) {
        if (!child) continue;

        if (suiteIds.has(child.id) || specIds.has(child.id)) {
          continue;
        }

        if (Array.isArray(child.children)) {
          cleanSuite(child);
        }

        keep.push(child);
      }

      if (suite.removeChildren && suite.addChild) {
        suite.removeChildren();
        keep.forEach(item => suite.addChild(item));
      } else {
        suite.children = keep;
      }

      if (Array.isArray(suite.specs)) {
        suite.specs = suite.specs.filter(
          spec => !specIds.has(spec.id)
        );
      }
    }

    cleanSuite(topSuite);
    if (specIds.size > 0 || suiteIds.size > 0) {
      console.log(
        \`🧹 Detached catalog entries for file: \${normalizedFilePath}\`
      );
    }
  }

  async function hotUpdateSpec(filePath) {
    const normalizedFilePath =
      normalizeHmrPath(filePath);

    detachFilePathSuites(filePath);

    const module =
      await withTestifyRegistrationScope(
        normalizedFilePath,
        () =>
          import(
            '/' +
            normalizedFilePath +
            \`?t=\${Date.now()}-\${++updateVersion}\`
          ),
      );

    moduleRegistry.set(
      normalizedFilePath,
      module,
    );

    return module;
  }

  async function handleMessage(message) {
    if (message.type === 'hmr:connected') {
      console.log('🔥 HMR enabled on server');
      reportWatchStatus('loading', 'Loading specs...');
      if (window.loadSpecs) {
        await window.loadSpecs(message.specFiles);
      }
      const specFiles = Array.isArray(message.specFiles) ? message.specFiles : [];
      reportWatchStatus(
        'ready',
        specFiles.length > 0
          ? 'Watching for changes · ' + specFileLabel(specFiles.length) + ' loaded'
          : 'Watching for changes'
      );
      return;
    }

    if (message.type === 'hmr:update') {
      const update = message.data;
      if (!update) return;

      if (update.type === 'full-reload') {
        console.log('🔄 Full reload required');
        reportWatchStatus('reloading', 'Full reload required');
        location.reload();
        return;
      }

      // The server batches a whole rebuild pass into one message; the legacy
      // single-path shape is still accepted.
      const updatePaths = (
        Array.isArray(update.paths)
          ? update.paths
          : [update.path]
      )
        .filter((entry) => entry)
        .map((entry) => normalizeHmrPath(entry));

      if (updatePaths.length === 0) return;

      if (update.type === 'test-remove') {
        for (const updatePath of updatePaths) {
          detachFilePathSuites(
            updatePath,
          );

          moduleRegistry.delete(
            updatePath,
          );
        }

        console.log(
          '🗑️ Removed test registrations for ' +
          updatePaths.length +
          ' file(s)',
        );
        reportWatchStatus(
          'updated',
          'Removed ' + specFileLabel(updatePaths.length)
        );

        return;
      }

      console.log(
        '🔥 Hot updating ' +
        updatePaths.length +
        ' spec file(s)',
      );
      reportWatchStatus(
        'updating',
        'Hot updating ' + specFileLabel(updatePaths.length) + '...'
      );

      for (const updatePath of updatePaths) {
        try {
          await hotUpdateSpec(
            updatePath,
          );
        } catch (err) {
          console.error(
            'x  HMR update failed:',
            updatePath,
            err,
          );
          reportWatchStatus('error', 'HMR update failed · reloading');
          location.reload();
          return;
        }
      }

      reportWatchStatus(
        'updated',
        'Hot updated ' + specFileLabel(updatePaths.length) +
          ' at ' + new Date().toLocaleTimeString()
      );
    }
  }

  return {
    handleMessage: enqueueMessage,
    detachFilePathSuites,
    clearCache: (filePath) => {
      if (filePath) {
        moduleRegistry.delete(
          normalizeHmrPath(
            filePath,
          ),
        );
      } else {
        moduleRegistry.clear();
      }
    }
  };
})();
`;
}
