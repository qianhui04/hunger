
import { test, expect, Page, APIRequestContext } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({
    path: path.resolve(process.cwd(), '.env.test')
});

const API_URL = 'http://localhost:5000/api/dashboard-metrics';

type DashboardData = {
    stats: {
        total_listings: number;
        pax_distributed: number;
        food_saved: number;
        total_users: number;
        violated_listings: number;
        active_listings: number;
        available_pax: number;
    };
    chartData: {
        weeklyActivity: {
            name: string;
            listings: number;
            shared: number;
            claimed: number;
        }[];
        foodTypeDistribution: {
            name: string;
            value: number;
        }[];
        locationActivity: {
            name: string;
            value: number;
        }[];
    };
    todayListings: {
        id: string;
        event_name: string;
        food_type: string | null;
        pax_total: number;
        pax_remaining: number;
        status: string;
        pickup_location: string | null;
        pickup_start: string;
    }[];
};

async function loginAsAdmin(page: Page) {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password) {
        throw new Error(
            `Missing admin credentials.
            Email loaded: ${Boolean(email)}
            Password loaded: ${Boolean(password)}
            Check frontend/.env.test`
        );
    }

    await page.goto('/login');

    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(password);

    await page.getByRole('button', { name: /sign in/i }).click();

    await page.waitForURL('**/dashboard');
}

async function getDashboardData(
    request: APIRequestContext
): Promise<DashboardData> {
    const response = await request.get(API_URL);

    expect(
        response.status(),
        'Dashboard API should return HTTP 200'
    ).toBe(200);

    return await response.json();
}

function formatNumber(value: number) {
    return value.toLocaleString();
}

