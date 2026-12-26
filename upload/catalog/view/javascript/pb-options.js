/**
 * PoolBuy B2B Marketplace - Progressive Enhancement for Product Options
 * Scoped strictly to route=product/product
 */
(function() {
  'use strict';

  try {
    const COLOR_MAP = {
      // Exact catalogue values
      'aqua lagoon turquoise': '#00C4B4',
      'charcoal heather': '#374151',
      'deep cobalt blue': '#0047AB',
      'fluorescent neon yellow': '#CCFF00',
      'industrial light grey (ral 7035)': '#D1D5DB',
      'industrial light grey': '#D1D5DB',
      'jet black': '#111827',
      'military olive': '#4B5320',
      'navy blue': '#0F294D',
      'optic white': '#FFFFFF',
      'safety orange': '#FF5F1F',
      'tan brown': '#8B4513',
      'wheat / tan': '#D2B48C',
      'wheat': '#D2B48C',
      'cognac': '#9A463D',
      'dark brown': '#4A2C11',
      'oxblood': '#4A0000',

      // Common marketplace colors
      'black': '#111827',
      'white': '#FFFFFF',
      'off white': '#FAF9F6',
      'grey': '#6B7280',
      'gray': '#6B7280',
      'light grey': '#E5E7EB',
      'light gray': '#E5E7EB',
      'dark grey': '#374151',
      'dark gray': '#374151',
      'charcoal': '#374151',
      'silver': '#C0C0C0',
      'red': '#DC2626',
      'dark red': '#991B1B',
      'maroon': '#800000',
      'crimson': '#990000',
      'burgundy': '#800020',
      'blue': '#2563EB',
      'royal blue': '#1D4ED8',
      'navy': '#0F294D',
      'dark navy': '#0A192F',
      'sky blue': '#38BDF8',
      'light blue': '#BAE6FD',
      'teal': '#0D9488',
      'turquoise': '#06B6D4',
      'cyan': '#06B6D4',
      'green': '#16A34A',
      'dark green': '#15803D',
      'forest green': '#228B22',
      'olive': '#556B2F',
      'lime': '#84CC16',
      'yellow': '#EAB308',
      'mustard': '#CA8A04',
      'gold': '#D97706',
      'orange': '#EA580C',
      'amber': '#F59E0B',
      'coral': '#FF7F50',
      'peach': '#FDBA74',
      'pink': '#EC4899',
      'rose': '#F43F5E',
      'purple': '#9333EA',
      'violet': '#7C3AED',
      'lavender': '#C4B5FD',
      'indigo': '#4F46E5',
      'brown': '#78350F',
      'beige': '#F5F5DC',
      'khaki': '#C3B091',
      'cream': '#FFFDD0',
      'ivory': '#FFFFF0'
    };

    function resolveColorHex(name) {
      if (!name) return null;
      const lower = name.trim().toLowerCase();
      if (COLOR_MAP[lower]) return COLOR_MAP[lower];
      for (const [key, hex] of Object.entries(COLOR_MAP)) {
        if (lower.includes(key)) return hex;
      }
      return null;
    }

    function isLightColor(hex) {
      if (!hex || !hex.startsWith('#')) return false;
      const cleanHex = hex.replace('#', '');
      const r = parseInt(cleanHex.substring(0, 2), 16);
      const g = parseInt(cleanHex.substring(2, 4), 16);
      const b = parseInt(cleanHex.substring(4, 6), 16);
      // Relative luminance calculation
      const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
      return yiq >= 180;
    }

    function initProductOptions() {
      const container = document.getElementById('pb-options-container');
      if (!container) return;

      const groups = container.querySelectorAll('.pb-opt-group');
      if (!groups.length) return;

      groups.forEach(function(group) {
        const optionId = group.getAttribute('data-option-id');
        const optionType = group.getAttribute('data-option-type');
        const optionName = (group.getAttribute('data-option-name') || '').toLowerCase();
        const nativeSelect = group.querySelector('.pb-opt-native-select');
        const controlWrap = group.querySelector('.pb-opt-control-wrap');
        const statusVal = group.querySelector('.pb-opt-status-val');

        if (optionType === 'select' && nativeSelect && controlWrap) {
          const rawOptions = Array.from(nativeSelect.options).filter(function(opt) {
            return opt.value !== '';
          });

          const isColor = optionName.includes('color') || optionName.includes('colour') || optionName.includes('hue');
          const isSmallChoice = rawOptions.length <= 8;

          if (isColor) {
            // Render Swatches
            group.setAttribute('data-enhanced', 'swatches');
            controlWrap.classList.add('pb-opt-swatches-wrap');
            controlWrap.innerHTML = '';

            const swatchButtons = [];

            rawOptions.forEach(function(opt, index) {
              const val = opt.value;
              const text = opt.getAttribute('data-name') || opt.textContent.split('(')[0].trim();
              const image = opt.getAttribute('data-image');
              const hex = resolveColorHex(text);

              if (hex || image) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'pb-opt-swatch';
                btn.setAttribute('role', 'radio');
                btn.setAttribute('aria-checked', opt.selected ? 'true' : 'false');
                btn.setAttribute('aria-label', text);
                btn.setAttribute('title', text);
                btn.setAttribute('data-value', val);
                btn.setAttribute('data-name', text);
                btn.tabIndex = opt.selected || (index === 0 && !nativeSelect.value) ? 0 : -1;

                if (image) {
                  btn.style.backgroundImage = 'url(' + image + ')';
                } else if (hex) {
                  btn.style.backgroundColor = hex;
                  if (hex === '#FFFFFF' || hex.toLowerCase() === '#fff') {
                    btn.style.borderColor = '#CBD5E1';
                  }
                  btn.classList.add(isLightColor(hex) ? 'pb-opt-swatch--light' : 'pb-opt-swatch--dark');
                }

                btn.innerHTML = '<svg class="pb-opt-swatch-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="' + (opt.selected ? 'display:block' : 'display:none') + '"><polyline points="20 6 9 17 4 12"></polyline></svg>';

                if (opt.selected) {
                  btn.classList.add('pb-opt-swatch--selected');
                }

                btn.addEventListener('click', function() {
                  selectOption(nativeSelect, val, text, group, controlWrap);
                });

                controlWrap.appendChild(btn);
                swatchButtons.push(btn);
              } else {
                // Color hex not found & no image: fallback to clean text chip
                const btn = createChipButton(opt, val, text, index, nativeSelect, group, controlWrap);
                controlWrap.appendChild(btn);
                swatchButtons.push(btn);
              }
            });

            setupRadiogroupKeyboard(controlWrap, swatchButtons, nativeSelect, group);

          } else if (isSmallChoice) {
            // Render Chips
            group.setAttribute('data-enhanced', 'chips');
            controlWrap.innerHTML = '';

            const chipButtons = [];

            rawOptions.forEach(function(opt, index) {
              const val = opt.value;
              const text = opt.getAttribute('data-name') || opt.textContent.split('(')[0].trim();
              const btn = createChipButton(opt, val, text, index, nativeSelect, group, controlWrap);
              controlWrap.appendChild(btn);
              chipButtons.push(btn);
            });

            setupRadiogroupKeyboard(controlWrap, chipButtons, nativeSelect, group);

          } else {
            // Large choice count (> 8): keep native select, customize placeholder
            const firstOpt = nativeSelect.options[0];
            if (firstOpt && firstOpt.value === '') {
              const optLabel = group.querySelector('.pb-opt-label');
              const optTitle = optLabel ? optLabel.textContent.trim() : 'Option';
              firstOpt.textContent = 'Select ' + optTitle;
            }
          }

          // Two-way sync: listen to external programmatic changes on native select
          nativeSelect.addEventListener('change', function() {
            syncFromSelect(nativeSelect, group, controlWrap, statusVal);
          });

          // Sync initial state
          syncFromSelect(nativeSelect, group, controlWrap, statusVal);
        }

        // Native radio options enhancement
        if (optionType === 'radio') {
          const radioInputs = group.querySelectorAll('input[type="radio"]');
          radioInputs.forEach(function(radio) {
            radio.addEventListener('change', function() {
              if (radio.checked && statusVal) {
                const label = group.querySelector('label[for="' + radio.id + '"]');
                const text = label ? label.textContent.split('(')[0].trim() : '';
                statusVal.textContent = text;
                statusVal.classList.remove('pb-opt-status-val--empty');
                clearGroupError(group);
              }
            });
            if (radio.checked && statusVal) {
              const label = group.querySelector('label[for="' + radio.id + '"]');
              const text = label ? label.textContent.split('(')[0].trim() : '';
              statusVal.textContent = text;
              statusVal.classList.remove('pb-opt-status-val--empty');
            }
          });
        }
      });

      // Mark container as enhanced to activate CSS clip on replaced selects
      container.classList.add('pb-opt-enhanced');

      // Wire error handling observer
      setupErrorObserver(container);
    }

    function createChipButton(opt, val, text, index, nativeSelect, group, controlWrap) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pb-opt-chip';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', opt.selected ? 'true' : 'false');
      btn.setAttribute('data-value', val);
      btn.setAttribute('data-name', text);
      btn.tabIndex = opt.selected || (index === 0 && !nativeSelect.value) ? 0 : -1;

      const price = opt.getAttribute('data-price');
      const prefix = opt.getAttribute('data-price-prefix') || '+';

      let priceHtml = '';
      if (price) {
        priceHtml = '<span class="pb-opt-chip-price">(' + prefix + price + ')</span>';
      }

      const checkSvg = '<svg class="pb-opt-chip-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="' + (opt.selected ? 'display:inline-block' : 'display:none') + '"><polyline points="20 6 9 17 4 12"></polyline></svg>';

      btn.innerHTML = checkSvg + '<span>' + text + '</span>' + priceHtml;

      if (opt.selected) {
        btn.classList.add('pb-opt-chip--selected');
      }

      btn.addEventListener('click', function() {
        selectOption(nativeSelect, val, text, group, controlWrap);
      });

      return btn;
    }

    function selectOption(nativeSelect, val, text, group, controlWrap) {
      nativeSelect.value = val;

      // Update control elements
      const items = controlWrap.querySelectorAll('[role="radio"]');
      items.forEach(function(item) {
        const isMatch = item.getAttribute('data-value') === val;
        item.setAttribute('aria-checked', isMatch ? 'true' : 'false');
        item.tabIndex = isMatch ? 0 : -1;

        if (item.classList.contains('pb-opt-chip')) {
          item.classList.toggle('pb-opt-chip--selected', isMatch);
          const check = item.querySelector('.pb-opt-chip-check');
          if (check) check.style.display = isMatch ? 'inline-block' : 'none';
        } else if (item.classList.contains('pb-opt-swatch')) {
          item.classList.toggle('pb-opt-swatch--selected', isMatch);
          const check = item.querySelector('.pb-opt-swatch-check');
          if (check) check.style.display = isMatch ? 'block' : 'none';
        }
      });

      // Update label status
      const statusVal = group.querySelector('.pb-opt-status-val');
      if (statusVal) {
        statusVal.textContent = text;
        statusVal.classList.remove('pb-opt-status-val--empty');
      }

      // Clear error on this group
      clearGroupError(group);

      // Dispatch synthetic change event on native select for any external listeners
      nativeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function syncFromSelect(nativeSelect, group, controlWrap, statusVal) {
      const currentVal = nativeSelect.value;
      const selectedOpt = nativeSelect.options[nativeSelect.selectedIndex];
      const selectedName = selectedOpt && currentVal ? (selectedOpt.getAttribute('data-name') || selectedOpt.textContent.split('(')[0].trim()) : '';

      if (statusVal) {
        if (selectedName) {
          statusVal.textContent = selectedName;
          statusVal.classList.remove('pb-opt-status-val--empty');
        } else {
          statusVal.textContent = 'Select';
          statusVal.classList.add('pb-opt-status-val--empty');
        }
      }

      if (controlWrap) {
        const items = controlWrap.querySelectorAll('[role="radio"]');
        items.forEach(function(item, idx) {
          const isMatch = item.getAttribute('data-value') === currentVal;
          item.setAttribute('aria-checked', isMatch ? 'true' : 'false');
          item.tabIndex = isMatch || (!currentVal && idx === 0) ? 0 : -1;

          if (item.classList.contains('pb-opt-chip')) {
            item.classList.toggle('pb-opt-chip--selected', isMatch);
            const check = item.querySelector('.pb-opt-chip-check');
            if (check) check.style.display = isMatch ? 'inline-block' : 'none';
          } else if (item.classList.contains('pb-opt-swatch')) {
            item.classList.toggle('pb-opt-swatch--selected', isMatch);
            const check = item.querySelector('.pb-opt-swatch-check');
            if (check) check.style.display = isMatch ? 'block' : 'none';
          }
        });
      }
    }

    function setupRadiogroupKeyboard(controlWrap, buttons, nativeSelect, group) {
      controlWrap.addEventListener('keydown', function(e) {
        const key = e.key;
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter'].includes(key)) {
          return;
        }

        const currentActive = controlWrap.querySelector('[role="radio"]:focus') || controlWrap.querySelector('[role="radio"][aria-checked="true"]') || buttons[0];
        const currentIndex = buttons.indexOf(currentActive);
        let nextIndex = currentIndex;

        if (key === 'ArrowRight' || key === 'ArrowDown') {
          e.preventDefault();
          nextIndex = (currentIndex + 1) % buttons.length;
        } else if (key === 'ArrowLeft' || key === 'ArrowUp') {
          e.preventDefault();
          nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
        } else if (key === ' ' || key === 'Enter') {
          e.preventDefault();
          if (currentActive) currentActive.click();
          return;
        }

        if (buttons[nextIndex]) {
          buttons[nextIndex].focus();
          buttons[nextIndex].click();
        }
      });
    }

    function clearGroupError(group) {
      group.classList.remove('pb-opt-group--error');
      const errSlot = group.querySelector('.invalid-feedback');
      if (errSlot) {
        errSlot.classList.remove('d-block');
        errSlot.textContent = '';
      }
      const select = group.querySelector('.form-select, .form-control');
      if (select) {
        select.classList.remove('is-invalid');
      }
    }

    function setupErrorObserver(container) {
      // Observe changes to error containers
      const errorSlots = container.querySelectorAll('.invalid-feedback');
      if (!errorSlots.length) return;

      const observer = new MutationObserver(function(mutations) {
        let firstInvalidGroup = null;

        mutations.forEach(function(m) {
          const target = m.target;
          const group = target.closest('.pb-opt-group');
          if (!group) return;

          const hasError = target.classList.contains('d-block') && target.textContent.trim().length > 0;
          if (hasError) {
            group.classList.add('pb-opt-group--error');
            if (!target.querySelector('.fa-circle-exclamation')) {
              target.innerHTML = '<i class="fa-solid fa-circle-exclamation me-1"></i> ' + target.textContent.trim();
            }
            if (!firstInvalidGroup) {
              firstInvalidGroup = group;
            }
          } else if (!target.classList.contains('d-block')) {
            group.classList.remove('pb-opt-group--error');
          }
        });

        if (firstInvalidGroup) {
          firstInvalidGroup.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const focusTarget = firstInvalidGroup.querySelector('.pb-opt-chip, .pb-opt-swatch, .pb-opt-native-select, .pb-opt-input');
          if (focusTarget) focusTarget.focus();
        }
      });

      errorSlots.forEach(function(slot) {
        observer.observe(slot, { attributes: true, childList: true, subtree: true, attributeFilter: ['class'] });
      });
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initProductOptions);
    } else {
      initProductOptions();
    }
  } catch (err) {
    console.warn('[PoolBuy Options] Progressive enhancement initialization fallback:', err);
  }
})();
