/**
 * PoolBuy Header Location Selector
 * Client-side component for offline Indian city lookup, GPS nearest-city resolution,
 * and persistent cookie synchronization.
 */
(function() {
  'use strict';

  // State
  let config = {
    currentLocation: { type: 'country', name: 'India', state: '', label: 'India' },
    popular: ['Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Ahmedabad'],
    states: [],
    assetUrl: 'catalog/view/javascript/pb-locations.json',
    pincodeApi: 'https://api.postalpincode.in/pincode/'
  };

  let locationsCache = null;
  let isFetchingLocations = false;
  let activeTrigger = null;
  let isOpen = false;
  let searchDebounceTimer = null;
  let activePincodeController = null;
  const pincodeCache = new Map();

  // Elements
  let popover = null;
  let backdrop = null;
  let searchInput = null;
  let clearBtn = null;
  let gpsBtn = null;
  let gpsSpinner = null;
  let gpsError = null;
  let defaultView = null;
  let resultsWrapper = null;
  let resultsList = null;
  let noResultsEl = null;
  let loadingEl = null;
  let resetBtn = null;
  let currentLabelEl = null;
  let closeBtn = null;

  // Initialize from JSON config embedded in page
  function initConfig() {
    const configEl = document.getElementById('pb-loc-config');
    if (configEl) {
      try {
        const parsed = JSON.parse(configEl.textContent || '{}');
        config = Object.assign(config, parsed);
      } catch (e) {
        console.warn('[PBLocation] Error parsing config:', e);
      }
    }
  }

  // Preload locations JSON
  function preloadLocations() {
    if (locationsCache || isFetchingLocations) return;
    isFetchingLocations = true;

    fetch(config.assetUrl)
      .then(res => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(data => {
        locationsCache = Array.isArray(data) ? data : (data.cities || []);
        isFetchingLocations = false;
      })
      .catch(err => {
        console.warn('[PBLocation] Failed to load locations JSON:', err);
        isFetchingLocations = false;
      });
  }

  // Haversine formula (km)
  function haversineDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Earth radius in km
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  // Escape HTML helper
  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Highlight matches using safe DOM nodes
  function createHighlightedFragment(text, query) {
    const frag = document.createDocumentFragment();
    if (!query) {
      frag.appendChild(document.createTextNode(text));
      return frag;
    }

    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    let startIndex = 0;
    let matchIndex = lowerText.indexOf(lowerQuery, startIndex);

    if (matchIndex === -1) {
      frag.appendChild(document.createTextNode(text));
      return frag;
    }

    while (matchIndex !== -1) {
      if (matchIndex > startIndex) {
        frag.appendChild(document.createTextNode(text.substring(startIndex, matchIndex)));
      }
      const mark = document.createElement('mark');
      mark.appendChild(document.createTextNode(text.substring(matchIndex, matchIndex + query.length)));
      frag.appendChild(mark);

      startIndex = matchIndex + query.length;
      matchIndex = lowerText.indexOf(lowerQuery, startIndex);
    }

    if (startIndex < text.length) {
      frag.appendChild(document.createTextNode(text.substring(startIndex)));
    }

    return frag;
  }

  // Cookie persistence helper
  function setLocationCookie(locObj) {
    const cookiePayload = JSON.stringify({
      v: 1,
      type: locObj.type,
      name: locObj.name,
      state: locObj.state || ''
    });
    const maxAge = 180 * 24 * 60 * 60; // 180 days
    document.cookie = 'pb_loc=' + encodeURIComponent(cookiePayload) + '; path=/; max-age=' + maxAge + '; SameSite=Lax';
  }

  // Update UI Elements across the page
  function applyLocation(locObj) {
    config.currentLocation = locObj;

    // Update triggers
    const labels = document.querySelectorAll('.pb-loc-btn__label');
    labels.forEach(el => {
      el.textContent = locObj.label;
    });

    const btns = document.querySelectorAll('.pb-loc-btn');
    btns.forEach(btn => {
      btn.setAttribute('title', 'Select location. Current: ' + locObj.label);
      btn.setAttribute('aria-label', 'Select location. Current: ' + locObj.label);
    });

    // Update popover status
    if (currentLabelEl) {
      currentLabelEl.textContent = locObj.label;
    }
    if (resetBtn) {
      if (locObj.type === 'country') {
        resetBtn.classList.add('pb-loc-d-none');
      } else {
        resetBtn.classList.remove('pb-loc-d-none');
      }
    }

    // Persist cookie
    setLocationCookie(locObj);

    // Dispatch event
    window.dispatchEvent(new CustomEvent('pb:location-change', {
      detail: locObj
    }));
  }

  // Open Popover
  function openPopover(trigger) {
    if (isOpen) {
      if (activeTrigger === trigger) {
        closePopover();
        return;
      }
    }

    // Mutual close: close any open Bootstrap dropdowns
    document.querySelectorAll('.dropdown-menu.show').forEach(menu => {
      const toggle = menu.closest('.dropdown')?.querySelector('[data-bs-toggle="dropdown"]');
      if (toggle && window.bootstrap && window.bootstrap.Dropdown) {
        const bsDropdown = window.bootstrap.Dropdown.getInstance(toggle);
        if (bsDropdown) bsDropdown.hide();
      }
    });

    activeTrigger = trigger;
    isOpen = true;

    // Load data if not yet loaded
    preloadLocations();

    // Reset inputs
    if (searchInput) {
      searchInput.value = '';
    }
    if (clearBtn) {
      clearBtn.classList.add('pb-loc-d-none');
    }
    hideGpsError();
    showDefaultView();

    // Show elements
    popover.classList.remove('pb-loc-d-none');
    backdrop.classList.remove('pb-loc-d-none');

    // Update trigger a11y
    trigger.setAttribute('aria-expanded', 'true');

    positionPopover(trigger);

    // Mobile scroll lock
    if (window.innerWidth < 992) {
      document.body.style.overflow = 'hidden';
    }

    // Focus input
    setTimeout(() => {
      if (searchInput && isOpen) {
        searchInput.focus();
      }
    }, 50);
  }

  // Position Popover on Desktop
  function positionPopover(trigger) {
    if (!popover || window.innerWidth < 992) return;

    const rect = trigger.getBoundingClientRect();
    const popoverWidth = 360;
    const padding = 12;

    let left = rect.left + window.scrollX;
    let top = rect.bottom + window.scrollY + 8;

    // Ensure it doesn't overflow right edge
    const maxLeft = window.innerWidth - popoverWidth - padding;
    if (left > maxLeft) {
      left = Math.max(padding, maxLeft);
    }

    popover.style.top = top + 'px';
    popover.style.left = left + 'px';
  }

  // Close Popover
  function closePopover() {
    if (!isOpen) return;
    isOpen = false;

    if (popover) popover.classList.add('pb-loc-d-none');
    if (backdrop) backdrop.classList.add('pb-loc-d-none');

    if (activeTrigger) {
      activeTrigger.setAttribute('aria-expanded', 'false');
      activeTrigger.focus();
      activeTrigger = null;
    }

    document.body.style.overflow = '';
  }

  // View state switches
  function showDefaultView() {
    if (defaultView) defaultView.classList.remove('pb-loc-d-none');
    if (resultsWrapper) resultsWrapper.classList.add('pb-loc-d-none');
  }

  function showResultsView() {
    if (defaultView) defaultView.classList.add('pb-loc-d-none');
    if (resultsWrapper) resultsWrapper.classList.remove('pb-loc-d-none');
  }

  function showLoading(show) {
    if (!loadingEl) return;
    if (show) {
      loadingEl.classList.remove('pb-loc-d-none');
      if (resultsList) resultsList.classList.add('pb-loc-d-none');
      if (noResultsEl) noResultsEl.classList.add('pb-loc-d-none');
    } else {
      loadingEl.classList.add('pb-loc-d-none');
      if (resultsList) resultsList.classList.remove('pb-loc-d-none');
    }
  }

  function showGpsError(msg) {
    if (!gpsError) return;
    gpsError.textContent = msg;
    gpsError.classList.remove('pb-loc-d-none');
  }

  function hideGpsError() {
    if (!gpsError) return;
    gpsError.textContent = '';
    gpsError.classList.add('pb-loc-d-none');
  }

  // Handle GPS / Geolocation
  function handleGpsClick() {
    hideGpsError();
    if (!navigator.geolocation) {
      showGpsError('Geolocation is not supported by your browser.');
      return;
    }

    if (gpsSpinner) gpsSpinner.classList.remove('pb-loc-d-none');
    if (gpsBtn) gpsBtn.disabled = true;

    navigator.geolocation.getCurrentPosition(
      position => {
        if (gpsSpinner) gpsSpinner.classList.add('pb-loc-d-none');
        if (gpsBtn) gpsBtn.disabled = false;

        const lat = position.coords.latitude;
        const lng = position.coords.longitude;

        // Bounding box of India (6N to 38N, 68E to 98E)
        if (lat < 6.0 || lat > 38.0 || lng < 68.0 || lng > 98.0) {
          showGpsError('Your location appears to be outside India. PoolBuy is an Indian B2B marketplace.');
          return;
        }

        // Need locations data for nearest city calculation
        if (!locationsCache || !locationsCache.length) {
          preloadLocations();
          // Fallback if data not loaded yet
          showGpsError('Locating nearest city... please try again in a moment.');
          return;
        }

        let nearestCity = null;
        let minDistance = Infinity;

        for (let i = 0; i < locationsCache.length; i++) {
          const city = locationsCache[i];
          if (city.lat && city.lng) {
            const dist = haversineDistance(lat, lng, city.lat, city.lng);
            if (dist < minDistance) {
              minDistance = dist;
              nearestCity = city;
            }
          }
        }

        // Distance cutoff: 100km
        if (!nearestCity || minDistance > 100) {
          showGpsError('Closest supported hub is over 100 km away (' + Math.round(minDistance) + ' km). Please select your nearest city or state manually.');
          return;
        }

        // Matched successfully!
        applyLocation({
          type: 'city',
          name: nearestCity.name,
          state: nearestCity.state,
          label: nearestCity.name
        });

        closePopover();
      },
      err => {
        if (gpsSpinner) gpsSpinner.classList.add('pb-loc-d-none');
        if (gpsBtn) gpsBtn.disabled = false;

        if (err.code === 1) { // PERMISSION_DENIED
          showGpsError('Location permission denied. Please select your city or state from the list.');
        } else if (err.code === 3) { // TIMEOUT
          showGpsError('Location request timed out. Please select manually.');
        } else {
          showGpsError('Unable to detect your location. Please select manually.');
        }
      },
      {
        timeout: 10000,
        maximumAge: 300000,
        enableHighAccuracy: false
      }
    );
  }

  // Search matching
  function performSearch(query) {
    query = query.trim();

    if (!query) {
      showDefaultView();
      return;
    }

    showResultsView();
    if (!resultsList) return;
    resultsList.innerHTML = '';

    // Check if 6-digit Indian postal pincode
    if (/^\d{6}$/.test(query)) {
      handlePincodeLookup(query);
      return;
    }

    showLoading(false);

    const matches = [];
    const lowerQuery = query.toLowerCase();

    // 1. Search in Indian states
    if (Array.isArray(config.states)) {
      config.states.forEach(st => {
        const stName = st.name || st;
        if (stName.toLowerCase().indexOf(lowerQuery) !== -1) {
          matches.push({
            type: 'state',
            name: stName,
            state: stName,
            label: stName,
            badge: 'State',
            badgeClass: 'pb-loc-item__badge--state',
            score: stName.toLowerCase().startsWith(lowerQuery) ? 100 : 50
          });
        }
      });
    }

    // 2. Search in cities
    if (Array.isArray(locationsCache)) {
      locationsCache.forEach(city => {
        const cityName = city.name;
        const stateName = city.state;
        const lowerName = cityName.toLowerCase();
        let matched = false;
        let score = 0;

        if (lowerName === lowerQuery) {
          matched = true;
          score = 200;
        } else if (lowerName.startsWith(lowerQuery)) {
          matched = true;
          score = 150;
        } else if (lowerName.indexOf(lowerQuery) !== -1) {
          matched = true;
          score = 80;
        } else if (Array.isArray(city.aliases)) {
          // Check aliases
          for (let a = 0; a < city.aliases.length; a++) {
            if (city.aliases[a].toLowerCase().indexOf(lowerQuery) !== -1) {
              matched = true;
              score = 90;
              break;
            }
          }
        }

        if (matched) {
          matches.push({
            type: 'city',
            name: cityName,
            state: stateName,
            label: cityName,
            badge: 'City',
            badgeClass: '',
            score: score + (city.tier === 1 ? 20 : 0)
          });
        }
      });
    }

    // Sort matches by relevance score
    matches.sort((a, b) => b.score - a.score);

    const limitedMatches = matches.slice(0, 10);
    renderResults(limitedMatches, query);
  }

  // Pincode API lookup
  function handlePincodeLookup(pincode) {
    showLoading(true);

    if (pincodeCache.has(pincode)) {
      showLoading(false);
      renderPincodeResult(pincode, pincodeCache.get(pincode));
      return;
    }

    if (activePincodeController) {
      activePincodeController.abort();
    }
    activePincodeController = new AbortController();

    fetch(config.pincodeApi + pincode, { signal: activePincodeController.signal })
      .then(res => res.json())
      .then(data => {
        showLoading(false);
        if (Array.isArray(data) && data[0] && data[0].Status === 'Success' && Array.isArray(data[0].PostOffice) && data[0].PostOffice.length > 0) {
          const po = data[0].PostOffice[0];
          const info = {
            office: po.Name,
            district: po.District,
            state: po.State
          };
          pincodeCache.set(pincode, info);
          renderPincodeResult(pincode, info);
        } else {
          renderNoResults();
        }
      })
      .catch(err => {
        if (err.name === 'AbortError') return;
        showLoading(false);
        renderNoResults();
      });
  }

  function renderPincodeResult(pincode, info) {
    if (!resultsList) return;
    resultsList.innerHTML = '';
    if (noResultsEl) noResultsEl.classList.add('pb-loc-d-none');

    const itemBtn = document.createElement('button');
    itemBtn.type = 'button';
    itemBtn.className = 'pb-loc-item';
    itemBtn.setAttribute('role', 'option');

    const mainDiv = document.createElement('div');
    mainDiv.className = 'pb-loc-item__main';

    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-envelope pb-loc-item__icon';
    icon.setAttribute('aria-hidden', 'true');

    const nameSpan = document.createElement('span');
    nameSpan.className = 'pb-loc-item__name';
    nameSpan.textContent = pincode + ' (' + info.district + ')';

    const stateSpan = document.createElement('span');
    stateSpan.className = 'pb-loc-item__state';
    stateSpan.textContent = info.state;

    mainDiv.appendChild(icon);
    mainDiv.appendChild(nameSpan);
    mainDiv.appendChild(stateSpan);

    const badge = document.createElement('span');
    badge.className = 'pb-loc-item__badge pb-loc-item__badge--pincode';
    badge.textContent = 'Pincode';

    itemBtn.appendChild(mainDiv);
    itemBtn.appendChild(badge);

    itemBtn.addEventListener('click', () => {
      applyLocation({
        type: 'pincode',
        name: pincode,
        state: info.state,
        label: pincode + ' (' + info.district + ')'
      });
      closePopover();
    });

    resultsList.appendChild(itemBtn);
  }

  function renderResults(matches, query) {
    if (!resultsList) return;
    resultsList.innerHTML = '';

    if (!matches.length) {
      renderNoResults();
      return;
    }

    if (noResultsEl) noResultsEl.classList.add('pb-loc-d-none');

    matches.forEach(item => {
      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = 'pb-loc-item';
      itemBtn.setAttribute('role', 'option');

      const mainDiv = document.createElement('div');
      mainDiv.className = 'pb-loc-item__main';

      const icon = document.createElement('i');
      icon.className = (item.type === 'state' ? 'fa-solid fa-landmark' : 'fa-solid fa-location-dot') + ' pb-loc-item__icon';
      icon.setAttribute('aria-hidden', 'true');

      const nameSpan = document.createElement('span');
      nameSpan.className = 'pb-loc-item__name';
      nameSpan.appendChild(createHighlightedFragment(item.name, query));

      mainDiv.appendChild(icon);
      mainDiv.appendChild(nameSpan);

      if (item.type === 'city' && item.state) {
        const stateSpan = document.createElement('span');
        stateSpan.className = 'pb-loc-item__state';
        stateSpan.textContent = item.state;
        mainDiv.appendChild(stateSpan);
      }

      itemBtn.appendChild(mainDiv);

      if (item.badge) {
        const badge = document.createElement('span');
        badge.className = 'pb-loc-item__badge ' + (item.badgeClass || '');
        badge.textContent = item.badge;
        itemBtn.appendChild(badge);
      }

      itemBtn.addEventListener('click', () => {
        applyLocation({
          type: item.type,
          name: item.name,
          state: item.state,
          label: item.label
        });
        closePopover();
      });

      resultsList.appendChild(itemBtn);
    });
  }

  function renderNoResults() {
    if (noResultsEl) noResultsEl.classList.remove('pb-loc-d-none');
  }

  // Keyboard Navigation inside popover
  function handleKeyDown(e) {
    if (!isOpen) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      closePopover();
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = Array.from(popover.querySelectorAll('.pb-loc-item, .pb-loc-chip, .pb-loc-gps-btn, .pb-loc-reset-link:not(.pb-loc-d-none)'));
      if (!items.length) return;

      const activeElement = document.activeElement;
      let currentIndex = items.indexOf(activeElement);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
        items[nextIndex].focus();
      } else {
        e.preventDefault();
        const prevIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
        items[prevIndex].focus();
      }
    }
  }

  // Initialize UI Bindings
  function setupUI() {
    popover = document.getElementById('pb-loc-popover');
    backdrop = document.getElementById('pb-loc-backdrop');
    searchInput = document.getElementById('pb-loc-search-input');
    clearBtn = document.getElementById('pb-loc-search-clear');
    gpsBtn = document.getElementById('pb-loc-gps-btn');
    gpsSpinner = popover ? popover.querySelector('.pb-loc-gps-spinner') : null;
    gpsError = document.getElementById('pb-loc-gps-error');
    defaultView = document.getElementById('pb-loc-default-view');
    resultsWrapper = document.getElementById('pb-loc-results-wrapper');
    resultsList = document.getElementById('pb-loc-results');
    noResultsEl = document.getElementById('pb-loc-no-results');
    loadingEl = document.getElementById('pb-loc-loading');
    resetBtn = document.getElementById('pb-loc-reset-all');
    currentLabelEl = document.getElementById('pb-loc-current-label');
    closeBtn = document.getElementById('pb-loc-close-btn');

    if (!popover) return;

    // Trigger button listeners (both desktop and mobile)
    document.querySelectorAll('.pb-loc-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPopover(btn);
      });
      // Preload data on hover
      btn.addEventListener('mouseenter', preloadLocations, { once: true });
    });

    // Close button
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        closePopover();
      });
    }

    // Backdrop click
    if (backdrop) {
      backdrop.addEventListener('click', () => {
        closePopover();
      });
    }

    // Search input typing & debounce
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        const val = e.target.value;
        if (clearBtn) {
          if (val) {
            clearBtn.classList.remove('pb-loc-d-none');
          } else {
            clearBtn.classList.add('pb-loc-d-none');
          }
        }

        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          performSearch(val);
        }, 120);
      });
    }

    // Search clear button
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
        clearBtn.classList.add('pb-loc-d-none');
        showDefaultView();
      });
    }

    // GPS button
    if (gpsBtn) {
      gpsBtn.addEventListener('click', (e) => {
        e.preventDefault();
        handleGpsClick();
      });
    }

    // Reset button ("Show all of India")
    if (resetBtn) {
      resetBtn.addEventListener('click', (e) => {
        e.preventDefault();
        applyLocation({
          type: 'country',
          name: 'India',
          state: '',
          label: 'India'
        });
        closePopover();
      });
    }

    // Popular chips
    popover.querySelectorAll('.pb-loc-chip').forEach(chip => {
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        const type = chip.getAttribute('data-type') || 'city';
        const name = chip.getAttribute('data-name') || chip.textContent.trim();
        const state = chip.getAttribute('data-state') || '';
        applyLocation({
          type: type,
          name: name,
          state: state,
          label: name
        });
        closePopover();
      });
    });

    // Global listeners
    document.addEventListener('keydown', handleKeyDown);

    // Outside click dismiss on desktop
    document.addEventListener('click', (e) => {
      if (isOpen && popover && !popover.contains(e.target) && !e.target.closest('.pb-loc-btn')) {
        closePopover();
      }
    });

    // Mutual close on Bootstrap dropdown open
    document.addEventListener('show.bs.dropdown', () => {
      if (isOpen) {
        closePopover();
      }
    });

    // Window resize handler for popover position
    window.addEventListener('resize', () => {
      if (isOpen && activeTrigger) {
        positionPopover(activeTrigger);
      }
    });
  }

  // Public API
  window.PBLocation = {
    get: function() {
      return Object.assign({}, config.currentLocation);
    },
    set: function(loc) {
      if (loc && loc.label) {
        applyLocation(loc);
      }
    },
    reset: function() {
      applyLocation({
        type: 'country',
        name: 'India',
        state: '',
        label: 'India'
      });
    },
    open: function(trigger) {
      if (trigger) openPopover(trigger);
      else {
        const firstTrigger = document.querySelector('.pb-loc-btn');
        if (firstTrigger) openPopover(firstTrigger);
      }
    },
    close: function() {
      closePopover();
    }
  };

  // Bootstrap on DOM Ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initConfig();
      setupUI();
    });
  } else {
    initConfig();
    setupUI();
  }

})();
