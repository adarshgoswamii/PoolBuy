/**
 * PoolBuy B2B Category Listing & Filter Controller
 * Handles disjunctive facet interactions, dual range sliders, AJAX live DOM updates,
 * history state synchronization, and mobile bottom sheet dialog.
 */
(function() {
  'use strict';

  function initSliders() {
    document.querySelectorAll('[data-price-box]').forEach(function(box) {
      const minSlider = box.querySelector('[data-range-min]');
      const maxSlider = box.querySelector('[data-range-max]');
      const minInput = box.querySelector('[data-price-input-min]');
      const maxInput = box.querySelector('[data-price-input-max]');
      const fill = box.querySelector('.pb-cat-range-slider__fill');

      if (!minSlider || !maxSlider || !fill) return;

      function updateFill() {
        let minVal = parseFloat(minSlider.value);
        let maxVal = parseFloat(maxSlider.value);
        if (minVal > maxVal) {
          const tmp = minVal;
          minVal = maxVal;
          maxVal = tmp;
        }
        const minLimit = parseFloat(minSlider.min) || 0;
        const maxLimit = parseFloat(minSlider.max) || 1000;
        const range = maxLimit - minLimit || 1;

        const leftPct = Math.max(0, Math.min(100, ((minVal - minLimit) / range) * 100));
        const widthPct = Math.max(0, Math.min(100, ((maxVal - minVal) / range) * 100));

        fill.style.left = leftPct + '%';
        fill.style.width = widthPct + '%';
      }

      minSlider.oninput = function() {
        if (parseFloat(minSlider.value) > parseFloat(maxSlider.value)) {
          minSlider.value = maxSlider.value;
        }
        if (minInput) minInput.value = minSlider.value;
        updateFill();
      };

      maxSlider.oninput = function() {
        if (parseFloat(maxSlider.value) < parseFloat(minSlider.value)) {
          maxSlider.value = minSlider.value;
        }
        if (maxInput) maxInput.value = maxSlider.value;
        updateFill();
      };

      if (minInput) {
        minInput.onchange = function() {
          let val = parseFloat(minInput.value);
          if (isNaN(val)) val = parseFloat(minSlider.min);
          minSlider.value = Math.max(parseFloat(minSlider.min), Math.min(val, parseFloat(maxSlider.value)));
          minInput.value = minSlider.value;
          updateFill();
        };
        minInput.onkeydown = function(e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            minInput.dispatchEvent(new Event('change'));
            const goBtn = box.querySelector('[data-apply-price]');
            if (goBtn) goBtn.click();
          }
        };
      }

      if (maxInput) {
        maxInput.onchange = function() {
          let val = parseFloat(maxInput.value);
          if (isNaN(val)) val = parseFloat(maxSlider.max);
          maxSlider.value = Math.min(parseFloat(maxSlider.max), Math.max(val, parseFloat(minSlider.value)));
          maxInput.value = maxSlider.value;
          updateFill();
        };
        maxInput.onkeydown = function(e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            maxInput.dispatchEvent(new Event('change'));
            const goBtn = box.querySelector('[data-apply-price]');
            if (goBtn) goBtn.click();
          }
        };
      }

      updateFill();
    });
  }

  function serializeFilters(scopeContainer) {
    const url = new URL(window.location.href);
    const searchParams = url.searchParams;

    // Reset facet params
    searchParams.delete('pb_status');
    searchParams.delete('pb_price_min');
    searchParams.delete('pb_price_max');
    searchParams.delete('pb_moq');
    searchParams.delete('pb_save');
    searchParams.delete('pb_state');
    searchParams.delete('pb_gst');
    searchParams.delete('pb_lead');

    // Remove existing attributes
    const keysToRemove = [];
    for (const key of searchParams.keys()) {
      if (key.startsWith('pb_attr')) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => searchParams.delete(k));

    // Reset pagination to page 1 on filter changes
    searchParams.delete('page');

    const container = scopeContainer || document.body;

    // 1. Status
    const checkedStatus = container.querySelector('[data-filter="pb_status"]:checked');
    if (checkedStatus) {
      searchParams.set('pb_status', checkedStatus.value);
    }

    // 2. MOQ
    const checkedMoq = container.querySelector('[data-filter="pb_moq"]:checked');
    if (checkedMoq) {
      searchParams.set('pb_moq', checkedMoq.value);
    }

    // 3. Savings
    const checkedSave = container.querySelector('[data-filter="pb_save"]:checked');
    if (checkedSave) {
      searchParams.set('pb_save', checkedSave.value);
    }

    // 4. States (multi)
    const checkedStates = Array.from(container.querySelectorAll('[data-filter="pb_state"]:checked')).map(el => el.value);
    if (checkedStates.length > 0) {
      searchParams.set('pb_state', checkedStates.join(','));
    }

    // 5. GST (multi)
    const checkedGst = Array.from(container.querySelectorAll('[data-filter="pb_gst"]:checked')).map(el => el.value);
    if (checkedGst.length > 0) {
      searchParams.set('pb_gst', checkedGst.join(','));
    }

    // 6. Lead time
    const checkedLead = container.querySelector('[data-filter="pb_lead"]:checked');
    if (checkedLead) {
      searchParams.set('pb_lead', checkedLead.value);
    }

    // 7. Dynamic Attributes
    const checkedAttrs = container.querySelectorAll('[data-filter="pb_attr"]:checked');
    checkedAttrs.forEach(el => {
      const aid = el.dataset.attrId;
      if (aid) {
        searchParams.append('pb_attr[' + aid + '][]', el.value);
      }
    });

    // 8. Price
    const minInput = container.querySelector('[data-price-input-min]');
    const maxInput = container.querySelector('[data-price-input-max]');
    const minSlider = container.querySelector('[data-range-min]');
    const maxSlider = container.querySelector('[data-range-max]');

    if (minInput && minSlider && parseFloat(minInput.value) > parseFloat(minSlider.min)) {
      searchParams.set('pb_price_min', minInput.value);
    }
    if (maxInput && maxSlider && parseFloat(maxInput.value) < parseFloat(maxSlider.max)) {
      searchParams.set('pb_price_max', maxInput.value);
    }

    return url.toString();
  }

  function applyFilters(targetUrl, pushState = true) {
    const mainArea = document.querySelector('#pb-cat-main-content');
    if (mainArea) {
      mainArea.classList.add('pb-cat-skeleton');
    }

    fetch(targetUrl)
      .then(function(res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function(html) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        // Swap Desktop Sidebar
        const newSidebar = doc.querySelector('#pb-cat-sidebar');
        const curSidebar = document.querySelector('#pb-cat-sidebar');
        if (newSidebar && curSidebar) {
          curSidebar.innerHTML = newSidebar.innerHTML;
        }

        // Swap Mobile Bottom Sheet Body
        const newSheetBody = doc.querySelector('#pb-cat-sheet-body');
        const curSheetBody = document.querySelector('#pb-cat-sheet-body');
        if (newSheetBody && curSheetBody) {
          curSheetBody.innerHTML = newSheetBody.innerHTML;
        }

        // Swap Mobile Apply Button
        const newApplyBtn = doc.querySelector('#pb-cat-sheet-apply-btn');
        const curApplyBtn = document.querySelector('#pb-cat-sheet-apply-btn');
        if (newApplyBtn && curApplyBtn) {
          curApplyBtn.innerHTML = newApplyBtn.innerHTML;
        }

        // Swap Mobile Header Title & Badges
        const newSheetTitle = doc.querySelector('#pb-cat-sheet-title');
        const curSheetTitle = document.querySelector('#pb-cat-sheet-title');
        if (newSheetTitle && curSheetTitle) {
          curSheetTitle.innerHTML = newSheetTitle.innerHTML;
        }

        // Swap Mobile Sticky Bar
        const newMobBar = doc.querySelector('#pb-cat-mobile-bar');
        const curMobBar = document.querySelector('#pb-cat-mobile-bar');
        if (newMobBar && curMobBar) {
          curMobBar.innerHTML = newMobBar.innerHTML;
        }

        // Swap Main Content (Toolbar, Product Grid, Pagination, Empty State)
        const newMain = doc.querySelector('#pb-cat-main-content');
        const curMain = document.querySelector('#pb-cat-main-content');
        if (newMain && curMain) {
          curMain.innerHTML = newMain.innerHTML;
        }

        if (pushState) {
          window.history.pushState({ url: targetUrl }, '', targetUrl);
        }

        // Re-initialize range sliders
        initSliders();

        // Re-bind Bootstrap tooltips if available
        if (typeof bootstrap !== 'undefined' && bootstrap.Tooltip) {
          document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(function(el) {
            new bootstrap.Tooltip(el);
          });
        }
      })
      .catch(function(err) {
        console.warn('AJAX filter navigation failed, fallback to location href:', err);
        window.location.href = targetUrl;
      })
      .finally(function() {
        if (mainArea) {
          mainArea.classList.remove('pb-cat-skeleton');
        }
      });
  }

  // Remove individual filter chip
  function removeFilterChip(filterType, filterVal, attrId) {
    const url = new URL(window.location.href);
    const searchParams = url.searchParams;
    searchParams.delete('page');

    if (filterType === 'pb_status' || filterType === 'pb_moq' || filterType === 'pb_save' || filterType === 'pb_lead') {
      searchParams.delete(filterType);
    } else if (filterType === 'pb_price') {
      searchParams.delete('pb_price_min');
      searchParams.delete('pb_price_max');
    } else if (filterType === 'pb_state') {
      const cur = (searchParams.get('pb_state') || '').split(',').map(s => s.trim()).filter(Boolean);
      const updated = cur.filter(s => s !== filterVal);
      if (updated.length > 0) {
        searchParams.set('pb_state', updated.join(','));
      } else {
        searchParams.delete('pb_state');
      }
    } else if (filterType === 'pb_gst') {
      const cur = (searchParams.get('pb_gst') || '').split(',').map(s => s.trim()).filter(Boolean);
      const updated = cur.filter(s => s !== filterVal);
      if (updated.length > 0) {
        searchParams.set('pb_gst', updated.join(','));
      } else {
        searchParams.delete('pb_gst');
      }
    } else if (filterType === 'pb_attr' && attrId) {
      const key = 'pb_attr[' + attrId + '][]';
      const allVals = searchParams.getAll(key);
      searchParams.delete(key);
      allVals.forEach(v => {
        if (v !== filterVal) {
          searchParams.append(key, v);
        }
      });
    }

    applyFilters(url.toString(), true);
  }

  // Mobile Bottom Sheet Helpers
  function openBottomSheet() {
    const sheet = document.querySelector('#pb-cat-sheet-container');
    if (sheet) {
      sheet.style.display = 'block';
      document.body.style.overflow = 'hidden';
    }
  }

  function closeBottomSheet() {
    const sheet = document.querySelector('#pb-cat-sheet-container');
    if (sheet) {
      sheet.style.display = 'none';
      document.body.style.overflow = '';
    }
  }

  // Global Event Delegation
  function initEvents() {
    initSliders();

    // Accordion Toggle
    document.addEventListener('click', function(e) {
      const btn = e.target.closest('[data-toggle-accordion]');
      if (!btn) return;

      const expanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!expanded));
      const body = btn.nextElementSibling;
      if (body && body.classList.contains('pb-cat-filter-group__body')) {
        body.classList.toggle('is-collapsed', expanded);
      }
    });

    // Checkbox / Radio Filter Change
    document.addEventListener('change', function(e) {
      const checkbox = e.target.closest('[data-filter]');
      if (!checkbox) return;

      // Uncheck other options in same group if single-select (status, moq, savings, lead)
      const filterType = checkbox.dataset.filter;
      if (['pb_status', 'pb_moq', 'pb_save', 'pb_lead'].includes(filterType) && checkbox.checked) {
        const parentBody = checkbox.closest('.pb-cat-filter-group__body');
        if (parentBody) {
          parentBody.querySelectorAll('[data-filter="' + filterType + '"]').forEach(function(other) {
            if (other !== checkbox) other.checked = false;
          });
        }
      }

      const scope = checkbox.closest('#pb-cat-sheet-dialog') ? document.querySelector('#pb-cat-sheet-body') : document.querySelector('#pb-cat-sidebar');
      const targetUrl = serializeFilters(scope);
      applyFilters(targetUrl, true);
    });

    // Price Apply Button Click
    document.addEventListener('click', function(e) {
      const applyBtn = e.target.closest('[data-apply-price]');
      if (!applyBtn) return;

      const scope = applyBtn.closest('#pb-cat-sheet-dialog') ? document.querySelector('#pb-cat-sheet-body') : document.querySelector('#pb-cat-sidebar');
      const targetUrl = serializeFilters(scope);
      applyFilters(targetUrl, true);
    });

    // Active Chip Remove Click
    document.addEventListener('click', function(e) {
      const rmBtn = e.target.closest('[data-remove-filter]');
      if (!rmBtn) return;

      e.preventDefault();
      const fType = rmBtn.dataset.removeFilter;
      const fVal = rmBtn.dataset.filterVal;
      const attrId = rmBtn.dataset.attrId;
      removeFilterChip(fType, fVal, attrId);
    });

    // Clear All Filters Click
    document.addEventListener('click', function(e) {
      const clearBtn = e.target.closest('[data-clear-all], #pb-cat-clear-all-link, #pb-cat-sheet-clear-btn, #pb-cat-empty-clear-btn');
      if (!clearBtn) return;

      e.preventDefault();
      const href = clearBtn.getAttribute('href') || clearBtn.dataset.href;
      if (href) {
        applyFilters(href, true);
      }
    });

    // Sort Dropdown Change
    document.addEventListener('change', function(e) {
      const sortSelect = e.target.closest('[data-filter-sort]');
      if (!sortSelect) return;

      applyFilters(sortSelect.value, true);
    });

    // Limit Dropdown Change
    document.addEventListener('change', function(e) {
      const limitSelect = e.target.closest('[data-filter-limit]');
      if (!limitSelect) return;

      applyFilters(limitSelect.value, true);
    });

    // Pagination Click Intercept
    document.addEventListener('click', function(e) {
      const pageLink = e.target.closest('.pb-cat-pagination-container a, .pagination a');
      if (!pageLink) return;

      e.preventDefault();
      const href = pageLink.getAttribute('href');
      if (href) {
        applyFilters(href, true);
        const topAnchor = document.querySelector('#pb-cat-toolbar-card') || document.querySelector('#product-list');
        if (topAnchor) {
          topAnchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });

    // Mobile Bottom Sheet Trigger
    document.addEventListener('click', function(e) {
      if (e.target.closest('#pb-cat-open-sheet-btn')) {
        e.preventDefault();
        openBottomSheet();
      } else if (e.target.closest('#pb-cat-sheet-close-btn') || e.target.closest('#pb-cat-sheet-backdrop') || e.target.closest('#pb-cat-sheet-apply-btn')) {
        e.preventDefault();
        closeBottomSheet();
      }
    });

    // Close on Escape key
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') {
        const sheet = document.querySelector('#pb-cat-sheet-container');
        if (sheet && sheet.style.display !== 'none') {
          closeBottomSheet();
        }
      }
    });

    // Browser History Navigation (Back / Forward)
    window.addEventListener('popstate', function(e) {
      applyFilters(window.location.href, false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initEvents);
  } else {
    initEvents();
  }
})();
