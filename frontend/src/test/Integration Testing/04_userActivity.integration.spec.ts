
import { test, expect, Page } from '@playwright/test';

const RESTRICTION_UID =
    process.env.TEST_RESTRICTION_UID || '9K6bH6vyG8bbueYZSTFj8n9Ap392';

const VIOLATION_REASON =
    'Repeated violation of food-sharing guidelines.';

type UserRecord = {
    id: string;
    name: string;
    email: string;
    app_role: string;
    is_restricted: boolean;
    sub_roles: string[];
    food_shared: number;
    food_claimed: number;
};

type UserActivityResponse = {
    stats: {
        totalUsers: number;
        totalProviders: number;
        totalReceivers: number;
        totalClaims: number;
        totalRestrictedUsers: number;
    };
    users: UserRecord[];
    monthlyActivity: {
        month: string;
        foodListed: number;
        foodClaimed: number;
    }[];
};

type UserDetailsResponse = {
    user: {
        id: string;
        name: string;
        email: string;
        app_role: string;
        sub_roles: string[];
        studentId: string;
        accountStatus: string;
        isRestricted: boolean;
    };
    stats: {
        foodShared: number;
        foodClaimed: number;
        successfulPickups: number;
        pendingClaims: number;
    };
    listings: {
        id: string;
        eventName: string;
        location: string;
        createdAt: string;
        status: string;
    }[];
    claims: {
        id: string;
        eventName: string;
        location: string;
        claimedAt: string;
        status: string;
        checkedIn: boolean;
    }[];
};

async function loginAsAdmin(page: Page) {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password) {
        throw new Error(
            'Missing ADMIN_EMAIL or ADMIN_PASSWORD in .env.test'
        );
    }

    await page.goto('/login');

    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(password);

    await page.getByRole('button', { name: 'Sign In' }).click();

    await page.waitForURL('**/dashboard');
}

async function getUserActivity(
    page: Page
): Promise<UserActivityResponse> {

    const responsePromise = page.waitForResponse(response => {
        const request = response.request();

        return (
            request.method() === 'GET' &&
            ['xhr', 'fetch'].includes(request.resourceType()) &&
            /\/user-activity(?:\?.*)?$/.test(response.url())
        );
    });

    await page.goto('/user-activity');

    const response = await responsePromise;

    expect(response.status()).toBe(200);

    expect(
        response.headers()['content-type']
    ).toContain('application/json');

    return await response.json();
}

async function getUserDetails(
    page: Page,
    uid: string
): Promise<UserDetailsResponse> {

    const responsePromise = page.waitForResponse(response => {
        const request = response.request();

        return (
            request.method() === 'GET' &&
            ['xhr', 'fetch'].includes(request.resourceType()) &&
            response.url().includes(`/user-activity/${uid}`)
        );
    });

    await page.goto(`/user-activity/${uid}`);

    const response = await responsePromise;

    expect(response.status()).toBe(200);

    expect(
        response.headers()['content-type']
    ).toContain('application/json');

    return await response.json();
}

async function selectUserTab(
    page: Page,
    user: UserRecord
) {
    if (user.sub_roles?.includes('receiver')) {
        await page.getByRole('button', {
            name: 'Receiver Records'
        }).click();
    } else {
        await page.getByRole('button', {
            name: 'Provider Records'
        }).click();
    }
}

