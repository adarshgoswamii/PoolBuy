const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const ARTIFACTS_DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'pb-auth-'));
const EDGE_PATH = process.env.CHROMIUM_PATH;
const BASE_URL = new URL(process.env.POOLBUY_URL || 'http://localhost:8309').origin;
if (!['localhost','127.0.0.1'].includes(new URL(BASE_URL).hostname)) throw Error('Local demo only');

const testResults = [];
let totalChecks = 0;
let passedChecks = 0;
let failedChecks = 0;

function recordOverlapResult(viewport, zoom, pageStep, state, overlapsFound, notes = '') {
    totalChecks++;
    const passed = (overlapsFound === 0);
    if (passed) passedChecks++; else failedChecks++;
    const mark = passed ? 'PASS' : 'FAIL';
    testResults.push({
        mark,
        viewport,
        zoom,
        pageStep,
        state,
        overlapsFound,
        notes
    });
    console.log(`[${mark}] [${viewport} @ ${zoom}] ${pageStep} (${state}) | Overlaps: ${overlapsFound} ${notes ? '- ' + notes : ''}`);
    return passed;
}

/**
 * Evaluates all visible fields in the current page/step for label-value collisions,
 * sibling overlaps, icon overlaps, and viewport overflow.
 */
async function auditFieldOverlaps(page) {
    return await page.evaluate(() => {
        const errors = [];
        const visibleFields = Array.from(document.querySelectorAll('.pb-auth-field')).filter(f => {
            if (f.closest('[hidden]')) return false;
            const step = f.closest('.pb-auth-wizard-step');
            if (step && !step.classList.contains('pb-auth-step--active')) return false;
            const panel = f.closest('.pb-auth-panel');
            if (panel && !panel.classList.contains('pb-auth-panel--active')) return false;

            const r = f.getBoundingClientRect();
            const cs = window.getComputedStyle(f);
            return (r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden');
        });

        visibleFields.forEach((field) => {
            const input = field.querySelector('.pb-auth-input, .pb-auth-select');
            const label = field.querySelector('.pb-auth-label');
            const icon = field.querySelector('.pb-auth-field-icon');
            const toggle = field.querySelector('.pb-auth-toggle-pwd');
            const group = field.querySelector('.pb-auth-input-group');

            if (!input || !label || !group) return;

            const inputRect = input.getBoundingClientRect();
            const labelRect = label.getBoundingClientRect();
            const groupRect = group.getBoundingClientRect();

            const isSelect = (input.tagName === 'SELECT');
            const hasVal = isSelect ? (input.value && input.value !== '' && input.value !== '0') : (input.value && input.value.trim().length > 0);
            const isFocused = group.classList.contains('pb-auth-is-focused') || (document.activeElement === input);

            // 1. Physical Clearance between Label and Value Text
            // When field has a value, is focused, or is a select, the label must be raised
            if (hasVal || isFocused || isSelect) {
                const computedStyle = window.getComputedStyle(input);
                const padTop = parseFloat(computedStyle.paddingTop) || 22;
                const valueTextTop = inputRect.top + padTop;
                const labelBottom = labelRect.bottom;
                const gap = valueTextTop - labelBottom;

                // Label bottom must be <= valueTextTop with at least 2px gap
                if (gap < 2) {
                    errors.push({
                        type: 'LABEL_VALUE_COLLISION',
                        field: input.name || input.id,
                        labelBottom,
                        valueTextTop,
                        gap: gap.toFixed(2),
                        requiredGap: 2
                    });
                }

                // Label height must be within bounds (11-15px) without wrapping
                if (labelRect.height > 18) {
                    errors.push({
                        type: 'LABEL_WRAPPED_TO_MULTIPLE_LINES',
                        field: input.name || input.id,
                        labelHeight: labelRect.height
                    });
                }
            }

            // 2. Icon collision: label and value must not sit under left icon
            if (icon) {
                const iconRect = icon.getBoundingClientRect();
                if (labelRect.left < iconRect.right - 1) {
                    errors.push({
                        type: 'LABEL_ICON_COLLISION',
                        field: input.name || input.id,
                        labelLeft: labelRect.left,
                        iconRight: iconRect.right
                    });
                }
            }

            // 3. Right button (eye toggle) collision
            if (toggle) {
                const toggleRect = toggle.getBoundingClientRect();
                if (labelRect.right > toggleRect.left + 1) {
                    errors.push({
                        type: 'LABEL_TOGGLE_COLLISION',
                        field: input.name || input.id,
                        labelRight: labelRect.right,
                        toggleLeft: toggleRect.left
                    });
                }
            }

            // 4. Group height verification (min 48px)
            if (groupRect.height < 47) {
                errors.push({
                    type: 'FIELD_TOO_SHORT',
                    field: input.name || input.id,
                    height: groupRect.height
                });
            }
        });

        // 5. Sibling field collisions
        for (let i = 0; i < visibleFields.length; i++) {
            const r1 = visibleFields[i].getBoundingClientRect();
            for (let j = i + 1; j < visibleFields.length; j++) {
                const r2 = visibleFields[j].getBoundingClientRect();
                const xOverlap = Math.max(0, Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left));
                const yOverlap = Math.max(0, Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top));
                if (xOverlap > 2 && yOverlap > 2) {
                    errors.push({
                        type: 'SIBLING_FIELD_OVERLAP',
                        fieldA: visibleFields[i].querySelector('input, select')?.name || i,
                        fieldB: visibleFields[j].querySelector('input, select')?.name || j,
                        xOverlap,
                        yOverlap
                    });
                }
            }
        }

        // 6. Action button visibility in the active view
        let actionBtn = null;
        const activePanel = document.querySelector('.pb-auth-panel.pb-auth-panel--active');
        if (activePanel) {
            const activeStep = activePanel.querySelector('.pb-auth-wizard-step.pb-auth-step--active');
            if (activeStep) {
                actionBtn = activeStep.querySelector('.pb-auth-btn-primary');
            } else {
                actionBtn = activePanel.querySelector('.pb-auth-btn-primary, #btn-login-submit');
            }
        } else {
            actionBtn = document.querySelector('#btn-forgotten-submit, #btn-reset-submit, .pb-auth-btn-primary');
        }

        let btnVisible = true;
        if (actionBtn) {
            const bRect = actionBtn.getBoundingClientRect();
            if (bRect.bottom > window.innerHeight + 1 || bRect.height === 0) {
                btnVisible = false;
                errors.push({
                    type: 'BUTTON_CUT_OFF',
                    btnBottom: bRect.bottom,
                    windowHeight: window.innerHeight
                });
            }
        }

        // 7. Page scroll
        const root = document.documentElement;
        if (root.scrollHeight > window.innerHeight && window.innerHeight >= 600) {
            errors.push({
                type: 'PAGE_VERTICAL_SCROLL',
                scrollHeight: root.scrollHeight,
                innerHeight: window.innerHeight
            });
        }

        return { errors, visibleFieldCount: visibleFields.length, btnVisible };
    });
}

