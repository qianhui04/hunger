
import { test, expect } from '@playwright/test';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

test('ST-02-001: Verify complete Dashboard Module', async ({ page }) => {

    // Verify test credentials are configured
    expect(
        ADMIN_EMAIL,
        'ADMIN_EMAIL is missing in .env.test'
    ).toBeTruthy();

    expect(
        ADMIN_PASSWORD,
        'ADMIN_PASSWORD is missing in .env.test'
    ).toBeTruthy();

    // Step 1: Sign in as administrator
    await page.goto('/login');

    await page.locator('input[type="email"]').fill(ADMIN_EMAIL!);
    await page.locator('input[type="password"]').fill(ADMIN_PASSWORD!);

    const dashboardResponsePromise = page.waitForResponse(
        response =>
            response.url().includes('/api/dashboard-metrics') &&
            response.request().method() === 'GET'
    );

    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/dashboard/);

    //Verify actual Dashboard API response
    const dashboardResponse = await dashboardResponsePromise;

    expect(
        dashboardResponse.status(),
        'Dashboard API should return HTTP 200'
    ).toBe(200);

    const dashboardData = await dashboardResponse.json();

    console.log('Dashboard API Response:', JSON.stringify(dashboardData, null, 2));

    // Verify response structure
    expect(dashboardData).toHaveProperty('stats');
    expect(dashboardData).toHaveProperty('chartData');
    expect(dashboardData).toHaveProperty('matrixData');
    expect(dashboardData).toHaveProperty('todayListings');

    // Weekly Food Distribution
    if (dashboardData.chartData.weeklyActivity.length === 0) {
        await expect(
            page.getByText('No portion claims recorded this week.')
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

    // Continue with the remaining Dashboard tests...
});
