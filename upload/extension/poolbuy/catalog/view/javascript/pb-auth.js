/**
 * PoolBuy Split-Screen Authentication Controller
 * Scoped IIFE namespace: window.PoolBuyAuth
 */
(function(window, document) {
  'use strict';

  // Prevent multiple initializations
  if (window.PoolBuyAuth && window.PoolBuyAuth.initialized) {
    return;
  }

  const PoolBuyAuth = {
    initialized: false,
    currentStep: 1,
    totalSteps: 4,

    // GSTIN Character Set for base-36 checksum
    gstinChars: '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',

    init: function() {
      this.cacheDom();
      if (!this.wrapper) return;

      this.bindEvents();
      this.initTabs();
      this.initPasswordToggles();
      this.initFloatingLabels();
      this.initRoleSelector();
      this.initGstinValidator();
      this.initPincodeLookup();
      this.initPasswordStrength();
      this.initFormSubmissions();

      this.initialized = true;
    },

    cacheDom: function() {
      this.wrapper = document.querySelector('.pb-auth-wrapper');
      this.tabButtons = document.querySelectorAll('.pb-auth-tab-btn');
      this.tabSlider = document.querySelector('.pb-auth-tab-slider');
      this.panelLogin = document.getElementById('pb-auth-panel-login');
      this.panelRegister = document.getElementById('pb-auth-panel-register');
      this.formLogin = document.getElementById('pb-auth-form-login');
      this.formRegister = document.getElementById('pb-auth-form-register');
      this.wizardSteps = document.querySelectorAll('.pb-auth-wizard-step');
      this.progressBar = document.querySelector('.pb-auth-wizard-progress-fill');
      this.stepIndicator = document.querySelector('.pb-auth-wizard-step-label span');
      this.progressWrap = document.getElementById('pb-auth-wizard-progress-wrap');
      this.stepLabel = document.getElementById('pb-auth-wizard-step-label');
    },

    bindEvents: function() {
      const self = this;

      // Browser back/forward navigation support
      window.addEventListener('popstate', function() {
        const path = window.location.search || window.location.pathname;
        if (path.indexOf('route=account/register') !== -1) {
          self.switchTab('register', false);
        } else {
          self.switchTab('login', false);
        }
      });

      // Tab button clicks
      this.tabButtons.forEach(function(btn) {
        btn.addEventListener('click', function(e) {
          e.preventDefault();
          const target = btn.getAttribute('data-tab');
          self.switchTab(target, true);
        });

        // Keyboard arrow navigation on tablist
        btn.addEventListener('keydown', function(e) {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            const tabs = Array.from(self.tabButtons);
            const idx = tabs.indexOf(btn);
            const nextIdx = (e.key === 'ArrowRight') ? (idx + 1) % tabs.length : (idx - 1 + tabs.length) % tabs.length;
            tabs[nextIdx].focus();
            tabs[nextIdx].click();
          }
        });
      });

      // Inline "Switch tab" links (e.g. "Create an account" or "Log in instead")
      document.addEventListener('click', function(e) {
        const trigger = e.target.closest('.pb-auth-switch-tab');
        if (trigger) {
          e.preventDefault();
          const target = trigger.getAttribute('data-tab');
          if (target) {
            self.switchTab(target, true);
          }
        }
      });
    },

    /* ==========================================================================
       Tab Switching Logic
       ========================================================================== */
    initTabs: function() {
      const path = window.location.search || window.location.pathname;
      const initialTab = (path.indexOf('route=account/register') !== -1) ? 'register' : 'login';
      this.switchTab(initialTab, false);
    },

    switchTab: function(tabName, updateHistory) {
      const isLogin = (tabName === 'login');
      const activeBtn = document.querySelector('.pb-auth-tab-btn[data-tab="' + tabName + '"]');

      if (!activeBtn) return;

      this.tabButtons.forEach(function(btn) {
        btn.classList.remove('pb-auth-tab--active');
        btn.setAttribute('aria-selected', 'false');
      });

      activeBtn.classList.add('pb-auth-tab--active');
      activeBtn.setAttribute('aria-selected', 'true');

      // Update sliding underline position
      if (this.tabSlider) {
        const left = activeBtn.offsetLeft;
        const width = activeBtn.offsetWidth;
        this.tabSlider.style.transform = 'translateX(' + left + 'px)';
        this.tabSlider.style.width = width + 'px';
      }

      // Show/Hide Panels with fade
      if (isLogin) {
        if (this.progressWrap) this.progressWrap.style.display = 'none';
        if (this.stepLabel) this.stepLabel.style.display = 'none';
        if (this.panelRegister) {
          this.panelRegister.classList.remove('pb-auth-panel--active');
          this.panelRegister.hidden = true;
        }
        if (this.panelLogin) {
          this.panelLogin.hidden = false;
          // small delay for smooth transition
          requestAnimationFrame(() => {
            this.panelLogin.classList.add('pb-auth-panel--active');
          });
        }
        document.title = 'Log In - PoolBuy Wholesale';
      } else {
        if (this.progressWrap) this.progressWrap.style.display = 'block';
        if (this.stepLabel) this.stepLabel.style.display = 'block';
        if (this.panelLogin) {
          this.panelLogin.classList.remove('pb-auth-panel--active');
          this.panelLogin.hidden = true;
        }
        if (this.panelRegister) {
          this.panelRegister.hidden = false;
          requestAnimationFrame(() => {
            this.panelRegister.classList.add('pb-auth-panel--active');
          });
        }
        document.title = 'Create Corporate Account - PoolBuy Wholesale';
      }

      // Sync browser URL and history
      if (updateHistory) {
        let newUrl = window.location.protocol + '//' + window.location.host + window.location.pathname;
        const search = new URLSearchParams(window.location.search);
        search.set('route', isLogin ? 'account/login' : 'account/register');
        const queryString = search.toString().replace(/%2F/gi, '/');
        window.history.pushState(null, '', newUrl + '?' + queryString);
      }

      this.syncFloatingLabels();
    },

    /* ==========================================================================
       Floating Labels & Input Synchronization
       ========================================================================== */
    initFloatingLabels: function() {
      const self = this;
      const inputs = document.querySelectorAll('.pb-auth-input, .pb-auth-select');

      inputs.forEach(function(input) {
        const group = input.closest('.pb-auth-input-group');
        if (!group) return;

        input.addEventListener('focus', function() {
          group.classList.add('pb-auth-is-focused');
          // On mobile, ensure field is in view if on-screen keyboard appears
          setTimeout(function() {
            if (typeof input.scrollIntoView === 'function') {
              input.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
          }, 150);
        });

        input.addEventListener('blur', function() {
          group.classList.remove('pb-auth-is-focused');
          self.syncField(input);
        });

        input.addEventListener('input', function() {
          self.syncField(input);
        });

        input.addEventListener('change', function() {
          self.syncField(input);
        });
      });

      // Browser autofill animation keyframe listener
      document.addEventListener('animationstart', function(e) {
        if (e.animationName === 'pbAutoFillStart' && e.target) {
          self.syncField(e.target);
        }
      }, true);

      // Page restoration (e.g. back/forward navigation cache)
      window.addEventListener('pageshow', function() {
        self.syncFloatingLabels();
      });

      this.syncFloatingLabels();
    },

    syncField: function(input) {
      if (!input) return;
      const group = input.closest('.pb-auth-input-group');
      if (!group) return;

      const val = input.value;
      const hasVal = (val !== null && val !== undefined && val.toString().trim().length > 0 && val !== '0');
      if (hasVal) {
        group.classList.add('pb-auth-has-value', 'is-filled');
        if (input.tagName === 'SELECT') {
          input.removeAttribute('data-empty');
        }
      } else {
        group.classList.remove('pb-auth-has-value', 'is-filled');
        if (input.tagName === 'SELECT') {
          input.setAttribute('data-empty', 'true');
        }
      }
    },

    syncFloatingLabels: function(container) {
      const scope = container || document;
      const inputs = scope.querySelectorAll('.pb-auth-input, .pb-auth-select');
      const self = this;
      inputs.forEach(function(input) {
        self.syncField(input);
      });
    },

    /* ==========================================================================
       Password Show/Hide Toggle
       ========================================================================== */
    initPasswordToggles: function() {
      const toggles = document.querySelectorAll('.pb-auth-toggle-pwd');
      toggles.forEach(function(btn) {
        btn.addEventListener('click', function(e) {
          e.preventDefault();
          const targetId = btn.getAttribute('data-target');
          const input = document.getElementById(targetId);
          if (!input) return;

          const icon = btn.querySelector('i');
          const isPassword = (input.type === 'password');

          input.type = isPassword ? 'text' : 'password';
          btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');

          if (icon) {
            icon.className = isPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
          }
        });
      });
    },

    /* ==========================================================================
       Step 1: Role Selection (Corporate Buyer vs Manufacturer)
       ========================================================================== */
    initRoleSelector: function() {
      const cards = document.querySelectorAll('.pb-auth-role-card');
      const hiddenInput = document.getElementById('pb-auth-customer-group-id');
      const gstinReqBadge = document.querySelector('.pb-auth-gstin-req-badge');

      if (!cards.length || !hiddenInput) return;

      cards.forEach(function(card) {
        card.addEventListener('click', function() {
          cards.forEach(c => {
            c.classList.remove('pb-auth-role--selected');
            c.setAttribute('aria-checked', 'false');
          });

          card.classList.add('pb-auth-role--selected');
          card.setAttribute('aria-checked', 'true');

          const groupId = card.getAttribute('data-group-id');
          hiddenInput.value = groupId;

          // If Manufacturer (group 3), show GSTIN required marker
          if (gstinReqBadge) {
            gstinReqBadge.style.display = (groupId === '3') ? 'inline' : 'none';
          }
        });

        card.addEventListener('keydown', function(e) {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            card.click();
          }
        });
      });
    },

    /* ==========================================================================
       Step 2: Real-time GSTIN Validation (Checksum + Format)
       ========================================================================== */
    initGstinValidator: function() {
      const self = this;
      const gstinInput = document.getElementById('pb-auth-reg-gstin');
      const gstinGroup = gstinInput ? gstinInput.closest('.pb-auth-input-group') : null;
      const errorDiv = document.getElementById('error-custom-field-31');
      const hintDiv = document.getElementById('hint-custom-field-31');

      if (!gstinInput) return;

      gstinInput.addEventListener('input', function() {
        gstinInput.value = gstinInput.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
        const val = gstinInput.value.trim();

        if (val.length === 0) {
          if (gstinGroup) {
            gstinGroup.classList.remove('pb-auth-is-valid', 'pb-auth-is-invalid');
          }
          if (errorDiv) errorDiv.classList.remove('pb-auth-show');
          if (hintDiv) hintDiv.classList.remove('pb-auth-show');
          return;
        }

        if (val.length === 15) {
          const check = self.validateGstinChecksum(val);
          if (check.valid) {
            if (gstinGroup) {
              gstinGroup.classList.remove('pb-auth-is-invalid');
              gstinGroup.classList.add('pb-auth-is-valid');
            }
            if (errorDiv) errorDiv.classList.remove('pb-auth-show');
            if (hintDiv) {
              hintDiv.textContent = '✓ GSTIN format verified';
              hintDiv.classList.add('pb-auth-show');
            }
          } else {
            if (gstinGroup) {
              gstinGroup.classList.remove('pb-auth-is-valid');
              gstinGroup.classList.add('pb-auth-is-invalid');
            }
            if (hintDiv) hintDiv.classList.remove('pb-auth-show');
            if (errorDiv) {
              errorDiv.textContent = check.error;
              errorDiv.classList.add('pb-auth-show');
            }
          }
        } else {
          if (gstinGroup) {
            gstinGroup.classList.remove('pb-auth-is-valid');
          }
          if (hintDiv) hintDiv.classList.remove('pb-auth-show');
        }
      });
    },

    validateGstinChecksum: function(gstin) {
      if (gstin.length !== 15) {
        return { valid: false, error: 'GSTIN must be 15 characters' };
      }

      const regex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
      if (!regex.test(gstin)) {
        return { valid: false, error: 'Invalid GSTIN structure (2-digit state + 10-char PAN + 1 entity + Z + check digit)' };
      }

      const stateCode = parseInt(gstin.substring(0, 2), 10);
      if ((stateCode < 1 || stateCode > 38) && stateCode !== 97) {
        return { valid: false, error: 'Invalid Indian State code in GSTIN' };
      }

      let sum = 0;
      for (let i = 0; i < 14; i++) {
        const c = gstin[i];
        const val = this.gstinChars.indexOf(c);
        if (val === -1) return { valid: false, error: 'Invalid character in GSTIN' };
        const factor = (i % 2 === 0) ? 1 : 2;
        const prod = val * factor;
        sum += Math.floor(prod / 36) + (prod % 36);
      }

      const checkIndex = (36 - (sum % 36)) % 36;
      const expectedChar = this.gstinChars[checkIndex];

      if (gstin[14] !== expectedChar) {
        return { valid: false, error: 'Invalid GSTIN checksum character' };
      }

      return { valid: true };
    },

    /* ==========================================================================
       Step 3: Pincode Auto-Fill Lookup
       ========================================================================== */
    initPincodeLookup: function() {
      const self = this;
      const pinInput = document.getElementById('pb-auth-reg-postcode');
      const cityInput = document.getElementById('pb-auth-reg-city');
      const zoneSelect = document.getElementById('pb-auth-reg-zone');
      const pinGroup = pinInput ? pinInput.closest('.pb-auth-input-group') : null;
      let lastLookup = '';

      if (!pinInput || !cityInput || !zoneSelect) return;

      const performLookup = function() {
        const pin = pinInput.value.replace(/[^0-9]/g, '').slice(0, 6);
        pinInput.value = pin;

        if (pin.length === 6 && pin !== lastLookup && pin[0] !== '0') {
          lastLookup = pin;
          if (pinGroup) pinGroup.classList.add('pb-auth-loading');

          fetch('index.php?route=extension/poolbuy/auth.pincode&pincode=' + encodeURIComponent(pin))
            .then(res => res.json())
            .then(data => {
              if (pinGroup) pinGroup.classList.remove('pb-auth-loading');
              if (data.success) {
                if (data.city && (!cityInput.value || cityInput.dataset.autofilled === 'true')) {
                  cityInput.value = data.city;
                  cityInput.dataset.autofilled = 'true';
                  cityInput.dispatchEvent(new Event('input', { bubbles: true }));
                  cityInput.dispatchEvent(new Event('change', { bubbles: true }));
                }
                if (data.zone_id && zoneSelect) {
                  zoneSelect.value = data.zone_id;
                  zoneSelect.dispatchEvent(new Event('change', { bubbles: true }));
                  zoneSelect.dispatchEvent(new Event('input', { bubbles: true }));
                }
                self.syncFloatingLabels();
              }
            })
            .catch(() => {
              if (pinGroup) pinGroup.classList.remove('pb-auth-loading');
              // Graceful fallback: user enters city & state manually
            });
        }
      };

      pinInput.addEventListener('input', function() {
        if (pinInput.value.length === 6) {
          performLookup();
        }
      });

      pinInput.addEventListener('blur', performLookup);
    },

    /* ==========================================================================
       Step 4: Password Strength Meter & Live Match
       ========================================================================== */
    initPasswordStrength: function() {
      const pwdInput = document.getElementById('pb-auth-reg-password');
      const confirmInput = document.getElementById('pb-auth-reg-confirm-password');
      const bars = document.querySelectorAll('.pb-auth-strength-bar');
      const strengthText = document.querySelector('.pb-auth-strength-text');
      const matchError = document.getElementById('error-reg-confirm-password');

      if (!pwdInput) return;

      pwdInput.addEventListener('input', function() {
        const val = pwdInput.value;
        let score = 0;

        if (val.length >= 8) score++;
        if (/[A-Z]/.test(val)) score++;
        if (/[a-z]/.test(val)) score++;
        if (/[0-9]/.test(val)) score++;
        if (/[^a-zA-Z0-9]/.test(val)) score++;

        // Reset bars
        bars.forEach(b => b.style.background = '#E2E8F0');

        if (val.length === 0) {
          if (strengthText) strengthText.textContent = '';
          return;
        }

        if (score <= 2) {
          if (bars[0]) bars[0].style.background = '#EF4444';
          if (strengthText) {
            strengthText.textContent = 'Weak (minimum 8 characters with upper, lower & numbers)';
            strengthText.style.color = '#EF4444';
          }
        } else if (score === 3 || score === 4) {
          if (bars[0]) bars[0].style.background = '#F59E0B';
          if (bars[1]) bars[1].style.background = '#F59E0B';
          if (strengthText) {
            strengthText.textContent = 'Good password';
            strengthText.style.color = '#D97706';
          }
        } else {
          bars.forEach(b => b.style.background = '#10B981');
          if (strengthText) {
            strengthText.textContent = 'Strong password';
            strengthText.style.color = '#059669';
          }
        }

        // Live check match if confirm has text
        if (confirmInput && confirmInput.value) {
          checkMatch();
        }
      });

      const checkMatch = function() {
        if (!confirmInput) return;
        const confirmGroup = confirmInput.closest('.pb-auth-input-group');
        if (confirmInput.value && confirmInput.value !== pwdInput.value) {
          if (confirmGroup) confirmGroup.classList.add('pb-auth-is-invalid');
          if (matchError) {
            matchError.textContent = 'Passwords do not match';
            matchError.classList.add('pb-auth-show');
          }
        } else {
          if (confirmGroup) confirmGroup.classList.remove('pb-auth-is-invalid');
          if (matchError) matchError.classList.remove('pb-auth-show');
        }
      };

      if (confirmInput) {
        confirmInput.addEventListener('input', checkMatch);
        confirmInput.addEventListener('blur', checkMatch);
      }
    },

    /* ==========================================================================
       Wizard Multi-Step Navigation & Step Validation
       ========================================================================== */
    nextStep: function() {
      if (!this.validateCurrentStep()) {
        return;
      }

      if (this.currentStep < this.totalSteps) {
        this.goToStep(this.currentStep + 1);
      }
    },

    prevStep: function() {
      if (this.currentStep > 1) {
        this.goToStep(this.currentStep - 1);
      }
    },

    goToStep: function(stepNum) {
      this.currentStep = stepNum;

      this.wizardSteps.forEach(function(step) {
        step.classList.remove('pb-auth-step--active');
        step.hidden = true;
      });

      const target = document.querySelector('.pb-auth-wizard-step[data-step="' + stepNum + '"]');
      if (target) {
        target.hidden = false;
        target.classList.add('pb-auth-step--active');

        // Focus first field in step for accessibility
        const firstInput = target.querySelector('input:not([type="hidden"]), select');
        if (firstInput) firstInput.focus();
      }

      // Update progress bar & label
      if (this.progressBar) {
        const pct = (stepNum / this.totalSteps) * 100;
        this.progressBar.style.width = pct + '%';
      }

      const stepNames = {
        1: 'Account Setup',
        2: 'Business Details',
        3: 'Delivery Address',
        4: 'Security & Agreement'
      };

      if (this.stepIndicator) {
        this.stepIndicator.innerHTML = 'Step ' + stepNum + ' of ' + this.totalSteps + ' &bull; ' + (stepNames[stepNum] || '');
      }

      this.syncFloatingLabels(target);
    },

    validateCurrentStep: function() {
      let isValid = true;
      let firstInvalid = null;

      const clearError = function(fieldId, errorId) {
        const el = document.getElementById(fieldId);
        const err = document.getElementById(errorId);
        if (el) {
          const group = el.closest('.pb-auth-input-group');
          if (group) group.classList.remove('pb-auth-is-invalid');
        }
        if (err) err.classList.remove('pb-auth-show');
      };

      const setError = function(fieldId, errorId, msg) {
        isValid = false;
        const el = document.getElementById(fieldId);
        const err = document.getElementById(errorId);
        if (el) {
          const group = el.closest('.pb-auth-input-group');
          if (group) group.classList.add('pb-auth-is-invalid');
          if (!firstInvalid) firstInvalid = el;
        }
        if (err) {
          err.textContent = msg;
          err.classList.add('pb-auth-show');
        }
      };

      if (this.currentStep === 1) {
        clearError('pb-auth-reg-firstname', 'error-reg-firstname');
        clearError('pb-auth-reg-lastname', 'error-reg-lastname');
        clearError('pb-auth-reg-email', 'error-reg-email');
        clearError('pb-auth-reg-telephone', 'error-reg-telephone');

        const fn = document.getElementById('pb-auth-reg-firstname');
        if (!fn || !fn.value.trim()) {
          setError('pb-auth-reg-firstname', 'error-reg-firstname', 'First name is required');
        }

        const ln = document.getElementById('pb-auth-reg-lastname');
        if (!ln || !ln.value.trim()) {
          setError('pb-auth-reg-lastname', 'error-reg-lastname', 'Last name is required');
        }

        const em = document.getElementById('pb-auth-reg-email');
        if (!em || !em.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim())) {
          setError('pb-auth-reg-email', 'error-reg-email', 'Please enter a valid work email');
        }

        const tel = document.getElementById('pb-auth-reg-telephone');
        if (tel) {
          const cleanTel = tel.value.replace(/[\s\-\(\)\.]/g, '');
          const tel10 = cleanTel.replace(/^(\+91|91|0)/, '');
          if (!/^[6-9][0-9]{9}$/.test(tel10)) {
            setError('pb-auth-reg-telephone', 'error-reg-telephone', 'Enter a 10-digit mobile number starting with 6-9');
          }
        }
      } else if (this.currentStep === 2) {
        clearError('pb-auth-reg-company', 'error-custom-field-29');
        clearError('pb-auth-reg-business-type', 'error-custom-field-30');
        clearError('pb-auth-reg-gstin', 'error-custom-field-31');

        const comp = document.getElementById('pb-auth-reg-company');
        if (!comp || !comp.value.trim()) {
          setError('pb-auth-reg-company', 'error-custom-field-29', 'Company / Firm name is required');
        }

        const btype = document.getElementById('pb-auth-reg-business-type');
        if (!btype || !btype.value) {
          setError('pb-auth-reg-business-type', 'error-custom-field-30', 'Please select a business type');
        }

        const groupId = document.getElementById('pb-auth-customer-group-id') ? document.getElementById('pb-auth-customer-group-id').value : '1';
        const gstinInput = document.getElementById('pb-auth-reg-gstin');
        const gstinVal = gstinInput ? gstinInput.value.trim() : '';

        // GSTIN is required for Manufacturers (group 3)
        if (groupId === '3' && !gstinVal) {
          setError('pb-auth-reg-gstin', 'error-custom-field-31', 'GSTIN is mandatory for Manufacturers');
        } else if (gstinVal) {
          const check = this.validateGstinChecksum(gstinVal);
          if (!check.valid) {
            setError('pb-auth-reg-gstin', 'error-custom-field-31', check.error);
          }
        }
      } else if (this.currentStep === 3) {
        clearError('pb-auth-reg-address-1', 'error-reg-address-1');
        clearError('pb-auth-reg-postcode', 'error-reg-postcode');
        clearError('pb-auth-reg-city', 'error-reg-city');
        clearError('pb-auth-reg-zone', 'error-reg-zone');

        const a1 = document.getElementById('pb-auth-reg-address-1');
        if (!a1 || a1.value.trim().length < 3) {
          setError('pb-auth-reg-address-1', 'error-reg-address-1', 'Address line 1 must be at least 3 characters');
        }

        const pin = document.getElementById('pb-auth-reg-postcode');
        if (!pin || !/^[1-9][0-9]{5}$/.test(pin.value.trim())) {
          setError('pb-auth-reg-postcode', 'error-reg-postcode', 'Enter a valid 6-digit Indian postal pincode');
        }

        const city = document.getElementById('pb-auth-reg-city');
        if (!city || city.value.trim().length < 2) {
          setError('pb-auth-reg-city', 'error-reg-city', 'City name is required');
        }

        const zone = document.getElementById('pb-auth-reg-zone');
        if (!zone || !zone.value || zone.value === '0') {
          setError('pb-auth-reg-zone', 'error-reg-zone', 'Please select a state or union territory');
        }
      }

      if (firstInvalid) {
        firstInvalid.focus();
      }

      return isValid;
    },

    /* ==========================================================================
       Form Submissions (Login, Register & Forgotten)
       ========================================================================== */
    initFormSubmissions: function() {
      const self = this;

      // Register Wizard Step Buttons
      document.addEventListener('click', function(e) {
        if (e.target.closest('.pb-auth-btn-next-step')) {
          e.preventDefault();
          self.nextStep();
        } else if (e.target.closest('.pb-auth-btn-prev-step')) {
          e.preventDefault();
          self.prevStep();
        }
      });

      // 1. LOGIN FORM SUBMISSION
      if (this.formLogin) {
        this.formLogin.addEventListener('submit', function(e) {
          e.preventDefault();

          const submitBtn = self.formLogin.querySelector('button[type="submit"]');
          const errorAlert = document.getElementById('pb-auth-login-alert');
          const emailInput = self.formLogin.querySelector('input[name="email"]');
          const pwdInput = self.formLogin.querySelector('input[name="password"]');

          if (errorAlert) {
            errorAlert.style.display = 'none';
            errorAlert.textContent = '';
          }

          if (!emailInput || !emailInput.value.trim() || !pwdInput || !pwdInput.value) {
            if (errorAlert) {
              errorAlert.textContent = 'Warning: No match for E-Mail Address and/or Password.';
              errorAlert.style.display = 'block';
            }
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.innerHTML = 'Log in';
            }
            return;
          }

          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<span class="pb-auth-spinner" aria-hidden="true"></span> Signing in...';
          }

          const formData = new FormData(self.formLogin);

          // Ensure redirect param is safe same-origin URL before sending
          const redirectInput = self.formLogin.querySelector('input[name="redirect"]');
          if (redirectInput && redirectInput.value) {
            try {
              const u = new URL(redirectInput.value, window.location.origin);
              if (u.origin === window.location.origin) {
                formData.set('redirect', u.href);
              }
            } catch (err) {
              // ignore invalid url
            }
          }

          fetch(self.formLogin.getAttribute('action'), {
            method: 'POST',
            body: formData,
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
          })
          .then(res => res.json())
          .then(json => {
            if (json.error) {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = 'Log in';
              }
              const warning = (json.error.warning || json.error.error || 'Invalid email or password.');
              if (errorAlert) {
                errorAlert.textContent = warning;
                errorAlert.style.display = 'block';
              }
            } else if (json.redirect) {
              if (submitBtn) {
                submitBtn.innerHTML = '✓ Success! Redirecting...';
                submitBtn.style.background = '#16A34A';
                submitBtn.style.borderColor = '#16A34A';
              }
              setTimeout(() => {
                window.location.href = json.redirect;
              }, 400);
            }
          })
          .catch(err => {
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.innerHTML = 'Log in';
            }
            if (errorAlert) {
              errorAlert.textContent = 'Connection error. Please try again.';
              errorAlert.style.display = 'block';
            }
          });
        });
      }

      // 2. REGISTER FORM SUBMISSION (Step 4 Final Submit)
      if (this.formRegister) {
        this.formRegister.addEventListener('submit', function(e) {
          e.preventDefault();

          if (!self.validateCurrentStep()) return;

          // Step 4 Validations
          const pwd = document.getElementById('pb-auth-reg-password');
          const cpwd = document.getElementById('pb-auth-reg-confirm-password');
          const agree = document.getElementById('pb-auth-reg-agree');
          const pwdErr = document.getElementById('error-reg-password');
          const agreeErr = document.getElementById('error-reg-agree');

          let step4Valid = true;

          if (!pwd || pwd.value.length < 8 || !/[A-Z]/.test(pwd.value) || !/[a-z]/.test(pwd.value) || !/[0-9]/.test(pwd.value)) {
            if (pwdErr) {
              pwdErr.textContent = 'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
              pwdErr.classList.add('pb-auth-show');
            }
            step4Valid = false;
          }

          if (pwd && cpwd && pwd.value !== cpwd.value) {
            const cpwdErr = document.getElementById('error-reg-confirm-password');
            if (cpwdErr) {
              cpwdErr.textContent = 'Passwords do not match.';
              cpwdErr.classList.add('pb-auth-show');
            }
            step4Valid = false;
          }

          if (!agree || !agree.checked) {
            if (agreeErr) {
              agreeErr.textContent = 'You must agree to the Terms of Service & Privacy Policy.';
              agreeErr.classList.add('pb-auth-show');
            }
            step4Valid = false;
          }

          if (!step4Valid) return;

          const submitBtn = self.formRegister.querySelector('button[type="submit"]');
          const generalAlert = document.getElementById('pb-auth-reg-alert');

          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<span class="pb-auth-spinner" aria-hidden="true"></span> Creating account...';
          }
          if (generalAlert) {
            generalAlert.style.display = 'none';
          }

          const formData = new FormData(self.formRegister);

          fetch('index.php?route=extension/poolbuy/auth.register', {
            method: 'POST',
            body: formData,
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
          })
          .then(res => res.json())
          .then(json => {
            if (json.error && Object.keys(json.error).length > 0) {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = 'Create account';
              }

              // Display server-side errors on corresponding fields
              let jumpStep = null;
              for (const key in json.error) {
                if (['firstname', 'lastname', 'email', 'telephone'].indexOf(key) !== -1) {
                  jumpStep = 1;
                } else if (key.indexOf('custom_field') !== -1 && !jumpStep) {
                  jumpStep = 2;
                } else if (['address_1', 'postcode', 'city', 'zone_id'].indexOf(key) !== -1 && !jumpStep) {
                  jumpStep = 3;
                }
                const errDiv = document.getElementById('error-reg-' + key) || document.getElementById('error-' + key.replace('_', '-'));
                if (errDiv) {
                  errDiv.textContent = json.error[key];
                  errDiv.classList.add('pb-auth-show');
                }
              }

              if (jumpStep) {
                self.goToStep(jumpStep);
              }

              if (generalAlert && json.error.general) {
                generalAlert.textContent = json.error.general;
                generalAlert.style.display = 'block';
              }
            } else if (json.approval_pending) {
              // Show approval pending screen
              const card = document.querySelector('.pb-auth-card');
              if (card) {
                card.innerHTML = `
                  <div style="text-align: center; padding: 2rem 1rem;">
                    <div style="width: 64px; height: 64px; background: #EFF6FF; border-radius: 50%; color: #2563EB; font-size: 2rem; display: flex; align-items: center; justify-content: center; margin: 0 auto 1.5rem;">
                      <i class="fa-solid fa-hourglass-half"></i>
                    </div>
                    <h2 style="font-size: 1.45rem; font-weight: 700; margin-bottom: 0.75rem;">Account Submitted for Approval</h2>
                    <p style="color: #64748B; font-size: 0.9rem; line-height: 1.5; margin-bottom: 2rem;">${json.message || 'Thank you for registering as a Manufacturer. Our compliance team verifies GSTIN credentials within 1-2 business days. You will receive an email once approved.'}</p>
                    <a href="index.php?route=common/home" class="pb-auth-btn-primary" style="display: inline-flex; text-decoration: none;">Return to Marketplace</a>
                  </div>
                `;
              }
            } else if (json.redirect) {
              if (submitBtn) {
                submitBtn.innerHTML = '✓ Account Created! Redirecting...';
                submitBtn.style.background = '#16A34A';
                submitBtn.style.borderColor = '#16A34A';
              }
              setTimeout(() => {
                window.location.href = json.redirect;
              }, 400);
            }
          })
          .catch(() => {
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.innerHTML = 'Create account';
            }
            if (generalAlert) {
              generalAlert.textContent = 'Server connection error. Please try again.';
              generalAlert.style.display = 'block';
            }
          });
        });
      }
    }
  };

  // Auto-initialize on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      PoolBuyAuth.init();
    });
  } else {
    PoolBuyAuth.init();
  }

  // Export to window
  window.PoolBuyAuth = PoolBuyAuth;

})(window, document);
