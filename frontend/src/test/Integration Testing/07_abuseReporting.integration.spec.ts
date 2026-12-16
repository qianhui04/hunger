
import { test, expect, Page, Response } from '@playwright/test';

// --------------------------------------------------
// TEST DATA / ENVIRONMENT
// --------------------------------------------------

const EXPECTED_SEVERITY_SCORES = [16.5, 13.75, 0];

const UPDATED_CONFIG = {
    report_frequency_weight: 25,
    report_consistency_weight: 25,
    food_safety_weight: 30,
    evidence_strength_weight: 20,
    confidence_threshold: 85
};

type AIConfig = {
    report_frequency_weight: number;
    report_consistency_weight: number;
    food_safety_weight: number;
    evidence_strength_weight: number;
    confidence_threshold: number;
};

function isTicketsResponse(response: Response): boolean {
    return (
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.endsWith('/tickets')
    );
}

function isAIConfigResponse(
    response: Response,
    method: 'GET' | 'PUT'
): boolean {
    const url = new URL(response.url());

    return (
        response.request().method() === method &&
        response.request().resourceType() === 'fetch' &&
        url.pathname.endsWith('/api/ai-config')
    );
}

// --------------------------------------------------
// AUTHENTICATION HELPERS
// --------------------------------------------------

async function loginAsAdmin(page: Page) {
    await page.goto('/login');

    await page.locator('input[type="email"]')
        .fill(process.env.ADMIN_EMAIL!);

    await page.locator('input[type="password"]')
        .fill(process.env.ADMIN_PASSWORD!);

    await page.getByRole('button', {
        name: /sign in/i
    }).click();

    await page.waitForURL('**/dashboard');
}

async function loginAsSuperAdmin(page: Page) {
    if (
        !process.env.SUPER_ADMIN_EMAIL ||
        !process.env.SUPER_ADMIN_PASSWORD
    ) {
        throw new Error(
            'SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be configured in .env.test.'
        );
    }

    await page.goto('/login');

    await page.locator('input[type="email"]')
        .fill(process.env.SUPER_ADMIN_EMAIL);

    await page.locator('input[type="password"]')
        .fill(process.env.SUPER_ADMIN_PASSWORD);

    await page.getByRole('button', {
        name: /sign in/i
    }).click();

    await page.waitForURL('**/dashboard');
}

async function getAccessToken(page: Page): Promise<string> {
    const token = await page.evaluate(() => {
        const rawSession = sessionStorage.getItem(
            'zero-hunger-um-auth-token'
        );

        if (!rawSession) {
            return null;
        }

        try {
            const session = JSON.parse(rawSession);

            // Support either a direct token or a nested session.
            return (
                session.access_token ??
                session.session?.access_token ??
                null
            );
        } catch {
            return null;
        }
    });

    expect(
        token,
        'Authentication access token should exist after login.'
    ).toBeTruthy();

    return token as string;
}

// --------------------------------------------------
// NAVIGATION HELPERS
// --------------------------------------------------

async function openAbuseSafetyPage(page: Page) {
    const ticketsResponsePromise = page.waitForResponse(
        isTicketsResponse
    );

    await page.goto('/abuse-safety');

    await expect(
        page.getByRole('heading', {
            name: 'Ticket Queue'
        })
    ).toBeVisible();

    const ticketsResponse = await ticketsResponsePromise;

    expect(ticketsResponse.status()).toBe(200);

    return await ticketsResponse.json();
}

async function openAIConfigurationPage(page: Page) {
    const configResponsePromise = page.waitForResponse(
        response => isAIConfigResponse(response, 'GET')
    );

    await page.goto('/abuse-safety/ai-config');

    await expect(
        page.getByRole('heading', {
            name: 'AI Configuration'
        })
    ).toBeVisible();

    const response = await configResponsePromise;

    expect(response.status()).toBe(200);

    const result = await response.json();

    expect(result.success).toBe(true);
    expect(result.data).toBeTruthy();

    return {
        response,
        data: result.data as AIConfig
    };
}

// --------------------------------------------------
// TICKET HELPERS
// --------------------------------------------------

async function selectTicket(
    page: Page,
    ticketId: string
) {
    const ticketCard = page.locator('div.cursor-pointer')
        .filter({
            hasText: `#${ticketId.slice(0, 8)}`
        })
        .first();

    await expect(ticketCard).toBeVisible();

    await ticketCard.click();

    await expect(
        page.getByRole('heading', {
            name: 'Incident Review'
        })
    ).toBeVisible();
}

