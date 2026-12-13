export function mountNavigation(onViewChange) {
  const links = [...document.querySelectorAll('.navigation a')];
  const views = new Map(links.map(link => {
    const name = link.hash.slice(1);
    return [name, { link, panel: document.getElementById(`view-${name}`) }];
  }));
  let current;

  function showView(moveFocus) {
    const requested = window.location.hash.slice(1);
    const name = views.has(requested) ? requested : 'playback';
    if (name === current) return;

    for (const [key, { link, panel }] of views) {
      panel.hidden = key !== name;
      if (key === name) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    current = name;
    onViewChange(name);

    const heading = views.get(name).panel.querySelector('h1');
    document.title = `${heading.textContent} · CW Trainer`;
    if (moveFocus) {
      heading.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  window.addEventListener('hashchange', () => showView(true));
  showView(false);
}

export function mountTheme(initialTheme, onChange) {
  const control = document.getElementById('theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');
  if ([...control.options].some(option => option.value === initialTheme)) control.value = initialTheme;

  function applyTheme() {
    const deviceTheme = prefersDark.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = control.value === 'system' ? deviceTheme : control.value;
  }

  control.addEventListener('change', () => {
    applyTheme();
    onChange(control.value);
  });
  prefersDark.addEventListener('change', applyTheme);
  applyTheme();
}