test.describe('User Activity Monitoring Module - Integration Testing', () => {

    test.beforeEach(async ({ page }) => {
        await loginAsAdmin(page);
    });

    // ---------------------------------------------------------
    // IT-04-001
    // User Activity Data Retrieval and Display Integration
    // ---------------------------------------------------------

    test('IT-04-001 - Verify User Activity Data Retrieval and Display Integration', async ({ page }) => {

        const data = await getUserActivity(page);

        // Verify API response structure.
        expect(data.users).toBeInstanceOf(Array);
        expect(data.monthlyActivity).toHaveLength(12);

        // Verify overview statistics against retrieved user records.
        expect(data.stats.totalUsers).toBe(data.users.length);

        expect(data.stats.totalProviders).toBe(
            data.users.filter(user =>
                user.sub_roles?.includes('provider')
            ).length
        );

        expect(data.stats.totalReceivers).toBe(
            data.users.filter(user =>
                user.sub_roles?.includes('receiver')
            ).length
        );

        expect(data.stats.totalRestrictedUsers).toBe(
            data.users.filter(user =>
                user.is_restricted === true
            ).length
        );

        expect(data.stats.totalClaims).toBe(
            data.users.reduce(
                (total, user) => total + user.food_claimed,
                0
            )
        );

        // Verify overview cards.
        const totalUsersCard = page.getByText('Total Active Users')
            .locator('..');

        await expect(totalUsersCard.locator('p').nth(1))
            .toHaveText(String(data.stats.totalUsers));

        const providersCard = page.getByText('Active Providers')
            .locator('..');

        await expect(providersCard.locator('p').nth(1))
            .toHaveText(String(data.stats.totalProviders));

        const receiversCard = page.getByText('Active Receivers')
            .locator('..');

        await expect(receiversCard.locator('p').nth(1))
            .toHaveText(String(data.stats.totalReceivers));

        const restrictedCard = page.getByText('Restricted Users')
            .locator('..');

        await expect(restrictedCard.locator('p').nth(1))
            .toHaveText(String(data.stats.totalRestrictedUsers));

        // Verify monthly activity chart section.
        await expect(
            page.getByRole('heading', {
                name: 'Monthly User Activity Trend'
            })
        ).toBeVisible();

        // Verify Provider Records.
        await expect(
            page.getByRole('button', {
                name: 'Provider Records'
            })
        ).toBeVisible();

        const providers = data.users
            .filter(user =>
                user.sub_roles?.includes('provider')
            )
            .sort((a, b) => b.food_shared - a.food_shared);

        const providerRows = page.locator('tbody tr');

        await expect(providerRows).toHaveCount(providers.length);

        for (let i = 0; i < providers.length; i++) {
            await expect(providerRows.nth(i))
                .toContainText(providers[i].name);

            await expect(providerRows.nth(i))
                .toContainText(providers[i].email);

            await expect(providerRows.nth(i))
                .toContainText(String(providers[i].food_shared));
        }

        // Verify Receiver Records.
        await page.getByRole('button', {
            name: 'Receiver Records'
        }).click();

        const receivers = data.users
            .filter(user =>
                user.sub_roles?.includes('receiver')
            )
            .sort((a, b) => b.food_claimed - a.food_claimed);

        const receiverRows = page.locator('tbody tr');

        await expect(receiverRows).toHaveCount(receivers.length);

        for (let i = 0; i < receivers.length; i++) {
            await expect(receiverRows.nth(i))
                .toContainText(receivers[i].name);

            await expect(receiverRows.nth(i))
                .toContainText(receivers[i].email);

            await expect(receiverRows.nth(i))
                .toContainText(String(receivers[i].food_claimed));
        }

        // Verify name search.
        if (receivers.length > 0) {
            const searchInput = page.getByPlaceholder(
                'Search users by name or email...'
            );

            await searchInput.fill(receivers[0].name);

            await expect(receiverRows).toHaveCount(1);

            await expect(receiverRows.first())
                .toContainText(receivers[0].name);

            await searchInput.clear();

            await expect(receiverRows)
                .toHaveCount(receivers.length);

            // Verify email search.
            await searchInput.fill(receivers[0].email);

            await expect(receiverRows).toHaveCount(1);

            await expect(receiverRows.first())
                .toContainText(receivers[0].email);
        }

        console.log(
            'IT-04-001 passed: User activity data and interface verified.'
        );
    });

    // ---------------------------------------------------------
    // IT-04-002
    // User Account Restriction and Status Synchronization
    // ---------------------------------------------------------

    test('IT-04-002 - Verify User Account Restriction and Status Synchronization Integration', async ({ page }) => {

        const data = await getUserActivity(page);

        const targetUser = data.users.find(
            user => user.id === RESTRICTION_UID
        );

        expect(
            targetUser,
            `Test user ${RESTRICTION_UID} must exist in the users table and appear in User Activity.`
        ).toBeTruthy();

        // Select the correct Provider or Receiver tab.
        await selectUserTab(page, targetUser!);

        const userRow = page.locator('tbody tr').filter({
            hasText: targetUser!.email
        });

        await expect(userRow).toBeVisible();

        // Handle prompt, confirmation and success alert dialogs.
        page.on('dialog', async dialog => {
            if (dialog.type() === 'prompt') {
                await dialog.accept(VIOLATION_REASON);
            } else {
                await dialog.accept();
            }
        });

        // If the test account is already restricted,
        // unrestrict it before testing restriction.
        if (targetUser!.is_restricted) {

            const unrestrictResponsePromise = page.waitForResponse(response =>
                response.request().method() === 'PATCH' &&
                response.url().includes('/restrict-user')
            );

            await userRow.getByRole('button', {
                name: 'Unrestrict'
            }).click();

            const unrestrictResponse =
                await unrestrictResponsePromise;

            expect(unrestrictResponse.status()).toBe(200);

            const resetData = await getUserActivity(page);

            const resetUser = resetData.users.find(
                user => user.id === RESTRICTION_UID
            );

            expect(resetUser?.is_restricted).toBe(false);

            // Navigation reloads the default tab.
            await selectUserTab(page, targetUser!);
        }

        // Restrict the target user.
        const restrictResponsePromise = page.waitForResponse(response =>
            response.request().method() === 'PATCH' &&
            response.url().includes('/restrict-user')
        );

        const restrictionRequestPromise = page.waitForRequest(request =>
            request.method() === 'PATCH' &&
            request.url().includes('/restrict-user')
        );

        await page.locator('tbody tr')
            .filter({ hasText: targetUser!.email })
            .getByRole('button', {
                name: 'Restrict'
            })
            .click();

        const restrictRequest =
            await restrictionRequestPromise;

        const restrictResponse =
            await restrictResponsePromise;

        const restrictBody = restrictRequest.postDataJSON();

        expect(restrictBody.uid).toBe(RESTRICTION_UID);
        expect(restrictBody.is_restricted).toBe(true);
        expect(restrictBody.reason).toBe(VIOLATION_REASON);

        expect(restrictResponse.status()).toBe(200);

        // Verify updated restriction status through the API.
        const restrictedData = await getUserActivity(page);

        const restrictedUser = restrictedData.users.find(
            user => user.id === RESTRICTION_UID
        );

        expect(restrictedUser?.is_restricted).toBe(true);

        expect(restrictedData.stats.totalRestrictedUsers).toBe(
            restrictedData.users.filter(
                user => user.is_restricted === true
            ).length
        );

        // Re-select the correct tab after navigation.
        await selectUserTab(page, targetUser!);

        const restrictedRow = page.locator('tbody tr').filter({
            hasText: targetUser!.email
        });

        // Verify Unrestrict action is displayed.
        await expect(
            restrictedRow.getByRole('button', {
                name: 'Unrestrict'
            })
        ).toBeVisible();

        // Unrestrict the same user.
        const unrestrictRequestPromise = page.waitForRequest(request =>
            request.method() === 'PATCH' &&
            request.url().includes('/restrict-user')
        );

        const finalResponsePromise = page.waitForResponse(response =>
            response.request().method() === 'PATCH' &&
            response.url().includes('/restrict-user')
        );

        await restrictedRow.getByRole('button', {
            name: 'Unrestrict'
        }).click();

        const unrestrictRequest =
            await unrestrictRequestPromise;

        const finalResponse =
            await finalResponsePromise;

        const unrestrictBody = unrestrictRequest.postDataJSON();

        expect(unrestrictBody.uid).toBe(RESTRICTION_UID);
        expect(unrestrictBody.is_restricted).toBe(false);
        expect(unrestrictBody).not.toHaveProperty('reason');

        expect(finalResponse.status()).toBe(200);

        // Verify final status through the API.
        const finalData = await getUserActivity(page);

        const finalUser = finalData.users.find(
            user => user.id === RESTRICTION_UID
        );

        expect(finalUser?.is_restricted).toBe(false);

        expect(finalData.stats.totalRestrictedUsers).toBe(
            finalData.users.filter(
                user => user.is_restricted === true
            ).length
        );

        console.log(
            'IT-04-002 passed: Restriction and unrestriction status synchronization verified.'
        );
    });

    // ---------------------------------------------------------
    // IT-04-003
    // Individual User Activity Details Retrieval and Display
    // ---------------------------------------------------------

    test('IT-04-003 - Verify Individual User Activity Details Retrieval and Display Integration', async ({ page }) => {

        const overview = await getUserActivity(page);

        const provider = overview.users.find(
            user => user.sub_roles?.includes('provider')
        );

        const receiver = overview.users.find(
            user => user.sub_roles?.includes('receiver')
        );

        expect(
            provider,
            'At least one provider account is required.'
        ).toBeTruthy();

        expect(
            receiver,
            'At least one receiver account is required.'
        ).toBeTruthy();

        // -----------------------------
        // Verify provider details
        // -----------------------------

        const providerDetails = await getUserDetails(
            page,
            provider!.id
        );

        expect(providerDetails.user.id).toBe(provider!.id);

        expect(providerDetails.stats.foodShared)
            .toBe(providerDetails.listings.length);

        await expect(
            page.getByRole('heading', {
                name: 'User Activity Details'
            })
        ).toBeVisible();

        await expect(
            page.getByText(providerDetails.user.name, {
                exact: true
            })
        ).toBeVisible();

        await expect(
            page.getByText(providerDetails.user.email, { exact: true }).first()
        ).toBeVisible();

        await expect(
            page.getByText(`User ID: ${provider!.id}`)
        ).toBeVisible();

        await expect(
            page.getByText('Listing History')
        ).toBeVisible();

        await expect(
            page.getByText('Food Shared')
        ).toBeVisible();

        const listingRows = page.locator('section')
            .filter({
                has: page.getByRole('heading', {
                    name: 'Listing History'
                })
            })
            .locator('tbody tr');

        if (providerDetails.listings.length > 0) {

            await expect(listingRows)
                .toHaveCount(providerDetails.listings.length);

            for (
                let i = 0;
                i < providerDetails.listings.length;
                i++
            ) {
                const listing = providerDetails.listings[i];

                await expect(listingRows.nth(i))
                    .toContainText(listing.eventName);

                await expect(listingRows.nth(i))
                    .toContainText(listing.location);

                // Current UI maps available to Available
                // and all other statuses to Not Available.
                await expect(listingRows.nth(i))
                    .toContainText(
                        listing.status === 'available'
                            ? 'Available'
                            : 'Not Available'
                    );
            }

        } else {
            await expect(
                page.getByText(
                    'No food listings created by this user yet.'
                )
            ).toBeVisible();
        }

        // -----------------------------
        // Verify receiver details
        // -----------------------------

        const receiverDetails = await getUserDetails(
            page,
            receiver!.id
        );

        expect(receiverDetails.user.id).toBe(receiver!.id);

        expect(receiverDetails.stats.foodClaimed)
            .toBe(receiverDetails.claims.length);

        // Successful pickup requires BOTH checked-in
        // and completed claim status.
        expect(receiverDetails.stats.successfulPickups).toBe(
            receiverDetails.claims.filter(
                claim =>
                    claim.checkedIn === true &&
                    claim.status === 'completed'
            ).length
        );

        expect(receiverDetails.stats.pendingClaims).toBe(
            receiverDetails.claims.filter(
                claim => claim.status === 'pending'
            ).length
        );

        await expect(
            page.getByText(receiverDetails.user.name, {
                exact: true
            })
        ).toBeVisible();

        await expect(
            page.getByText(receiverDetails.user.email, { exact: true }).first()
        ).toBeVisible();

        await expect(
            page.getByText('Claim History')
        ).toBeVisible();

        await expect(
            page.getByText('Food Claimed')
        ).toBeVisible();

        await expect(
            page.getByText('Successful Pickups')
        ).toBeVisible();

        await expect(
            page.getByText('Pending Claims')
        ).toBeVisible();

        const claimRows = page.locator('section')
            .filter({
                has: page.getByRole('heading', {
                    name: 'Claim History'
                })
            })
            .locator('tbody tr');

        if (receiverDetails.claims.length > 0) {

            await expect(claimRows)
                .toHaveCount(receiverDetails.claims.length);

            for (
                let i = 0;
                i < receiverDetails.claims.length;
                i++
            ) {
                const claim = receiverDetails.claims[i];

                await expect(claimRows.nth(i))
                    .toContainText(claim.eventName);

                await expect(claimRows.nth(i))
                    .toContainText(claim.location);

                await expect(claimRows.nth(i))
                    .toContainText(
                        claim.status.charAt(0).toUpperCase() +
                        claim.status.slice(1)
                    );
            }

        } else {
            await expect(
                page.getByText('No claim history available.')
            ).toBeVisible();
        }

        console.log(
            'IT-04-003 passed: Provider and receiver details verified.'
        );
    });

});
