// Filter real menu destinations, including recently viewed items added after page load.
(() => {
  const wrap = document.getElementById('pb-feature-wrap');
  const toggle = document.getElementById('pb-features');
  const row = wrap?.querySelector('.pb-jump');
  if (!row || !toggle) return;
  const input = row.querySelector('input');
  const message = row.querySelector('[role=status]');
  const menu = row.parentElement;
  const entries = () => [...menu.children].filter(item => item !== row);
  function filter() {
    const words = input.value.toLowerCase().trim().split(/\s+/);
    let count = 0;
    for (const item of entries()) {
      const matches = words.every(word => item.textContent.toLowerCase().includes(word));
      item.classList.toggle('pb-filtered-out', !matches);
      if (matches && item.querySelector('a,button')) count++;
    }
    message.hidden = count !== 0;
    menu.scrollTop = 0;
  }
  row.hidden = false;
  input.addEventListener('input', filter);
  input.addEventListener('keydown', event => {
    if (event.isComposing || !['ArrowDown', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const first = entries().find(item => item.querySelector('a,button') && item.offsetHeight);
    const action = first?.querySelector('a,button');
    if (event.key === 'ArrowDown') action?.focus();
    else if (input.value.trim()) action?.click();
  });
  toggle.addEventListener('hidden.bs.dropdown', () => {
    input.value = '';
    filter();
  });
  const hint = toggle.querySelector('kbd');
  if (hint) {
    hint.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
    hint.hidden = false;
  }
  document.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' ||
        event.shiftKey || event.altKey || event.defaultPrevented || event.isComposing ||
        event.target.isContentEditable || event.target.closest('input,textarea,select') ||
        document.querySelector('dialog[open],.modal.show,[aria-modal=true]:not([aria-hidden=true]):not(.pb-loc-d-none)') ||
        document.getElementById('pb-help')?.shadowRoot?.querySelector('dialog[open]') ||
        !toggle.offsetWidth || !window.bootstrap?.Dropdown) return;
    event.preventDefault();
    bootstrap.Dropdown.getOrCreateInstance(toggle).show();
    input.focus();
  });
})();
