/**
 * PoolBuy PDP Interactive Helper (2026)
 * Handles smooth progress bar fill and pool reference copy button.
 * Scoped and isolated with try/catch.
 */
(function() {
  'use strict';

  function initPDP() {
    try {
      // 1. Smooth Single-fill Progress Bar Animation
      var progressFill = document.querySelector('#product-info .pb-pdp-progress-fill');
      var progressTrack = document.querySelector('#product-info .pb-pdp-progress-track');
      if (progressFill && progressTrack) {
        var targetVal = progressTrack.getAttribute('aria-valuenow') || '0';
        var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!prefersReduced) {
          progressFill.style.width = '0%';
          requestAnimationFrame(function() {
            setTimeout(function() {
              progressFill.style.width = targetVal + '%';
            }, 60);
          });
        }
      }

      // 2. Pool Reference Copy Button
      var copyBtn = document.querySelector('#product-info .pb-pdp-ref-copy-btn');
      if (copyBtn) {
        copyBtn.addEventListener('click', function(e) {
          e.preventDefault();
          var textToCopy = copyBtn.getAttribute('data-copy-ref') || '';
          if (!textToCopy) return;

          function showSuccess() {
            var label = copyBtn.querySelector('.pb-pdp-copy-label');
            var icon = copyBtn.querySelector('i');
            if (label) label.textContent = 'Copied!';
            if (icon) {
              icon.className = 'fa-solid fa-check text-success';
            }
            setTimeout(function() {
              if (label) label.textContent = 'Copy';
              if (icon) {
                icon.className = 'fa-regular fa-copy';
              }
            }, 2000);
          }

          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(textToCopy).then(showSuccess).catch(function() {
              fallbackCopy(textToCopy, showSuccess);
            });
          } else {
            fallbackCopy(textToCopy, showSuccess);
          }
        });
      }

      function fallbackCopy(text, cb) {
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          if (cb) cb();
        } catch (err) {
          console.warn('Could not copy pool ref:', err);
        }
      }

    } catch (err) {
      console.error('PoolBuy PDP init error:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPDP);
  } else {
    initPDP();
  }
})();