async function getDisplayedSeverityScores(page: Page) {
    const ticketCards = page.locator('div.cursor-pointer');

    return await ticketCards.evaluateAll(cards => {
        return cards.map(card => {
            const scoreElement = card.querySelector(
                'div.shrink-0.rounded-lg'
            );

            const scoreText = scoreElement?.textContent?.trim() || '';

            const match = scoreText.match(
                /^(\d+(?:\.\d+)?)\s*\/\s*100$/
            );

            return match ? Number(match[1]) : null;
        }).filter(
            (score): score is number => score !== null
        );
    });
}

// --------------------------------------------------
// AI CONFIGURATION HELPERS
// --------------------------------------------------

async function setRangeValue(
    page: Page,
    index: number,
    value: number
) {
    const slider = page.locator('input[type="range"]').nth(index);

    await expect(slider).toBeVisible();
    await expect(slider).toBeEnabled();

    await slider.focus();
    await expect(slider).toBeFocused();

    let currentValue = Number(await slider.inputValue());

    while (currentValue !== value) {
        const key = currentValue < value
            ? 'ArrowRight'
            : 'ArrowLeft';

        await slider.press(key);

        const newValue = Number(await slider.inputValue());

        if (newValue === currentValue) {
            throw new Error(
                `Slider ${index} did not change after pressing ${key}.`
            );
        }

        currentValue = newValue;
    }

    await expect(slider).toHaveValue(String(value));
}

function expectConfigToMatch(
    actual: AIConfig,
    expected: AIConfig
) {
    expect(Number(actual.report_frequency_weight))
        .toBe(expected.report_frequency_weight);

    expect(Number(actual.report_consistency_weight))
        .toBe(expected.report_consistency_weight);

    expect(Number(actual.food_safety_weight))
        .toBe(expected.food_safety_weight);

    expect(Number(actual.evidence_strength_weight))
        .toBe(expected.evidence_strength_weight);

    expect(Number(actual.confidence_threshold))
        .toBe(expected.confidence_threshold);
}

// ==================================================
// INTEGRATION TESTING
// ==================================================

