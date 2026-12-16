
import { test, expect, Page, Response } from '@playwright/test';

interface LocationRecord {
    id: string;
    event_name: string;
    location: string;
    pax_total: number;
    pax_remaining: number;
    pax_reserved: number;
    pax_collected: number;
    reservation_rate: number;
    fulfillment_rate: number;
    lat: number | null;
    lng: number | null;
    status: string;
}

interface LocationAnalyticsResponse {
    locations: LocationRecord[];
    metrics: {
        availableEvent: number;
        avgReservationRate: string;
        avgFulfillmentRate: string;
        totalPaxDistributed: number;
    };
}

// --------------------------------------------------
// Shared helper functions
// --------------------------------------------------

async function loginAsAdmin(page: Page) {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password) {
        throw new Error(
            'ADMIN_EMAIL or ADMIN_PASSWORD is missing from .env.test'
        );
    }

    await page.goto('/login');

    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(password);

    await page.getByRole('button', { name: /sign in/i }).click();

    await page.waitForURL('**/dashboard', { timeout: 15000 });
}

async function openLocationActivity(page: Page): Promise<{
    response: Response;
    data: LocationAnalyticsResponse;
}> {
    const responsePromise = page.waitForResponse(response => {
        return (
            response.request().method() === 'GET' &&
            response.url().includes('/api/locations/analytics')
        );
    });

    await page.getByText(/Location Activity/i).first().click();

    const response = await responsePromise;

    expect(response.status()).toBe(200);

    const data = await response.json() as LocationAnalyticsResponse;

    return { response, data };
}

async function getTableRows(page: Page) {
    return page.locator('tbody tr');
}

async function waitForSearchRequest(page: Page, searchKeyword: string) {
    const responsePromise = page.waitForResponse(response => {
        return (
            response.request().method() === 'GET' &&
            response.url().includes('/api/locations/analytics')
        );
    });

    await page.getByPlaceholder(
        'Search event name or location text...'
    ).fill(searchKeyword);

    const response = await responsePromise;

    expect(response.status()).toBe(200);
}

// --------------------------------------------------
// Location Activity Monitoring Integration Testing
// --------------------------------------------------

