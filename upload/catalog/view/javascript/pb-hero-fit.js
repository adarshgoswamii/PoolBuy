/**
 * PoolBuy Home Hero Fit - Header Measurement & Dynamic CSS Variable
 */
(function() {
  'use strict';
  try {
    function measureHeader() {
      var topbar = document.querySelector('.pb-topbar') || document.querySelector('.top-bar');
      var header = document.querySelector('header') || document.querySelector('.pb-header');
      var nav = document.querySelector('nav') || document.querySelector('.pb-navbar') || document.querySelector('.navbar');
      var totalH = 0;
      if (topbar) totalH += topbar.offsetHeight;
      if (header) totalH += header.offsetHeight;
      if (nav) totalH += nav.offsetHeight;

      if (totalH < 80) {
        var hero = document.querySelector('.pb-hero-section');
        if (hero) {
          totalH = Math.round(hero.getBoundingClientRect().top + window.scrollY);
        }
      }

      var finalH = totalH > 0 ? totalH : 168;
      document.documentElement.style.setProperty('--pb-header-h', finalH + 'px');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', measureHeader);
    } else {
      measureHeader();
    }
    window.addEventListener('resize', measureHeader);
  } catch (err) {}
})();
