export function mountInstall() {
  const install = document.getElementById('install-app');
  const update = document.getElementById('update-app');
  const status = document.getElementById('offline-status');
  const serviceWorker = navigator.serviceWorker;
  let installPrompt;
  let registration;
  let reloadRequested = false;

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    install.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = undefined;
    install.hidden = true;
  });
  install.addEventListener('click', async () => {
    const prompt = installPrompt;
    if (!prompt) return;
    installPrompt = undefined;
    install.hidden = true;
    try {
      await prompt.prompt();
    } catch {
      // The platform installation steps in Settings remain available.
    }
  });

  if (!serviceWorker) {
    status.textContent = 'Offline access requires a browser with service workers over HTTPS or localhost.';
    return;
  }

  let controlled = Boolean(serviceWorker.controller);
  serviceWorker.addEventListener('controllerchange', () => {
    if (reloadRequested) {
      location.reload();
      return;
    }
    if (controlled) {
      update.hidden = false;
      status.textContent = 'An update was activated. Reload when you are ready.';
    } else {
      status.textContent = 'Offline ready';
    }
    controlled = true;
  });

  update.addEventListener('click', () => {
    if (!registration?.waiting) {
      location.reload();
      return;
    }
    reloadRequested = true;
    registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' });
  });

  function showWaiting() {
    if (!registration.waiting || !serviceWorker.controller) return;
    update.hidden = false;
    status.textContent = 'Update ready. Reload when you are ready.';
  }

  function watchInstall() {
    const candidate = registration.installing;
    candidate?.addEventListener('statechange', () => {
      showWaiting();
      if (candidate.state === 'redundant' && !registration.active && !registration.waiting) {
        status.textContent = 'Offline files could not be prepared. Reload while online to try again.';
      }
    });
  }

  const checkForUpdates = () => { void registration?.update().catch(() => {}); };

  void serviceWorker.register(new URL('../sw.js', import.meta.url), { updateViaCache: 'none' })
    .then(worker => {
      registration = worker;
      showWaiting();
      watchInstall();
      registration.addEventListener('updatefound', watchInstall);
      window.addEventListener('online', checkForUpdates);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkForUpdates();
      });
      return serviceWorker.ready;
    })
    .then(() => {
      if (update.hidden) status.textContent = 'Offline ready';
    })
    .catch(() => {
      status.textContent = 'Offline files could not be prepared. Reload while online to try again.';
    });
}
