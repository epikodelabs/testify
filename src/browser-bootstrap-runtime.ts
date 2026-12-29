export interface BrowserBootstrapScriptOptions {
  preludeModules: string[];
  jasmineBootScriptUrl: string;
}

export function getBrowserBootstrapScript(
  options: BrowserBootstrapScriptOptions,
): string {
  const {
    preludeModules,
    jasmineBootScriptUrl,
  } = options;

  return `
// Initialize everything after Jasmine is loaded
let jasmineLoadAttempts = 0;
(function initAfterJasmine() {
  if (!window.jasmineRequire) {
    if (++jasmineLoadAttempts >= 500) {
      console.error('Jasmine failed to load after 5 seconds');
      return;
    }
    return setTimeout(initAfterJasmine, 10);
  }

  const script = document.createElement('script');
  script.src = ${JSON.stringify(jasmineBootScriptUrl)};

  script.onload = () => {
    const forwarder = new WebSocketEventForwarder();
    window.__testifyHost = forwarder;
    forwarder.connect();
    jasmine.getEnv().addReporter(forwarder);

    window.loadSpecs = async function(specFiles) {
      let attempts = 0;

      while (!window.HMRClient && attempts < 100) {
        await new Promise(
          (resolve) => setTimeout(resolve, 50),
        );
        attempts++;
      }

      if (!window.HMRClient) {
        console.error(
          'x  HMRClient not available after waiting',
        );
        return;
      }

      console.log(
        'Loading prelude modules and spec files dynamically...',
      );

      // A single bad import (syntax error, deleted chunk) must not leave the
      // rest of the catalog silently missing: import each file on its own,
      // attribute the failure to it, and keep going.
      const loadFailures = [];

      for (const modulePath of ${JSON.stringify(preludeModules)}) {
        try {
          await import(modulePath);
        } catch (err) {
          loadFailures.push(modulePath);
          console.error(
            'Failed to load prelude module ' + modulePath + ':',
            err,
          );
        }
      }

      for (const file of specFiles) {
        try {
          await withTestifyRegistrationScope(
            file,
            () => import('/' + file),
          );
        } catch (err) {
          loadFailures.push(file);
          console.error(
            'Failed to load spec ' + file + ':',
            err,
          );
        }
      }

      if (loadFailures.length > 0) {
        console.error(
          'Failed to load ' + loadFailures.length + ' module(s): ' + loadFailures.join(', '),
        );
      } else {
        console.log(
          'All prelude modules and specs loaded',
        );
      }

      window.__testifyHost?.sendUserAgent?.();
    };
  };

  script.onerror = (err) => {
    console.error(
      'Failed to load boot0.js:',
      err,
    );
  };

  document.head.appendChild(script);
})();
`;
}
