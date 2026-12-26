
import { test, expect } from '@playwright/test';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

test('ST-02-001: Verify complete Dashboard Module', async ({ page }) => {

    // =====================================================
    // PRECONDITION: Verify test credentials
    // =====================================================

    expect(
        ADMIN_EMAIL,
        'ADMIN_EMAIL is missing in .env.test'
    ).toBeTruthy();

    expect(
        ADMIN_PASSWORD,
        'ADMIN_PASSWORD is missing in .env.test'
    ).toBeTruthy();

    // =====================================================
    // STEP 1: Sign in as administrator
    // =====================================================

    await page.goto('/login');

    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();

    await page.locator('input[type="email"]').fill(ADMIN_EMAIL!);
    await page.locator('input[type="password"]').fill(ADMIN_PASSWORD!);

    const loginResponses: string[] = [];
    const pageErrors: string[] = [];

    page.on('response', async (response) => {
        if (
            response.url().includes('auth/v1/token') ||
            response.url().includes('/api/')
        ) {
            let body = '';

            try {
                body = await response.text();
            } catch {
                body = 'Unable to read response body';
            }

            loginResponses.push(
                `Status: ${response.status()}\nURL: ${response.url()}\nBody: ${body}`
            );
        }
    });

    page.on('pageerror', error => {
        pageErrors.push(error.message);
    });

    // Monitor Dashboard API before login
    const dashboardResponsePromise = page.waitForResponse(
        response =>
            response.url().includes('/api/dashboard-metrics') &&
            response.request().method() === 'GET',
        { timeout: 20000 }
    );

    // Sign in once
    await page.getByRole('button', { name: 'Sign In' }).click();

    // Wait for login result
    await page.waitForTimeout(3000);

    // Print diagnostics before URL assertion
    console.log('========== LOGIN DIAGNOSTICS ==========');
    console.log('Current URL:', page.url());
    console.log('Login/API Responses:', loginResponses);
    console.log('Browser Errors:', pageErrors);
    console.log('Visible Page Content:', await page.locator('body').innerText());
    console.log('=======================================');

    // Verify successful login
    await expect(page).toHaveURL(/dashboard/, {
        timeout: 10000
    });

    // Retrieve Dashboard API response
    const dashboardResponse = await dashboardResponsePromise;

    expect(
        dashboardResponse.status(),
        'Dashboard API should return HTTP 200'
    ).toBe(200);

    const dashboardData = await dashboardResponse.json();

    console.log(
        'Dashboard API Response:',
        JSON.stringify(dashboardData, null, 2)
    );


    console.log('Login/API responses:', loginResponses);

    console.log(
        'Dashboard API Response:',
        JSON.stringify(dashboardData, null, 2)
    );


    // =====================================================
    // VERIFY DASHBOARD API RESPONSE STRUCTURE
    // =====================================================

    expect(dashboardData).toHaveProperty('stats');
    expect(dashboardData).toHaveProperty('chartData');
    expect(dashboardData).toHaveProperty('matrixData');
    expect(dashboardData).toHaveProperty('todayListings');

    expect(dashboardData.chartData).toHaveProperty('weeklyActivity');
    expect(dashboardData.chartData).toHaveProperty('foodTypeDistribution');
    expect(dashboardData.chartData).toHaveProperty('locationActivity');


    // =====================================================
    // STEP 2: Verify Dashboard Overview
    // =====================================================

    await expect(
        page.getByRole('heading', { name: 'Dashboard Overview' })
    ).toBeVisible();


    // =====================================================
    // STEP 3–7: Verify Dashboard Statistics
    // =====================================================

    const dashboardStatLabels = [
        'Total Food Listings',
        'Total Pax Distributed',
        'Total Users',
        'Food Saved',
        'Violated Listings'
    ];

    for (const label of dashboardStatLabels) {
        await expect(
            page.getByText(label, { exact: true })
        ).toBeVisible();
    }

    // Verify Food Saved displays the kg unit
    await expect(
        page.getByText(/kg/i).first()
    ).toBeVisible();


    // =====================================================
    // STEP 8: Verify Today's Overview
    // =====================================================

    await expect(
        page.getByText("Today's Overview", { exact: true })
    ).toBeVisible();

    const todayOverviewLabels = [
        'Active Listings',
        'Available Pax',
        'Expiring Soon'
    ];

    for (const label of todayOverviewLabels) {
        await expect(
            page.getByText(label, { exact: true })
        ).toBeVisible();
    }


    // =====================================================
    // STEP 9–10: Verify Weekly Food Distribution
    // =====================================================

    await expect(
        page.getByText('Weekly Food Distribution', { exact: true })
    ).toBeVisible();

    const hasWeeklyActivity =
        dashboardData.chartData.weeklyActivity.some(
            (day: any) =>
                day.listings > 0 ||
                day.shared > 0 ||
                day.claimed > 0
        );

    if (!hasWeeklyActivity) {
        await expect(
            page.getByText(
                'No food distribution activity recorded for this week.'
            )
        ).toBeVisible();
    } else {
        expect(
            dashboardData.chartData.weeklyActivity.length
        ).toBeGreaterThan(0);
    }


    // =====================================================
    // STEP 11: Verify Food Type Proportions
    // =====================================================

    await expect(
        page.getByText('Food Type Proportions', { exact: true })
    ).toBeVisible();

    if (dashboardData.chartData.foodTypeDistribution.length === 0) {
        await expect(
            page.getByText('No category entries tracked this week')
        ).toBeVisible();
    } else {
        expect(
            dashboardData.chartData.foodTypeDistribution.length
        ).toBeGreaterThan(0);
    }


    // =====================================================
    // STEP 12: Verify Most Active Locations
    // =====================================================

    await expect(
        page.getByText('Most Active Locations', { exact: true })
    ).toBeVisible();

    if (dashboardData.chartData.locationActivity.length === 0) {
        await expect(
            page.getByText('No listings positions tracked this week')
        ).toBeVisible();
    } else {
        expect(
            dashboardData.chartData.locationActivity.length
        ).toBeGreaterThan(0);
    }


    // =====================================================
    // STEP 13–14: Verify Collection Success Matrix
    // =====================================================

    await expect(
        page.getByText('Collection Success by Day and Time', {
            exact: true
        })
    ).toBeVisible();

    expect(dashboardData.matrixData).toHaveLength(7);

    const matrixSlots = ['08:00', '12:00', '17:00'] as const;

    for (const dayData of dashboardData.matrixData) {

        expect(dayData).toHaveProperty('day');

        for (const slot of matrixSlots) {

            expect(dayData).toHaveProperty(slot);

            const value = dayData[slot];

            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(100);

            // Locate the percentage cell within its weekday row
            const dayLabel = page.getByText(dayData.day, {
                exact: true
            });

            // Find the weekday label's nearest grid row
            const dayRow = page
                .locator('div.grid')
                .filter({
                    has: dayLabel
                })
                .last();

            const cell = dayRow.getByText(`${value}%`, {
                exact: true
            });

            await expect(cell).toBeVisible();

            await expect(cell).toBeVisible();

            // Verify heatmap colour based on percentage
            const expectedBackground =
                value === 0
                    ? 'rgb(248, 250, 252)'
                    : value >= 85
                        ? 'rgb(27, 94, 32)'
                        : value >= 60
                            ? 'rgb(46, 125, 50)'
                            : value >= 40
                                ? 'rgb(102, 187, 106)'
                                : 'rgb(232, 245, 233)';

            await expect(cell).toHaveCSS(
                'background-color',
                expectedBackground
            );
        }
    }


    // =====================================================
    // STEP 15–16: Verify Today's Active Listings Table
    // =====================================================

    await expect(
        page.getByText(/Today's Active Listings/)
    ).toBeVisible();

    const tableHeaders = [
        'Event',
        'Food Type',
        'Total Pax',
        'Remaining',
        'Status',
        'Location',
        'Pickup Start'
    ];

    if (dashboardData.todayListings.length > 0) {

        // Verify table headers
        for (const header of tableHeaders) {
            await expect(
                page.getByRole('columnheader', {
                    name: header,
                    exact: true
                })
            ).toBeVisible();
        }

    } else {

        // Verify empty state when no listing exists today
        await expect(
            page.getByText(
                'No active food distributions posted yet today.'
            )
        ).toBeVisible();
    }


    // =====================================================
    // STEP 17–20: Verify Listing Details and Navigation
    // =====================================================

    if (dashboardData.todayListings.length > 0) {

        const listing = dashboardData.todayListings[0];

        // Locate listing row using actual API data
        const listingRow = page
            .getByRole('row')
            .filter({ hasText: listing.event_name });

        await expect(listingRow).toBeVisible();

        // Verify listing information
        await expect(
            listingRow.getByRole('cell').nth(0)
        ).toContainText(listing.event_name);

        await expect(
            listingRow.getByRole('cell').nth(1)
        ).toContainText(listing.food_type || 'Others');

        await expect(
            listingRow.getByRole('cell').nth(2)
        ).toContainText(`${listing.pax_total} portions`);

        await expect(
            listingRow.getByRole('cell').nth(3)
        ).toContainText(`${listing.pax_remaining || 0} left`);


        // STEP 17: Verify Pickup Start uses 12-hour format
        const pickupStartCell = listingRow.getByRole('cell').nth(6);

        await expect(pickupStartCell).toContainText(
            /\b\d{1,2}:\d{2}\s?(AM|PM)\b/i
        );


        // STEP 18: Verify status label and pill colour
        const expectedStatus = {
            available: {
                label: 'Available',
                background: 'rgb(232, 245, 233)',
                color: 'rgb(46, 125, 50)'
            },
            not_available: {
                label: 'Not Available',
                background: 'rgb(245, 245, 245)',
                color: 'rgb(158, 158, 158)'
            },
            suspended: {
                label: 'Suspended',
                background: 'rgb(255, 235, 238)',
                color: 'rgb(198, 40, 40)'
            }
        } as const;

        const status =
            expectedStatus[
            listing.status as keyof typeof expectedStatus
            ] || expectedStatus.available;

        const statusBadge = listingRow.getByText(
            status.label,
            { exact: true }
        );

        await expect(statusBadge).toBeVisible();

        await expect(statusBadge).toHaveCSS(
            'background-color',
            status.background
        );

        await expect(statusBadge).toHaveCSS(
            'color',
            status.color
        );


        // STEP 19: Click listing and verify navigation
        await listingRow.click();

        await expect(page).toHaveURL(
            new RegExp(`/food-listings/${listing.id}$`)
        );


        // STEP 20: Return to Dashboard
        const returnDashboardResponsePromise = page.waitForResponse(
            response =>
                response.url().includes('/api/dashboard-metrics') &&
                response.request().method() === 'GET' &&
                response.status() === 200
        );

        await page.goBack();

        await expect(page).toHaveURL(/dashboard/);

        const returnDashboardResponse =
            await returnDashboardResponsePromise;

        const returnedData = await returnDashboardResponse.json();

        // Verify Dashboard data is retrieved again
        expect(returnedData).toHaveProperty('stats');
        expect(returnedData).toHaveProperty('chartData');
        expect(returnedData).toHaveProperty('matrixData');
        expect(returnedData).toHaveProperty('todayListings');

        await expect(
            page.getByRole('heading', {
                name: 'Dashboard Overview'
            })
        ).toBeVisible();

        await expect(
            page.getByText(listing.event_name, { exact: true })
        ).toBeVisible();

    } else {

        console.log(
            'Listing navigation steps skipped: no listings created today.'
        );
    }


    // =====================================================
    // STEP 21: Verify Empty States
    // =====================================================

    // Weekly Distribution
    if (!hasWeeklyActivity) {
        await expect(
            page.getByText(
                'No food distribution activity recorded for this week.'
            )
        ).toBeVisible();
    }

    // Food Type Proportions
    if (dashboardData.chartData.foodTypeDistribution.length === 0) {
        await expect(
            page.getByText('No category entries tracked this week')
        ).toBeVisible();
    }

    // Most Active Locations
    if (dashboardData.chartData.locationActivity.length === 0) {
        await expect(
            page.getByText('No listings positions tracked this week')
        ).toBeVisible();
    }

    // Today's Active Listings
    if (dashboardData.todayListings.length === 0) {
        await expect(
            page.getByText(
                'No active food distributions posted yet today.'
            )
        ).toBeVisible();
    }


    // =====================================================
    // CAPTURE SYSTEM TESTING EVIDENCE
    // =====================================================

    await page.screenshot({
        path: 'test-results/ST-02-001-dashboard.png',
        fullPage: true
    });

});