test.describe('Location Activity Monitoring Module - Integration Testing', () => {

    test.setTimeout(60000);

    test('IT-05-001 - Verify Location Analytics Retrieval and Overview Metrics Integration', async ({ page }) => {

        // Step 1: Authenticate admin
        await loginAsAdmin(page);

        // Step 2: Navigate to Location Activity page
        const { response, data } =
            await openLocationActivity(page);

        // Step 3: Verify API response
        expect(response.status()).toBe(200);

        expect(data).toHaveProperty('locations');
        expect(data).toHaveProperty('metrics');

        expect(Array.isArray(data.locations)).toBe(true);

        expect(data.metrics).toHaveProperty('availableEvent');
        expect(data.metrics).toHaveProperty('avgReservationRate');
        expect(data.metrics).toHaveProperty('avgFulfillmentRate');
        expect(data.metrics).toHaveProperty('totalPaxDistributed');

        // Ensure location records are available
        expect(data.locations.length).toBeGreaterThan(0);

        // Step 4: Verify backend sorting by fulfillment rate
        const expectedSortedLocations = [...data.locations].sort(
            (a, b) => b.fulfillment_rate - a.fulfillment_rate
        );

        expect(
            data.locations.map(location => location.id)
        ).toEqual(
            expectedSortedLocations.map(location => location.id)
        );

        // Step 5: Verify four overview cards
        await expect(
            page.getByText('Active Listings', { exact: true })
        ).toBeVisible();

        await expect(
            page.getByText('Avg. Reservation Rate', { exact: true })
        ).toBeVisible();

        await expect(
            page.getByText('Avg. Pickup Rate', { exact: true })
        ).toBeVisible();

        await expect(
            page.getByText('Total Pax Distributed', { exact: true })
        ).toBeVisible();

        // Verify metric values displayed by frontend
        await expect(
            page.getByText(String(data.metrics.availableEvent), {
                exact: true
            }).first()
        ).toBeVisible();

        // Verify average reservation rate
        await expect(
            page.getByText(
                `${Number(data.metrics.avgReservationRate)}%`,
                { exact: true }
            )
        ).toBeVisible();

        // Verify average pickup rate
        await expect(
            page.getByText(
                `${Number(data.metrics.avgFulfillmentRate)}%`,
                { exact: true }
            )
        ).toBeVisible();

        // Step 6: Verify six tracking table columns
        const tableHeaders = page.getByRole('columnheader');

        await expect(tableHeaders).toHaveCount(6);

        const expectedHeaders = [
            'Event Information',
            'Distribution Location',
            'Total Pax',
            'Remaining Pax',
            'Reservation Rate',
            'Fulfillment Rate'
        ];

        for (const header of expectedHeaders) {
            await expect(
                tableHeaders.filter({ hasText: header })
            ).toHaveCount(1);
        }

        // Step 7: Verify tracking table contains retrieved records
        const tableRows = await getTableRows(page);

        await expect(tableRows).toHaveCount(data.locations.length);

        // Verify table record order against backend response
        const displayedRows = await tableRows.allTextContents();

        for (let i = 0; i < expectedSortedLocations.length; i++) {
            expect(displayedRows[i]).toContain(
                expectedSortedLocations[i].event_name
            );

            expect(displayedRows[i]).toContain(
                expectedSortedLocations[i].location
            );
        }
    });

    test('IT-05-002 - Verify Location Search and Fulfillment Filtering Integration', async ({ page }) => {

        // Step 1: Authenticate admin
        await loginAsAdmin(page);

        // Step 2: Navigate to Location Activity page
        const { data } = await openLocationActivity(page);

        expect(data.locations.length).toBeGreaterThan(0);

        const searchInput = page.getByPlaceholder(
            'Search event name or location text...'
        );

        await expect(searchInput).toBeVisible();

        // Step 3: Search by an actual event name from the API
        const eventRecord = data.locations.find(
            location => location.event_name?.trim()
        );

        expect(eventRecord).toBeDefined();

        const eventKeyword = eventRecord!.event_name;

        await waitForSearchRequest(page, eventKeyword);

        const eventSearchResults = await getTableRows(page);

        expect(await eventSearchResults.count()).toBeGreaterThan(0);

        for (const rowText of await eventSearchResults.allTextContents()) {
            expect(rowText.toLowerCase()).toContain(
                eventKeyword.toLowerCase()
            );
        }

        // Step 4: Search by an actual distribution location
        const locationRecord = data.locations.find(
            location => location.location?.trim()
        );

        expect(locationRecord).toBeDefined();

        const locationKeyword = locationRecord!.location;

        await waitForSearchRequest(page, locationKeyword);

        const locationSearchResults = await getTableRows(page);

        expect(await locationSearchResults.count()).toBeGreaterThan(0);

        for (const rowText of await locationSearchResults.allTextContents()) {
            expect(rowText.toLowerCase()).toContain(
                locationKeyword.toLowerCase()
            );
        }

        // Step 5: Clear search and select All Listings
        const allListingsRequest = page.waitForResponse(response =>
            response.request().method() === 'GET' &&
            response.url().includes('/api/locations/analytics')
        );

        await searchInput.clear();

        await allListingsRequest;

        await page.getByRole('button', {
            name: 'All Listings'
        }).click();

        await expect(
            page.getByRole('button', { name: 'All Listings' })
        ).toBeVisible();

        const allResults = await getTableRows(page);

        await expect(allResults).toHaveCount(data.locations.length);

        // Step 6: Select High Fulfillment (>=70%)
        await page.getByRole('button', {
            name: 'High Fulfillment (≥70%)'
        }).click();

        const highResults = await getTableRows(page);

        const expectedHighLocations = data.locations.filter(
            location => location.fulfillment_rate >= 70
        );

        if (expectedHighLocations.length === 0) {
            await expect(
                page.getByText(
                    'No listings found. Try adjusting your search or filters.'
                )
            ).toBeVisible();
        } else {
            await expect(highResults).toHaveCount(
                expectedHighLocations.length
            );

            const highRowsText = await highResults.allTextContents();

            for (const location of expectedHighLocations) {
                expect(
                    highRowsText.some(row =>
                        row.includes(location.event_name) &&
                        row.includes(location.location)
                    )
                ).toBe(true);
            }
        }

        // Step 7: Select Low Fulfillment (<70%)
        await page.getByRole('button', {
            name: 'Low Fulfillment (<70%)'
        }).click();

        const lowResults = await getTableRows(page);

        const expectedLowLocations = data.locations.filter(
            location => location.fulfillment_rate < 70
        );

        if (expectedLowLocations.length === 0) {
            await expect(
                page.getByText(
                    'No listings found. Try adjusting your search or filters.'
                )
            ).toBeVisible();
        } else {
            await expect(lowResults).toHaveCount(
                expectedLowLocations.length
            );

            const lowRowsText = await lowResults.allTextContents();

            for (const location of expectedLowLocations) {
                expect(
                    lowRowsText.some(row =>
                        row.includes(location.event_name) &&
                        row.includes(location.location)
                    )
                ).toBe(true);
            }
        }

    });


    // ==================================================
    // IT-05-003
    // Verify GIS Map Location Data Integration
    // ==================================================

    test('IT-05-003 - Verify GIS Map Location Data Integration', async ({ page }) => {

        // Step 1: Authenticate admin
        await loginAsAdmin(page);

        // Step 2: Navigate to Location Activity page
        const { response, data } =
            await openLocationActivity(page);

        expect(response.status()).toBe(200);

        expect(data.locations.length).toBeGreaterThan(0);

        // Step 3: Identify records with valid coordinates
        const validLocations = data.locations.filter(location =>
            typeof location.lat === 'number' &&
            Number.isFinite(location.lat) &&
            typeof location.lng === 'number' &&
            Number.isFinite(location.lng)
        );

        expect(validLocations.length).toBeGreaterThan(0);

        // Step 4: Verify GIS map is rendered
        const map = page.locator('.leaflet-container');

        await expect(map).toBeVisible();

        // Step 5: Verify map markers correspond to valid locations
        const mapMarkers = page.locator('.leaflet-marker-icon');

        await expect(mapMarkers).toHaveCount(validLocations.length);

        // Step 6: Verify circle markers are rendered
        const circleMarkers = page.locator(
            '.leaflet-overlay-pane path.leaflet-interactive'
        );

        await expect(circleMarkers).toHaveCount(validLocations.length);

        // Step 7: Verify tooltip information using an actual API record
        const targetLocation = validLocations[0];

        const tooltip = page.locator('.leaflet-tooltip');

        // Trigger the marker's mouseover event directly
        await mapMarkers.first().dispatchEvent('mouseover');

        await expect(tooltip).toBeVisible();

        await expect(tooltip).toBeVisible();

        await expect(tooltip).toContainText(
            targetLocation.event_name
        );

        await expect(tooltip).toContainText(
            targetLocation.location
        );

        await expect(tooltip).toContainText(
            targetLocation.lat!.toFixed(4)
        );

        await expect(tooltip).toContainText(
            targetLocation.lng!.toFixed(4)
        );

        await expect(tooltip).toContainText(
            `${targetLocation.pax_remaining} / ${targetLocation.pax_total} Packs Left`
        );

        await expect(tooltip).toContainText(
            `${targetLocation.reservation_rate}% (${targetLocation.pax_reserved} Claimed)`
        );

        await expect(tooltip).toContainText(
            `${targetLocation.fulfillment_rate}% (${targetLocation.pax_collected} Checked In)`
        );

    });

});