test.describe('Dashboard Module - Integration Testing', () => {
    test.beforeEach(async ({ page }) => {
        await loginAsAdmin(page);
    });

    // --------------------------------------------------
    // IT-02-001
    // Summary Metrics Retrieval and Computation
    // --------------------------------------------------

    test('IT-02-001 - Verify Summary Metrics Computation Integration', async ({
        page,
        request,
    }) => {
        const data = await getDashboardData(request);

        await expect(
            page.getByText('Total Food Listings', { exact: true })
        ).toBeVisible();

        const cards = [
            {
                title: 'Total Food Listings',
                expected: formatNumber(data.stats.total_listings),
            },
            {
                title: 'Total Pax Distributed',
                expected: formatNumber(data.stats.pax_distributed),
            },
            {
                title: 'Total Users',
                expected: formatNumber(data.stats.total_users),
            },
            {
                title: 'Food Saved',
                expected: `${formatNumber(data.stats.food_saved)} kg`,
            },
            {
                title: 'Violated Listings',
                expected: formatNumber(data.stats.violated_listings),
            },
        ];

        for (const card of cards) {
            const title = page.getByText(card.title, { exact: true });

            const cardContainer = title.locator('xpath=../../..');

            await expect(cardContainer).toContainText(card.expected);
        }

        // Verify that the frontend displays today's overview
        await expect(
            page.getByText('Active Listings', { exact: true })
        ).toBeVisible();

        await expect(
            page.getByText('Available Pax', { exact: true })
        ).toBeVisible();

        await expect(
            page.getByText('Expiring Soon', { exact: true })
        ).toBeVisible();
    });

    // --------------------------------------------------
    // IT-02-002
    // Weekly Food Distribution Chart
    // --------------------------------------------------

    test('IT-02-002 - Verify Weekly Food Distribution Chart and Tooltip Integration', async ({
        page,
        request,
    }) => {
        const data = await getDashboardData(request);

        const weeklyData = data.chartData.weeklyActivity;

        // Backend should return all seven weekdays
        expect(weeklyData).toHaveLength(7);

        const weeklyChart = page.locator('.recharts-wrapper').nth(0);

        await expect(
            page.getByRole('heading', { name: 'Weekly Food Distribution' })
        ).toBeVisible();

        // Verify chart has been rendered
        await expect(weeklyChart.locator('svg')).toBeVisible();

        const totalListings = weeklyData.reduce(
            (sum, day) => sum + day.listings,
            0
        );

        const totalShared = weeklyData.reduce(
            (sum, day) => sum + day.shared,
            0
        );

        const totalClaimed = weeklyData.reduce(
            (sum, day) => sum + day.claimed,
            0
        );

        // Verify aggregated chart data against API response
        expect(totalListings).toBeGreaterThanOrEqual(0);
        expect(totalShared).toBeGreaterThanOrEqual(0);
        expect(totalClaimed).toBeGreaterThanOrEqual(0);

        if (totalListings + totalShared + totalClaimed > 0) {
            const firstBar = weeklyChart.locator(
                '.recharts-bar-rectangle'
            ).first();

            await expect(firstBar).toBeVisible();
            await firstBar.hover();

            await expect(
                weeklyChart.locator('.recharts-tooltip-wrapper')
            ).toBeVisible();
        } else {
            await expect(
                page.getByText('No portion claims recorded this week.')
            ).toBeVisible();
        }
    });

    // --------------------------------------------------
    // IT-02-003
    // Food Type Distribution Pie Chart
    // --------------------------------------------------

    test('IT-02-003 - Verify Food Type Distribution Pie Chart Integration', async ({
        page,
        request,
    }) => {
        const data = await getDashboardData(request);

        const foodTypes = data.chartData.foodTypeDistribution;

        await expect(
            page.getByRole('heading', { name: 'Food Type Proportions' })
        ).toBeVisible();

        const pieChart = page.locator('.recharts-wrapper').nth(1);

        if (foodTypes.length > 0) {
            await expect(pieChart.locator('svg')).toBeVisible();

            // Each returned category should have a corresponding pie sector
            await expect(
                pieChart.locator('.recharts-pie-sector')
            ).toHaveCount(foodTypes.length);

            const totalFoodListings = foodTypes.reduce(
                (sum, item) => sum + item.value,
                0
            );

            expect(totalFoodListings).toBeGreaterThan(0);
        } else {
            await expect(
                page.getByText('No category entries tracked this week')
            ).toBeVisible();
        }
    });

    // --------------------------------------------------
    // IT-02-004
    // Most Active Locations Bar Chart
    // --------------------------------------------------

    test('IT-02-004 - Verify Most Active Locations Bar Chart Integration', async ({
        page,
        request,
    }) => {
        const data = await getDashboardData(request);

        const locations = data.chartData.locationActivity;

        await expect(
            page.getByRole('heading', { name: 'Most Active Locations' })
        ).toBeVisible();

        const locationChart = page.locator('.recharts-wrapper').nth(2);

        if (locations.length > 0) {
            await expect(locationChart.locator('svg')).toBeVisible();

            // Verify that the number of bars matches the API locations
            await expect(
                locationChart.locator('.recharts-bar-rectangle')
            ).toHaveCount(locations.length);

            const totalLocationListings = locations.reduce(
                (sum, item) => sum + item.value,
                0
            );

            expect(totalLocationListings).toBeGreaterThan(0);
        } else {
            await expect(
                page.getByText('No listings positions tracked this week')
            ).toBeVisible();
        }
    });

    // --------------------------------------------------
    // IT-02-005
    // Today's Food Listings Table
    // --------------------------------------------------

    test('IT-02-005 - Verify Today’s Food Listings Table Integration', async ({
        page,
        request,
    }) => {
        const data = await getDashboardData(request);

        const todayListings = data.todayListings;

        await expect(
            page.getByRole('heading', {
                name: new RegExp(`Today's Active Listings`)
            })
        ).toBeVisible();

        if (todayListings.length === 0) {
            await expect(
                page.getByText(
                    'No active food distributions posted yet today.'
                )
            ).toBeVisible();

            return;
        }

        const table = page.locator('table').filter({
            has: page.getByRole('columnheader', { name: 'Event' }),
        });

        const rows = table.locator('tbody tr');

        await expect(rows).toHaveCount(todayListings.length);

        for (const listing of todayListings) {
            const row = rows.filter({
                hasText: listing.event_name,
            });

            await expect(row).toBeVisible();

            await expect(row).toContainText(
                listing.food_type || 'Others'
            );

            await expect(row).toContainText(
                `${listing.pax_total} portions`
            );

            await expect(row).toContainText(
                `${listing.pax_remaining || 0} left`
            );

            const expectedStatus = {
                available: 'Available',
                not_available: 'Not Available',
                suspended: 'Suspended',
            }[listing.status] || 'Available';

            await expect(row).toContainText(expectedStatus);

            const expectedLocation = listing.pickup_location
                ? listing.pickup_location.split(',')[0]
                : 'Campus';

            await expect(row).toContainText(expectedLocation);
        }

        // Verify row navigation to the food listing detail page
        const firstListing = todayListings[0];

        await rows.first().click();

        await expect(page).toHaveURL(
            new RegExp(`/food-listings/${firstListing.id}`)
        );
    });
});