// Keep layout tests independent of the external postal service.
async function demoContext(browser, options) {
    const ctx = await browser.newContext(options);
    await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== BASE_URL) return route.abort();
        if (url.searchParams.get('route') === 'extension/poolbuy/auth.pincode') {
            return route.fulfill({json:{success:true, city:'Chengalpattu', state:'Tamil Nadu', zone_id:1503}});
        }
        return route.continue();
    });
    return ctx;
}

async function run() {
    console.log('Starting PoolBuy Automated Auth Text Overlap & Collision Verification...\n');

    const browser = await chromium.launch({
        headless: true,
        executablePath: EDGE_PATH
    });

    const viewports = [
        { name: '1366x657', width: 1366, height: 657, desc: 'Primary laptop (target)' },
        { name: '1280x600', width: 1280, height: 600, desc: 'Small laptop' },
        { name: '1440x760', width: 1440, height: 760, desc: 'Desktop' },
        { name: '1536x730', width: 1536, height: 730, desc: 'FHD Scaled Laptop' },
        { name: '1920x940', width: 1920, height: 940, desc: 'Full HD' },
        { name: '768x1024', width: 768, height: 1024, desc: 'Tablet' },
        { name: '375x667', width: 375, height: 667, isMobile: true, desc: 'Mobile portrait' },
        { name: '375x560', width: 375, height: 560, isMobile: true, desc: 'Small mobile / keyboard' }
    ];

    const zoomLevels = [
        { label: '100%', scale: 1.0 },
        { label: '125%', scale: 1.25 }
    ];

    for (const zl of zoomLevels) {
        console.log(`\n======================================================`);
        console.log(`TESTING ZOOM LEVEL: ${zl.label}`);
        console.log(`======================================================`);

        for (const vp of viewports) {
            const effW = Math.round(vp.width / zl.scale);
            const effH = Math.round(vp.height / zl.scale);

            const context = await demoContext(browser, {
                viewport: { width: effW, height: effH },
                deviceScaleFactor: zl.scale,
                isMobile: !!vp.isMobile
            });
            const page = await context.newPage();

            // -----------------------------------------------------------------
            // 1. LOGIN: Empty, Focused, Filled, Error States
            // -----------------------------------------------------------------
            await page.goto(`${BASE_URL}/index.php?route=account/login`, { waitUntil: 'networkidle' });
            let audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Login', 'Empty', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Focused State
            await page.focus('#input-login-email');
            await page.waitForTimeout(200);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Login', 'Focused', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Filled State (Long Value Stress Test)
            await page.fill('#input-login-email', 'rajesh.venkateshwara.procurement.director@shrivenkateshwaraindustries.test');
            await page.fill('#input-login-password', 'SecretPassword123!@#');
            await page.waitForTimeout(200);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Login', 'Filled Long Value', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Error State
            await page.fill('#input-login-email', '');
            await page.fill('#input-login-password', '');
            await page.click('#btn-login-submit');
            await page.waitForTimeout(300);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Login', 'Error State', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // -----------------------------------------------------------------
            // 2. REGISTER STEP 1
            // -----------------------------------------------------------------
            await page.goto(`${BASE_URL}/index.php?route=account/register`, { waitUntil: 'networkidle' });
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 1', 'Empty', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Trigger Errors on Step 1
            await page.click('.pb-auth-wizard-step[data-step="1"] .pb-auth-btn-next-step');
            await page.waitForTimeout(200);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 1', 'Validation Errors Shown', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Fill Step 1 with Long Values
            await page.fill('#pb-auth-reg-firstname', 'Rajeshkumar-Siddharth');
            await page.fill('#pb-auth-reg-lastname', 'Venkatanarasimharaju');
            await page.fill('#pb-auth-reg-email', `rajesh.siddharth.${Date.now()}@shrivenkateshwara.test`);
            await page.fill('#pb-auth-reg-telephone', '9876543210');
            await page.waitForTimeout(200);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 1', 'Filled Long Values', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Proceed to Step 2
            await page.click('.pb-auth-wizard-step[data-step="1"] .pb-auth-btn-next-step');
            await page.waitForTimeout(300);

            // -----------------------------------------------------------------
            // 3. REGISTER STEP 2
            // -----------------------------------------------------------------
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 2', 'Initial (Select with Empty Value)', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Fill Step 2 with Company, Select Business Type, Valid GSTIN
            await page.fill('#pb-auth-reg-company', 'Shri Venkateshwara Industrial Valves & Heavy Machinery Manufacturing Pvt Ltd');
            await page.selectOption('#pb-auth-reg-business-type', '48');
            await page.fill('#pb-auth-reg-gstin', '27AAPFU0939F1ZV');
            await page.waitForTimeout(200);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 2', 'Filled (GSTIN Verified + Select Value)', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Proceed to Step 3
            await page.click('.pb-auth-wizard-step[data-step="2"] .pb-auth-btn-next-step');
            await page.waitForTimeout(300);

            // -----------------------------------------------------------------
            // 4. REGISTER STEP 3 (Target of Reported Issue)
            // -----------------------------------------------------------------
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 3', 'Empty (State/UT Label Raised)', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Fill Step 3 with Long Address
            await page.fill('#pb-auth-reg-address-1', 'Survey No. 452/3, Building B, Sector 18, Opp. Reliance Petrochemical Terminal, MIDC');
            await page.fill('#pb-auth-reg-address-2', 'Near Fire Station & Water Treatment Plant, Phase 2 Industrial Corridor');

            // SPECIFIC PINCODE REGRESSION: 603203 gives Kanchipuram, Tamil Nadu
            await Promise.all([
                page.waitForResponse(res => res.url().includes('auth.pincode') && res.status() === 200),
                page.fill('#pb-auth-reg-postcode', '603203')
            ]);
            await page.waitForTimeout(300);

            // Verify State / UT value
            const zoneVal = await page.$eval('#pb-auth-reg-zone', el => el.value);
            const zoneText = await page.$eval('#pb-auth-reg-zone', el => el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : '');

            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 3', 'Pincode Auto-Filled (Tamil Nadu & City)', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : `Zone: ${zoneText} (${zoneVal})`);

            // Back-then-Forward Persistence Check
            await page.click('.pb-auth-wizard-step[data-step="3"] .pb-auth-btn-prev-step');
            await page.waitForTimeout(300);
            await page.click('.pb-auth-wizard-step[data-step="2"] .pb-auth-btn-next-step');
            await page.waitForTimeout(300);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 3', 'Restored After Back-Then-Forward', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Browser Autofill Simulation Check (dispatch animationstart hook)
            await page.evaluate(() => {
                const city = document.querySelector('#pb-auth-reg-city');
                if (city) {
                    city.value = 'Chennai Suburban';
                    city.dispatchEvent(new AnimationEvent('animationstart', { animationName: 'pbAutoFillStart', bubbles: true }));
                }
            });
            await page.waitForTimeout(200);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 3', 'Autofill Animation Hook Verified', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            if (vp.name === '1366x657' && zl.label === '100%') {
                await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'overlap_step3_pincode_autofilled_1366.png'), fullPage: false });
            }

            // Proceed to Step 4
            await page.click('.pb-auth-wizard-step[data-step="3"] .pb-auth-btn-next-step');
            await page.waitForTimeout(300);

            // -----------------------------------------------------------------
            // 5. REGISTER STEP 4
            // -----------------------------------------------------------------
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 4', 'Empty', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // Password Filled & Strength Checked
            await page.fill('#pb-auth-reg-password', 'ShriVenkateshwara2026!#');
            await page.fill('#pb-auth-reg-confirm-password', 'ShriVenkateshwara2026!#');
            await page.check('#pb-auth-reg-agree');
            await page.waitForTimeout(200);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Register Step 4', 'Filled (Passwords + Checkbox)', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            // -----------------------------------------------------------------
            // 6. FORGOTTEN PASSWORD
            // -----------------------------------------------------------------
            await page.goto(`${BASE_URL}/index.php?route=account/forgotten`, { waitUntil: 'networkidle' });
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Forgotten Password', 'Empty', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            await page.fill('#input-email', 'director.procurement@shrivenkateshwara.test');
            await page.waitForTimeout(200);
            audit = await auditFieldOverlaps(page);
            recordOverlapResult(vp.name, zl.label, 'Forgotten Password', 'Filled Long Email', audit.errors.length, audit.errors.length ? JSON.stringify(audit.errors) : '');

            await context.close();
        }
    }

    // =========================================================================
    // VISUAL VERIFICATION SCREENSHOTS
    // =========================================================================
    console.log(`\n======================================================`);
    console.log(`CAPTURING DETAILED VERIFICATION SCREENSHOTS`);
    console.log(`======================================================`);

    const shotContext = await demoContext(browser, { viewport: { width: 1366, height: 657 } });
    const shotPage = await shotContext.newPage();

    // 1. Step 3 Filled with Pincode
    await shotPage.goto(`${BASE_URL}/index.php?route=account/register`, { waitUntil: 'networkidle' });
    await shotPage.fill('#pb-auth-reg-firstname', 'Rajesh');
    await shotPage.fill('#pb-auth-reg-lastname', 'Sharma');
    await shotPage.fill('#pb-auth-reg-email', 'rajesh.sharma@example.com');
    await shotPage.fill('#pb-auth-reg-telephone', '9876543210');
    await shotPage.click('.pb-auth-wizard-step[data-step="1"] .pb-auth-btn-next-step');
    await shotPage.waitForTimeout(250);

    await shotPage.fill('#pb-auth-reg-company', 'Sharma Industrial Valves Pvt Ltd');
    await shotPage.selectOption('#pb-auth-reg-business-type', '48');
    await shotPage.fill('#pb-auth-reg-gstin', '27AAPFU0939F1ZV');
    await shotPage.click('.pb-auth-wizard-step[data-step="2"] .pb-auth-btn-next-step');
    await shotPage.waitForTimeout(250);

    await shotPage.fill('#pb-auth-reg-address-1', 'Plot 45, MIDC Industrial Area, Phase 2');
    await shotPage.fill('#pb-auth-reg-address-2', 'Opp. Central Water Tower');
    await Promise.all([
        shotPage.waitForResponse(res => res.url().includes('auth.pincode') && res.status() === 200),
        shotPage.fill('#pb-auth-reg-postcode', '603203')
    ]);
    await shotPage.waitForTimeout(500);

    await shotPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'overlap_step3_filled_autofill_after.png'), fullPage: false });

    // 2. Focused & Error States
    await shotPage.goto(`${BASE_URL}/index.php?route=account/login`, { waitUntil: 'networkidle' });
    await shotPage.focus('#input-login-email');
    await shotPage.waitForTimeout(200);
    await shotPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'overlap_login_focused_state.png'), fullPage: false });

    await shotPage.click('#btn-login-submit');
    await shotPage.waitForTimeout(300);
    await shotPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'overlap_login_error_state.png'), fullPage: false });

    // 3. Mobile View (375x667)
    await shotContext.close();
    const mobContext = await demoContext(browser, { viewport: { width: 375, height: 667 }, isMobile: true });
    const mobPage = await mobContext.newPage();
    await mobPage.goto(`${BASE_URL}/index.php?route=account/register`, { waitUntil: 'networkidle' });
    await mobPage.screenshot({ path: path.join(ARTIFACTS_DIR, 'overlap_mobile_step1.png'), fullPage: false });
    await mobContext.close();

    await browser.close();
    if (failedChecks) process.exitCode = 1;

    console.log(`\n======================================================`);
    console.log(`TOTAL OVERLAP CHECKS: ${totalChecks}`);
    console.log(`PASSED: ${passedChecks} | FAILED: ${failedChecks}`);
    console.log(`======================================================`);

    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'auth_overlap_results.json'), JSON.stringify(testResults, null, 2));
}

run().catch(err => {
    console.error('Fatal Overlap Verification Error:', err);
    process.exit(1);
});
