/**
 * PoolBuy Storefront UI Enhancements (2026)
 * Handles Top Utility Bar popovers and Breadcrumb accessibility & auto-scroll
 */
(function() {
  'use strict';

  function initStorefrontUI() {
    try {
      /* ======================================================================
         1. BREADCRUMBS ENHANCER
         ====================================================================== */
      var breadcrumbs = document.querySelectorAll('.breadcrumb');
      breadcrumbs.forEach(function(crumb) {
        var items = crumb.querySelectorAll('.breadcrumb-item');
        if (!items || items.length === 0) return;

        // A. Enhance First Item (Home)
        var firstItem = items[0];
        var firstLink = firstItem.querySelector('a');
        if (firstLink) {
          var hasHomeIcon = firstLink.querySelector('.fa-house, .fa-home');
          if (!hasHomeIcon) {
            var icon = document.createElement('i');
            icon.className = 'fa-solid fa-house me-1';
            icon.setAttribute('aria-hidden', 'true');
            firstLink.insertBefore(icon, firstLink.firstChild);
          }
        }

        // B. Enhance Last Item (Current Page)
        var lastItem = items[items.length - 1];
        lastItem.setAttribute('aria-current', 'page');
        lastItem.classList.add('pb-breadcrumb-current');

        var lastLink = lastItem.querySelector('a');
        if (lastLink) {
          lastLink.removeAttribute('href');
          lastLink.setAttribute('tabindex', '-1');
          lastLink.setAttribute('aria-disabled', 'true');
          if (!lastLink.getAttribute('title')) {
            lastLink.setAttribute('title', lastLink.textContent.trim());
          }
        } else if (!lastItem.getAttribute('title')) {
          lastItem.setAttribute('title', lastItem.textContent.trim());
        }

        // C. Middle Ancestors Title Attributes for Truncated Links
        for (var i = 1; i < items.length - 1; i++) {
          var link = items[i].querySelector('a');
          if (link && !link.getAttribute('title')) {
            link.setAttribute('title', link.textContent.trim());
          }
        }

        // D. Mobile Auto-scroll to Current End
        if (window.innerWidth < 768) {
          setTimeout(function() {
            crumb.scrollLeft = crumb.scrollWidth;
          }, 60);
        }
      });

      /* ======================================================================
         2. TOP UTILITY BAR INTERACTIVITY
         ====================================================================== */
      var extraBtn = document.getElementById('pb-topbar-extra-btn');
      var extraPopover = document.getElementById('pb-topbar-extra-popover');
      var moreBtn = document.getElementById('pb-topbar-more-btn');
      var morePopover = document.getElementById('pb-topbar-more-popover');

      function closeAllTopBarPopovers() {
        if (extraPopover && !extraPopover.hasAttribute('hidden')) {
          extraPopover.setAttribute('hidden', '');
          if (extraBtn) extraBtn.setAttribute('aria-expanded', 'false');
        }
        if (morePopover && !morePopover.hasAttribute('hidden')) {
          morePopover.setAttribute('hidden', '');
          if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
        }
      }

      if (extraBtn && extraPopover) {
        extraBtn.addEventListener('click', function(e) {
          e.stopPropagation();
          var isHidden = extraPopover.hasAttribute('hidden');
          closeAllTopBarPopovers();
          if (isHidden) {
            extraPopover.removeAttribute('hidden');
            extraBtn.setAttribute('aria-expanded', 'true');
          }
        });
      }

      if (moreBtn && morePopover) {
        moreBtn.addEventListener('click', function(e) {
          e.stopPropagation();
          var isHidden = morePopover.hasAttribute('hidden');
          closeAllTopBarPopovers();
          if (isHidden) {
            morePopover.removeAttribute('hidden');
            moreBtn.setAttribute('aria-expanded', 'true');
          }
        });
      }

      // Dismiss popovers on outside click
      document.addEventListener('click', function(e) {
        if (extraPopover && !extraPopover.hasAttribute('hidden') && !extraPopover.contains(e.target) && e.target !== extraBtn) {
          extraPopover.setAttribute('hidden', '');
          if (extraBtn) extraBtn.setAttribute('aria-expanded', 'false');
        }
        if (morePopover && !morePopover.hasAttribute('hidden') && !morePopover.contains(e.target) && e.target !== moreBtn) {
          morePopover.setAttribute('hidden', '');
          if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
        }
      });

      // Dismiss popovers on Escape key
      document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' || e.key === 'Esc') {
          closeAllTopBarPopovers();
        }
      });

    } catch (err) {
      console.error('PoolBuy UI initialization error:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStorefrontUI);
  } else {
    initStorefrontUI();
  }
})();
