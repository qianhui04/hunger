
import { test, expect, Page } from '@playwright/test';

// Login helper
async function loginAsAdmin(page: Page) {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password) {
        throw new Error(
            'Missing admin credentials. Check ADMIN_EMAIL and ADMIN_PASSWORD in frontend/.env.test'
        );
    }

    await page.goto('/login');

    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(password);

    await page.getByRole('button', { name: /sign in/i }).click();

    await page.waitForURL('**/dashboard');
}

// Test data from frontend/.env.test
const visibilityEventName = process.env.TEST_VISIBILITY_EVENT_NAME;
const deleteEventName = process.env.TEST_DELETE_EVENT_NAME;
const deleteListingId = process.env.TEST_DELETE_LISTING_ID;

test.describe('Food Listing Monitoring Module - Integration Testing', () => {

    test.beforeEach(async ({ page }) => {
        await loginAsAdmin(page);
        await page.goto('/food-listings');

        await expect(
            page.getByRole('heading', { name: 'Food Listings Monitor' })
        ).toBeVisible();
    });

    // --------------------------------------------------
    // IT-03-001
    // Verify Food Listing Retrieval and Filtering Integration
    // --------------------------------------------------

    test('IT-03-001 - Verify Food Listing Retrieval and Filtering Integration', async ({ page }) => {

        // Verify listing table is displayed
        const table = page.locator('table');

        await expect(table).toBeVisible();

        // Verify all nine table columns
        const expectedHeaders = [
            'Event Name',
            'Provider',
            'Food Type',
            'Total Pax',
            'Remaining Pax',
            'Status',
            'Pickup Location',
            'Pickup Start',
            'Actions'
        ];

        for (const header of expectedHeaders) {
            await expect(
                table.getByRole('columnheader', { name: header })
            ).toBeVisible();
        }

        // Verify initial results count
        await expect(
            page.getByText(/^Showing \d+ of \d+ entries$/)
        ).toBeVisible();

        // Apply Available status filter
        const statusFilter = page.locator('select');

        await statusFilter.selectOption('available');

        // Enter keyword search
        const searchInput = page.getByPlaceholder(
            'Search by event name, food type, or location'
        );

        await searchInput.fill('Rice');

        // Verify matching records are displayed
        const rows = table.locator('tbody tr');

        const rowCount = await rows.count();

        for (let i = 0; i < rowCount; i++) {
            const rowText = await rows.nth(i).innerText();

            expect(rowText.toLowerCase()).toContain('rice');
            expect(rowText).toContain('Available');
        }

        // Verify results count is updated
        await expect(
            page.getByText(/^Showing \d+ of \d+ entries$/)
        ).toBeVisible();

        // Clear keyword and restore All Status
        await searchInput.clear();
        await statusFilter.selectOption('all');

        await expect(
            page.getByText(/^Showing \d+ of \d+ entries$/)
        ).toBeVisible();
    });


    // --------------------------------------------------
    // IT-03-002
    // Verify Food Listing Visibility Update Integration
    // --------------------------------------------------

    test('IT-03-002 - Verify Food Listing Visibility Update Integration', async ({ page }) => {

        if (!visibilityEventName) {
            throw new Error(
                'Missing TEST_VISIBILITY_EVENT_NAME in frontend/.env.test'
            );
        }

        const table = page.locator('table');

        // Find the dedicated test listing
        const listingRow = table
            .getByRole('row')
            .filter({ hasText: visibilityEventName });

        await expect(listingRow).toBeVisible();

        // Verify initial Available status
        await expect(
            listingRow.getByText('Available', { exact: true })
        ).toBeVisible();

        // Click Hide and confirm
        page.once('dialog', dialog => dialog.accept());

        const hideResponsePromise = page.waitForResponse(response =>
            response.request().method() === 'PATCH' &&
            response.url().includes('/status')
        );

        await listingRow.getByTitle('Hide').click();

        const hideResponse = await hideResponsePromise;

        expect(hideResponse.status()).toBe(200);

        // Verify UI reflects Unavailable status
        await expect(
            listingRow.getByText('Unavailable', { exact: true })
        ).toBeVisible();

        // Click Unhide and confirm
        page.once('dialog', dialog => dialog.accept());

        const unhideResponsePromise = page.waitForResponse(response =>
            response.request().method() === 'PATCH' &&
            response.url().includes('/status')
        );

        await listingRow.getByTitle('Unhide').click();

        const unhideResponse = await unhideResponsePromise;

        expect(unhideResponse.status()).toBe(200);

        // Verify UI reflects Available status again
        await expect(
            listingRow.getByText('Available', { exact: true })
        ).toBeVisible();

        // Verify Suspended listing cannot be restored
        const suspendedRow = table
            .getByRole('row')
            .filter({ has: page.getByText('Suspended', { exact: true }) });

        await expect(suspendedRow.first()).toBeVisible();

        await expect(
            suspendedRow.first().getByTitle(
                'Suspended listing cannot be restored.'
            )
        ).toBeDisabled();
    });


    // --------------------------------------------------
    // IT-03-003
    // Verify Permanent Food Listing Deletion Integration
    // --------------------------------------------------

    test('IT-03-003 - Verify Permanent Food Listing Deletion Integration', async ({ page }) => {

        if (!deleteEventName || !deleteListingId) {
            throw new Error(
                'Missing TEST_DELETE_EVENT_NAME or TEST_DELETE_LISTING_ID in frontend/.env.test'
            );
        }

        const table = page.locator('table');

        // Find the dedicated test listing
        const listingRow = table
            .getByRole('row')
            .filter({ hasText: deleteEventName });

        await expect(listingRow).toBeVisible();

        // Listen for the DELETE confirmation dialog
        page.once('dialog', dialog => dialog.accept());

        // Wait for backend DELETE response
        const deleteResponsePromise = page.waitForResponse(response =>
            response.request().method() === 'DELETE' &&
            response.url().includes(`/food-listings/${deleteListingId}`)
        );


        // Click Permanent Delete
        await listingRow.getByTitle('Delete Permanently').click();

        const deleteResponse = await deleteResponsePromise;

        expect(deleteResponse.status()).toBe(200);

        // Verify deleted listing is removed from the UI
        await expect(listingRow).toHaveCount(0);

        // Reload page and verify record is no longer returned by backend
        const getListingsPromise = page.waitForResponse(response => {
            return (
                response.request().method() === 'GET' &&
                response.request().resourceType() === 'fetch' &&
                response.url().includes('/food-listings') &&
                !response.url().includes('/food-listings/')
            );
        });

        await page.reload();

        const getListingsResponse = await getListingsPromise;

        expect(getListingsResponse.status()).toBe(200);

        // Verify JSON response
        const contentType = getListingsResponse.headers()['content-type'];
        expect(contentType).toContain('application/json');

        const remainingListings = await getListingsResponse.json();

        // Verify deleted record no longer exists in backend response
        expect(
            remainingListings.some(
                (listing: { id: string }) => listing.id === deleteListingId
            )
        ).toBe(false);
    })

});
