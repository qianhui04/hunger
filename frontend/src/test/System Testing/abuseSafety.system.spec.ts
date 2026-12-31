import { test, expect } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

// Load test environment variables directly
dotenv.config({
    path: path.resolve(process.cwd(), '.env.test'),
    override: false
});

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

// Existing test Master Tickets
const TICKETS = {
    highSeverity: '84f034f4-a468-436e-9aad-4bf38062c6fe',
    mediumSeverity: 'd51aa933-939d-4963-be78-4c11b88c3d2c',
    duplicateReports: '87658a22-d54c-4f3f-ac74-563881b98574',
    pendingAI: '21d23909-b3bc-4d98-af82-e2a283003da0'
};

test('ST-07-001: Verify Complete Abuse Report Review and Moderation Workflow', async ({ page }) => {

    test.setTimeout(60000);
    // =====================================================
    // PRECONDITION: Verify test credentials
    // =====================================================

    expect(ADMIN_EMAIL, 'ADMIN_EMAIL is missing in .env.test')
        .toBeTruthy();

    expect(ADMIN_PASSWORD, 'ADMIN_PASSWORD is missing in .env.test')
        .toBeTruthy();


    // =====================================================
    // STEP 1: Sign in as administrator
    // =====================================================

    await page.goto('http://localhost:5173/login');

    await expect(
        page.locator('input[type="email"]')
    ).toBeVisible();

    await page.locator('input[type="email"]').fill(ADMIN_EMAIL!);
    await page.locator('input[type="password"]').fill(ADMIN_PASSWORD!);

    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/dashboard/, {
        timeout: 15000
    });


    // =====================================================
    // STEP 2: Navigate to Abuse Safety Ticket Queue
    // =====================================================
    await page.goto('http://localhost:5173/abuse-safety');

    const ticketQueueResponse = await page.waitForResponse(
        response => {
            const url = new URL(response.url());

            return (
                url.pathname === '/api/tickets' &&
                response.request().method() === 'GET'
            );
        },
        { timeout: 15000 }
    );

    const tickets = await ticketQueueResponse.json();

    console.log(
        'Abuse Ticket API Response:',
        JSON.stringify(tickets, null, 2)
    );

    await expect(
        page.getByRole('heading', {
            name: 'Abuse Management Workspace'
        })
    ).toBeVisible();

    await expect(
        page.getByRole('heading', {
            name: 'Ticket Queue'
        })
    ).toBeVisible();


    // =====================================================
    // STEP 3: Verify ticket information
    // =====================================================

    expect(Array.isArray(tickets)).toBeTruthy();

    const expectedTicketIds = Object.values(TICKETS);

    for (const ticketId of expectedTicketIds) {

        const ticket = tickets.find(
            (item: any) => item.id === ticketId
        );

        expect(
            ticket,
            `Master Ticket ${ticketId} should exist`
        ).toBeTruthy();

        expect(ticket).toHaveProperty('ticket_status');
        expect(ticket).toHaveProperty('calculated_severity_score');
        expect(ticket).toHaveProperty('report_count');
        expect(ticket).toHaveProperty('ai_analysis_status');

        await expect(
            page.getByText(`#${ticketId.slice(0, 8)}`, {
                exact: true
            })
        ).toBeVisible();
    }


    // =====================================================
    // STEP 4: Verify descending severity order
    // =====================================================

    const queueOrder = [
        TICKETS.highSeverity,
        TICKETS.mediumSeverity,
        TICKETS.duplicateReports,
        TICKETS.pendingAI
    ];

    const queuePositions: number[] = [];

    for (const ticketId of queueOrder) {

        const ticketElement = page.getByText(
            `#${ticketId.slice(0, 8)}`,
            { exact: true }
        );

        const position = await ticketElement.boundingBox();

        expect(position).not.toBeNull();

        queuePositions.push(position!.y);
    }

    for (let i = 0; i < queuePositions.length - 1; i++) {
        expect(
            queuePositions[i],
            'Tickets should appear in descending severity order'
        ).toBeLessThan(queuePositions[i + 1]);
    }

    console.log('Ticket queue positions:', queuePositions);


    // =====================================================
    // STEP 5: Locate duplicate reports Master Ticket
    // =====================================================

    await page.getByText(
        `#${TICKETS.duplicateReports.slice(0, 8)}`,
        { exact: true }
    ).click();

    await expect(
        page.getByText('Incident Review', { exact: true })
    ).toBeVisible();


    // =====================================================
    // STEP 6: Verify aggregated report count
    // =====================================================

    const duplicateTicket = tickets.find(
        (item: any) => item.id === TICKETS.duplicateReports
    );

    expect(duplicateTicket.report_count).toBe(3);

    await expect(
        page.getByText('Total Reports', { exact: true })
            .locator('..')
            .locator('p')
            .nth(1)
    ).toHaveText('3');


    // =====================================================
    // STEP 7: Verify individual Report Evidence
    // =====================================================

    await expect(
        page.getByRole('heading', {
            name: 'Report Evidence'
        })
    ).toBeVisible();

    await expect(
        page.getByText('3 records', { exact: true })
    ).toBeVisible();

    const aggregationNotes = [
        'IT-07-002 aggregation test - report 1',
        'IT-07-002 aggregation test - report 2',
        'IT-07-002 aggregation test - report 3'
    ];

    for (const note of aggregationNotes) {
        await expect(
            page.locator('p').filter({
                hasText: note
            }).last()
        ).toBeVisible();
    }

    // =====================================================
    // STEP 8: Resolve abuse ticket
    // =====================================================

    const resolveTicketId = TICKETS.duplicateReports;

    console.log('Ticket ID selected for resolution:', resolveTicketId);

    // Wait for the actual status API response
    const resolveResponsePromise = page.waitForResponse(
        response => {
            const url = new URL(response.url());

            return (
                url.pathname === `/api/tickets/${resolveTicketId}/status` &&
                response.request().method() === 'PUT'
            );
        },
        { timeout: 15000 }
    );

    page.once('dialog', async dialog => {
        console.log('Confirmation dialog:', dialog.message());
        await dialog.accept();
    });

    await page.getByRole('button', {
        name: 'Resolve Ticket'
    }).click();

    const resolveResponse = await resolveResponsePromise;

    console.log(
        'Resolve Ticket HTTP Status:',
        resolveResponse.status()
    );

    const resolvedData = await resolveResponse.json();

    console.log('Resolve Ticket Response Data:', resolvedData);

    expect(resolveResponse.status()).toBe(200);
    expect(resolvedData.ticket_status).toBe('resolved');

    // Verify updated status in frontend
    await expect(
        page.getByText('Resolved', { exact: true }).first()
    ).toBeVisible();

    console.log('Ticket successfully resolved.');

});