test.describe(
    'Abuse Reporting & Moderation Module - Integration Testing',
    () => {

        // --------------------------------------------------
        // IT-07-001
        // Verify Abuse Report Queue Retrieval and Severity Sorting
        // --------------------------------------------------

        test(
            'IT-07-001 - Verify Abuse Report Queue Retrieval and Severity Sorting',
            async ({ page }) => {

                // 1. Login as administrator.
                await loginAsAdmin(page);

                // 2. Open Ticket Queue and retrieve backend records.
                const tickets = await openAbuseSafetyPage(page);

                expect(Array.isArray(tickets)).toBe(true);
                expect(tickets.length).toBeGreaterThan(0);

                // 4. Verify the frontend displays the tickets
                // in descending severity order.
                await expect(
                    page.locator('div.cursor-pointer').first()
                ).toBeVisible();

                const displayedScores = await getDisplayedSeverityScores(page);

                const expectedSortedScores = tickets
                    .map((ticket: any) =>
                        Number(ticket.calculated_severity_score)
                    )
                    .sort((a: number, b: number) => b - a);

                expect(displayedScores).toEqual(expectedSortedScores);

                // 5. Verify ticket information against backend records.
                const firstTicket = tickets[0];

                await selectTicket(page, firstTicket.id);

                await expect(
                    page.getByText(
                        String(firstTicket.calculated_severity_score),
                        { exact: true }
                    ).first()
                ).toBeVisible();

                await expect(
                    page.getByText(
                        String(firstTicket.report_count),
                        { exact: true }
                    ).first()
                ).toBeVisible();

                const expectedStatus =
                    firstTicket.ticket_status === 'resolved'
                        ? 'Resolved'
                        : 'Unresolved';

                const ticketCard = page
                    .locator('div.cursor-pointer')
                    .filter({
                        hasText: `#${firstTicket.id.slice(0, 8)}`
                    })
                    .first();

                await expect(ticketCard).toBeVisible();

                await expect(
                    ticketCard.getByText(expectedStatus, { exact: true })
                ).toBeVisible();

                const expectedAIStatus = {
                    completed: 'Completed',
                    failed: 'Failed',
                    processing: 'Processing',
                    pending: 'Pending'
                }[firstTicket.ai_analysis_status as string] || 'Pending';

                await expect(
                    page.getByText(expectedAIStatus, { exact: true })
                ).toBeVisible();

                // 6. Verify report counts for all tickets.
                for (const ticket of tickets) {
                    const ticketCard = page.locator('div.cursor-pointer')
                        .filter({
                            hasText: `#${ticket.id.slice(0, 8)}`
                        })
                        .first();

                    await expect(ticketCard).toContainText(
                        `${ticket.report_count} Reports`
                    );
                }

                console.log(
                    'IT-07-001 passed: Ticket retrieval, backend data consistency and descending severity sorting verified.'
                );
            }
        );


        // --------------------------------------------------
        // IT-07-002
        // Verify Duplicate Abuse Report Aggregation Integration
        // --------------------------------------------------

        test(
            'IT-07-002 - Verify Duplicate Abuse Report Aggregation Integration',
            async ({ page }) => {

                // 1. Login as administrator.
                await loginAsAdmin(page);

                // 2. Retrieve tickets from backend.
                const tickets = await openAbuseSafetyPage(page);

                // 3. Find a master ticket containing exactly
                // three individual reports.
                const targetTicket = tickets.find(
                    (ticket: any) =>
                        Number(ticket.report_count) === 3 &&
                        ticket.abuse_reports?.length === 3
                );

                expect(
                    targetTicket,
                    'A master ticket with three associated abuse reports must exist.'
                ).toBeTruthy();

                // 4. Verify that only one master ticket exists
                // for the same listing object ID.
                const matchingTickets = tickets.filter(
                    (ticket: any) =>
                        ticket.target_object_id ===
                        targetTicket.target_object_id
                );

                expect(matchingTickets).toHaveLength(1);

                // 5. Verify the aggregated report count.
                expect(targetTicket.report_count).toBe(3);

                // 6. Verify three individual evidence records.
                expect(targetTicket.abuse_reports).toHaveLength(3);

                // 7. Open the master ticket.
                await selectTicket(page, targetTicket.id);

                await expect(
                    page.getByText('3 Reports', { exact: true })
                ).toBeVisible();

                // 8. Verify the Report Evidence section.
                await expect(
                    page.getByRole('heading', {
                        name: 'Report Evidence'
                    })
                ).toBeVisible();

                await expect(
                    page.getByText('3 records', { exact: true })
                ).toBeVisible();

                // 9. Verify each individual report's reasons,
                // notes and submission date.
                for (const report of targetTicket.abuse_reports) {

                    // Verify report reasons.
                    for (const reason of report.reasons || []) {
                        const formattedReason =
                            reason.replace(/_/g, ' ');

                        await expect(
                            page.getByText(formattedReason, {
                                exact: true
                            }).first()
                        ).toBeVisible();
                    }

                    // Verify report notes.
                    if (report.notes) {
                        await expect(
                            page.getByText(report.notes, {
                                exact: true
                            }).first()
                        ).toBeVisible();
                    }

                    const expectedDate = new Date(
                        report.created_at
                    ).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric'
                    });

                    await expect(
                        page.getByText(expectedDate, { exact: true }).first()
                    ).toBeVisible();
                }

                console.log(
                    'IT-07-002 passed: Three duplicate reports are aggregated into one master ticket and all individual evidence records are displayed.'
                );
            }
        );


        // --------------------------------------------------
        // IT-07-003
        // Verify AI Analysis Data Integration and Display
        // --------------------------------------------------

        test(
            'IT-07-003 - Verify AI Analysis Data Integration and Display',
            async ({ page }) => {

                // 1. Login as administrator.
                await loginAsAdmin(page);

                // 2. Retrieve tickets from backend.
                const tickets = await openAbuseSafetyPage(page);

                // 3. Find a ticket with completed AI analysis
                // and at least one flagged text snippet.
                const targetTicket = tickets.find(
                    (ticket: any) =>
                        ticket.ai_analysis_status === 'completed' &&
                        Array.isArray(ticket.ai_flagged_snippets) &&
                        ticket.ai_flagged_snippets.length > 0
                );

                expect(
                    targetTicket,
                    'A completed AI analysis ticket with flagged snippets must exist.'
                ).toBeTruthy();

                // 4. Select the ticket.
                await selectTicket(page, targetTicket.id);

                // 5. Verify AI Assessment section.
                await expect(
                    page.getByRole('heading', {
                        name: 'AI Assessment'
                    })
                ).toBeVisible();

                // 6. Verify AI Insights summary.
                await expect(
                    page.getByText('AI Insights', {
                        exact: true
                    })
                ).toBeVisible();

                await expect(
                    page.getByText(
                        targetTicket.ai_insights_summary,
                        { exact: true }
                    )
                ).toBeVisible();

                // 7. Verify confidence assessment.
                await expect(
                    page.getByText('AI Confidence Assessment', {
                        exact: true
                    })
                ).toBeVisible();

                await expect(
                    page.getByText(
                        targetTicket.ai_confidence_level,
                        { exact: true }
                    )
                ).toBeVisible();

                await expect(
                    page.getByText(
                        `${targetTicket.ai_confidence_score}%`,
                        { exact: true }
                    )
                ).toBeVisible();

                await expect(
                    page.getByText(
                        targetTicket.ai_confidence_explanation,
                        { exact: true }
                    )
                ).toBeVisible();

                // 8. Verify severity factor breakdown.
                await expect(
                    page.getByText(
                        'AI Severity Factor Breakdown',
                        { exact: true }
                    )
                ).toBeVisible();

                const severityFactors = [
                    {
                        label: 'Report Frequency',
                        score: targetTicket.ai_report_frequency_score
                    },
                    {
                        label: 'Report Consistency',
                        score: targetTicket.ai_report_consistency_score
                    },
                    {
                        label: 'Food Safety Concern',
                        score: targetTicket.ai_food_safety_score
                    },
                    {
                        label: 'Evidence Strength',
                        score: targetTicket.ai_evidence_strength_score
                    }
                ];

                for (const factor of severityFactors) {
                    await expect(
                        page.getByText(factor.label, {
                            exact: true
                        })
                    ).toBeVisible();

                    await expect(
                        page.getByText(
                            factor.score !== null
                                ? `${factor.score}/100`
                                : 'N/A',
                            { exact: true }
                        ).first()
                    ).toBeVisible();
                }

                // 9. Verify Suggested Action.
                await expect(
                    page.getByText('Suggested Action', {
                        exact: true
                    })
                ).toBeVisible();

                await expect(
                    page.getByText(
                        targetTicket.ai_suggested_action,
                        { exact: true }
                    )
                ).toBeVisible();

                // 10. Verify behavioral insight tag.
                await expect(
                    page.getByText('Reported User', {
                        exact: true
                    })
                ).toBeVisible();

                await expect(
                    page.getByText(
                        targetTicket.ai_behavioral_tag,
                        { exact: true }
                    )
                ).toBeVisible();

                // 11. Verify flagged snippets are highlighted.
                const highlightedSnippets = page.locator(
                    '[title="AI-flagged phrase"]'
                );

                const flaggedSnippets =
                    targetTicket.ai_flagged_snippets as string[];

                const expectedHighlightCount = [
                    targetTicket.listing?.short_description || '',
                    ...(targetTicket.abuse_reports || [])
                        .map((report: any) => report.notes || '')
                ].reduce((total: number, content: string) => {
                    return total + flaggedSnippets.reduce(
                        (count, phrase) => {
                            const matches = content.match(
                                new RegExp(
                                    phrase.replace(
                                        /[.*+?^${}()|[\]\\]/g,
                                        '\\$&'
                                    ),
                                    'gi'
                                )
                            );

                            return count + (matches?.length || 0);
                        },
                        0
                    );
                }, 0);

                expect(expectedHighlightCount).toBeGreaterThan(0);

                await expect(
                    highlightedSnippets
                ).toHaveCount(expectedHighlightCount);

                // 12. Verify the displayed flagged text matches
                // the backend snippets.
                for (const phrase of flaggedSnippets) {
                    const appearsInListing =
                        targetTicket.listing?.short_description
                            ?.toLowerCase()
                            .includes(phrase.toLowerCase());

                    const appearsInNotes =
                        targetTicket.abuse_reports?.some(
                            (report: any) =>
                                report.notes?.toLowerCase()
                                    .includes(phrase.toLowerCase())
                        );

                    if (appearsInListing || appearsInNotes) {
                        await expect(
                            page.locator('[title="AI-flagged phrase"]')
                                .filter({
                                    hasText: new RegExp(
                                        phrase.replace(
                                            /[.*+?^${}()|[\]\\]/g,
                                            '\\$&'
                                        ),
                                        'i'
                                    )
                                })
                        ).toBeVisible();
                    }
                }

                console.log(
                    'IT-07-003 passed: AI insights, confidence assessment, severity factors, suggested action, behavioral tag and flagged text highlighting verified.'
                );
            }
        );


        // --------------------------------------------------
        // IT-07-004
        // Verify AI Configuration Retrieval, Update and Persistence
        // --------------------------------------------------

        test(
            'IT-07-004 - Verify AI Configuration Retrieval, Update and Persistence',
            async ({ page }) => {

                // 1. Login as Super Admin.
                await loginAsSuperAdmin(page);

                // 2. Retrieve existing AI configuration.
                const initialResult =
                    await openAIConfigurationPage(page);

                const originalConfig = {
                    report_frequency_weight: Number(
                        initialResult.data.report_frequency_weight
                    ),
                    report_consistency_weight: Number(
                        initialResult.data.report_consistency_weight
                    ),
                    food_safety_weight: Number(
                        initialResult.data.food_safety_weight
                    ),
                    evidence_strength_weight: Number(
                        initialResult.data.evidence_strength_weight
                    ),
                    confidence_threshold: Number(
                        initialResult.data.confidence_threshold
                    )
                };

                const configUrl = initialResult.response.url();

                const superAdminToken =
                    await getAccessToken(page);

                // Verify the original values are displayed.
                expectConfigToMatch(
                    initialResult.data,
                    originalConfig
                );

                let originalConfigRestored = false;

                try {


                    // 3. Modify the four severity weights and confidence threshold.
                    // Slider order:
                    // 0 = Report Frequency
                    // 1 = Report Consistency
                    // 2 = Food Safety
                    // 3 = Evidence Strength
                    // 4 = Confidence Threshold

                    await setRangeValue(page, 0, 25);
                    await expect(
                        page.locator('input[type="range"]').nth(0)
                    ).toHaveValue('25');

                    await setRangeValue(page, 1, 25);
                    await expect(
                        page.locator('input[type="range"]').nth(1)
                    ).toHaveValue('25');

                    await setRangeValue(
                        page, 2,
                        UPDATED_CONFIG.food_safety_weight
                    );
                    await expect(
                        page.locator('input[type="range"]').nth(2)
                    ).toHaveValue(
                        String(UPDATED_CONFIG.food_safety_weight)
                    );

                    await setRangeValue(
                        page, 3,
                        UPDATED_CONFIG.evidence_strength_weight
                    );
                    await expect(
                        page.locator('input[type="range"]').nth(3)
                    ).toHaveValue(
                        String(UPDATED_CONFIG.evidence_strength_weight)
                    );

                    await setRangeValue(
                        page, 4,
                        UPDATED_CONFIG.confidence_threshold
                    );
                    await expect(
                        page.locator('input[type="range"]').nth(4)
                    ).toHaveValue(
                        String(UPDATED_CONFIG.confidence_threshold)
                    );

                    const expectedSliderValues = ['25', '25', '30', '20', '85'];

                    for (let i = 0; i < expectedSliderValues.length; i++) {
                        await expect(
                            page.locator('input[type="range"]').nth(i)
                        ).toHaveValue(expectedSliderValues[i]);
                    }

                    // 4. Verify total weight equals 100%.
                    await expect(
                        page.getByText('Total Weight: 100%', {
                            exact: true
                        })
                    ).toBeVisible();

                    // 5. Save configuration.
                    const updateResponsePromise = page.waitForResponse(
                        response => isAIConfigResponse(response, 'PUT')
                    );

                    await page.getByRole('button', {
                        name: /Save Configuration/i
                    }).click();

                    const updateResponse = await updateResponsePromise;

                    expect(updateResponse.status()).toBe(200);

                    const updateResult = await updateResponse.json();

                    expect(updateResult.success).toBe(true);

                    expectConfigToMatch(
                        updateResult.data,
                        UPDATED_CONFIG
                    );

                    await expect(
                        page.getByText(
                            'AI configuration saved successfully.',
                            { exact: true }
                        )
                    ).toBeVisible();

                    // 6. Verify updated configuration through
                    // another backend GET request.
                    const updatedConfigResponse =
                        await page.request.get(configUrl, {
                            headers: {
                                Authorization:
                                    `Bearer ${superAdminToken}`
                            }
                        });

                    expect(updatedConfigResponse.status()).toBe(200);

                    const updatedConfigResult =
                        await updatedConfigResponse.json();

                    expect(updatedConfigResult.success).toBe(true);

                    expectConfigToMatch(
                        updatedConfigResult.data,
                        UPDATED_CONFIG
                    );

                    // 7. Reload the page and verify persistence.
                    const reloadResponsePromise =
                        page.waitForResponse(
                            response =>
                                isAIConfigResponse(response, 'GET')
                        );

                    await page.reload();

                    const reloadResponse =
                        await reloadResponsePromise;

                    expect(reloadResponse.status()).toBe(200);

                    const reloadResult =
                        await reloadResponse.json();

                    expect(reloadResult.success).toBe(true);

                    expectConfigToMatch(
                        reloadResult.data,
                        UPDATED_CONFIG
                    );

                    // 8. Verify the updated values are displayed.
                    for (const value of [
                        '25%',
                        '30%',
                        '20%',
                        '85%'
                    ]) {
                        await expect(
                            page.getByText(value, {
                                exact: true
                            }).first()
                        ).toBeVisible();
                    }

                } finally {

                    // 9. Restore the original global configuration.
                    // This runs even if an earlier assertion fails.
                    const restoreResponse =
                        await page.request.put(configUrl, {
                            headers: {
                                Authorization:
                                    `Bearer ${superAdminToken}`,
                                'Content-Type': 'application/json'
                            },
                            data: originalConfig
                        });

                    expect(
                        restoreResponse.status(),
                        'Original AI configuration should be restored.'
                    ).toBe(200);

                    const restoreResult =
                        await restoreResponse.json();

                    expect(restoreResult.success).toBe(true);

                    expectConfigToMatch(
                        restoreResult.data,
                        originalConfig
                    );

                    originalConfigRestored = true;
                }

                expect(originalConfigRestored).toBe(true);

                // 10. Clear the Super Admin session.
                await page.evaluate(() => {
                    localStorage.clear();
                    sessionStorage.clear();
                });

                // 11. Login as normal approved Admin.
                await loginAsAdmin(page);

                // 12. Open AI Configuration as normal Admin.
                const adminConfigResult =
                    await openAIConfigurationPage(page);

                expectConfigToMatch(
                    adminConfigResult.data,
                    originalConfig
                );

                // 13. Verify the page is view-only.
                await expect(
                    page.getByText('View Only', {
                        exact: true
                    })
                ).toBeVisible();

                const sliders = page.locator(
                    'input[type="range"]'
                );

                await expect(sliders).toHaveCount(5);

                for (let i = 0; i < 5; i++) {
                    await expect(
                        sliders.nth(i)
                    ).toBeDisabled();
                }

                await expect(
                    page.getByRole('button', {
                        name: /Save Configuration/i
                    })
                ).toHaveCount(0);

                // 14. Verify backend rejects an unauthorized
                // configuration update request.
                const adminToken =
                    await getAccessToken(page);

                const unauthorizedResponse =
                    await page.request.put(
                        adminConfigResult.response.url(),
                        {
                            headers: {
                                Authorization:
                                    `Bearer ${adminToken}`,
                                'Content-Type': 'application/json'
                            },
                            data: {
                                ...originalConfig,
                                confidence_threshold: 81
                            }
                        }
                    );

                expect(
                    [401, 403]
                ).toContain(unauthorizedResponse.status());

                // 15. Verify unauthorized request did not
                // change the database configuration.
                const finalConfigResponse =
                    await page.request.get(
                        adminConfigResult.response.url(),
                        {
                            headers: {
                                Authorization:
                                    `Bearer ${adminToken}`
                            }
                        }
                    );

                expect(finalConfigResponse.status()).toBe(200);

                const finalConfigResult =
                    await finalConfigResponse.json();

                expect(finalConfigResult.success).toBe(true);

                expectConfigToMatch(
                    finalConfigResult.data,
                    originalConfig
                );

                console.log(
                    'IT-07-004 passed: AI configuration retrieval, Super Admin update, persistence, restoration and normal Admin access restrictions verified.'
                );
            }
        );

    }
);
