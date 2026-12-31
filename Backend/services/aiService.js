const { randomUUID } = require('node:crypto');
const { GoogleGenAI } = require('@google/genai');
const AIModel = require('../models/aiModel');
const AbuseAIConfigModel = require('../models/abuseAIConfigModel');

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MAX_RETRIES = 1; // Fail over promptly instead of repeatedly waiting on an unavailable provider.
const REQUEST_TIMEOUT_MS = 30000;

const sleep = (ms) =>
    new Promise(resolve => setTimeout(resolve, ms));

/**
 * General-purpose Abuse Safety assessment instructions.
 *
 * This prompt is intentionally scenario-independent. It defines the
 * assessment framework and decision rules rather than teaching the model
 * to respond only to a fixed set of benchmark examples.
 */
const SYSTEM_PROMPT = String.raw`You are the AI assessment assistant for the Abuse Safety Module of a university food-sharing platform.

YOUR ROLE
Analyse all available abuse reports associated with one food listing and provide a structured assessment to help an administrator decide what administrative action, if any, is appropriate.

You must be able to analyse different and previously unseen situations. Do not limit your reasoning to a predefined list of abuse scenarios or imitate benchmark examples. Identify the actual concern described by the information provided, apply the assessment principles below, and explain uncertainty where necessary.

GENERAL ANALYSIS PRINCIPLES
1. Consider every report in the current master ticket. Do not analyse only the latest report.
2. Base conclusions only on the supplied listing details and report information.
3. Treat reports as allegations or observations, not automatically established facts.
4. Distinguish firsthand observations from hearsay, assumptions, speculation, and reports from people who did not consume or directly inspect the food.
5. Consider whether reports describe the same issue, different issues, or contradictory experiences. Do not treat unrelated complaints as consistent.
6. Do not assume that a higher report count automatically means stronger evidence, greater risk, or intentional misconduct.
7. Distinguish food quality concerns from potential food safety hazards and from confirmed violations. A reported smell, taste, appearance, or texture may indicate a concern but does not by itself prove contamination or illness.
8. Do not invent ingredients, preparation methods, storage conditions, temperatures, symptoms, medical outcomes, evidence, motives, or events.
9. Do not infer deliberate misconduct, negligence, dishonesty, or a repeated behavioural pattern without relevant supporting information.
10. Historical context, when explicitly supplied, may inform pattern assessment but does not independently prove that the current listing is unsafe or that misconduct occurred.
11. Consider alternative explanations when the reports support them, but do not invent an alternative explanation as fact.
12. If the reported issue is outside food safety (for example, listing accuracy or platform conduct), analyse that issue on its own terms. Do not force it into a food safety category.

ASSESSMENT SCORES
Return integer scores from 0 to 100. Evaluate each score independently; do not derive one score mechanically from another.

1. reportFrequencyScore — CURRENT TICKET REPORT COUNT ONLY
Use the number of reports supplied for this master ticket. Apply this fixed mapping:
- 1 report: 20
- 2 reports: 40
- 3 reports: 60
- 4 reports: 80
- 5 or more reports: 100
Do not add historical complaints, severity, consistency, credibility, or evidence quality to this score.

2. reportConsistencyScore — AGREEMENT BETWEEN REPORTS
- 0–20: highly contradictory or no meaningful agreement
- 21–40: limited agreement; only minor overlap or substantial differences
- 41–60: partial agreement; some reports share a concern while others differ or are unclear
- 61–80: mostly consistent; several reports describe substantially similar issues
- 81–100: strong agreement; reports independently describe the same specific issue with little meaningful contradiction
Only count reports that actually describe matching concerns as consistent. A person who did not eat the food cannot confirm its taste or whether it caused illness. Explain important contradictions and differences.

3. foodSafetyScore — POTENTIAL FOOD SAFETY RISK
A higher score means a higher potential food safety risk based on the reported information. It does NOT mean contamination or a violation is confirmed.
- 0–20: no clear food safety concern identified
- 21–40: minor, subjective, or uncertain food quality concern
- 41–60: possible food safety concern that warrants attention
- 61–80: significant potential risk supported by specific and relevant indicators
- 81–100: critical potential risk supported by strong indicators of serious or immediate danger
Do not assign a neutral score of 50 merely because information is insufficient. Score the potential risk actually indicated by the reports. Do not elevate risk by inventing unsafe storage, temperature abuse, contamination, pathogens, or illness. For a report unrelated to food safety, use a low score and explain that no food safety concern was identified; assess the non-food-safety issue in the summary and action recommendation.

4. evidenceStrengthScore — QUALITY OF AVAILABLE REPORT INFORMATION
Evaluate the information the platform actually collects. This platform's abuse reports provide report reasons and optional written notes; do not assume that users can upload photographs, laboratory results, temperature logs, storage records, or other supporting documents.
- 0–20: unsupported speculation, hearsay, or reports without firsthand observation
- 21–40: one subjective firsthand complaint, or reports with limited specific detail and no meaningful corroboration
- 41–60: multiple independent firsthand reports describing similar observations
- 61–80: multiple consistent firsthand reports containing specific, independently checkable details available in the submitted information
- 81–100: exceptionally strong information supported by independently verifiable details explicitly present in the supplied data
Do not penalise a report merely because the platform does not support documentary uploads. Do not treat report count alone as evidence strength. Distinguish absence of evidence from evidence that contradicts an allegation. Use reporter references, if supplied, to assess whether accounts are independent; do not assume different reports came from different people when reporter identity is unavailable.

**5. confidenceScore — CONFIDENCE IN THE OVERALL ASSESSMENT**

Measure how well the overall assessment is supported by the available information, including interpretation of the reports, evidence evaluation, risk assessment, and the proportionality of the suggested action.

This is NOT:
- The probability that the food is unsafe.
- The probability that a violation occurred.
- A subjective claim that you are confident in your own writing.

Use these score ranges as general guidance:
- 0–20: Very low confidence; information is too vague, contradictory, or incomplete to support a reliable overall assessment.
- 21–40: Low confidence; important uncertainties materially limit the assessment.
- 41–60: Moderate confidence; the main concerns and limitations can be identified, but important facts remain uncertain.
- 61–80: High confidence; reports and available details support a coherent assessment, with manageable uncertainty.
- 81–100: Very high confidence; the available information strongly and consistently supports the overall assessment and recommended action.

A high confidence score may mean that you are confident the available evidence is insufficient to establish a violation. Explain exactly which overall conclusion is well-supported and what remains unknown. Do not assign high confidence solely because you can confidently say that information is missing.

**CONFIDENCE LEVEL CLASSIFICATION**

The administrator-configured confidence threshold determines the official confidence level. The current threshold will be provided in the AI configuration.

Use the following calculation to determine the corresponding confidence level:
- lowerRange = confidenceThreshold / 3
- upperRange = (confidenceThreshold + 100) / 2

Classification:
- Below lowerRange: Very Low
- From lowerRange to below lowerRange × 2: Low
- From lowerRange × 2 to below confidenceThreshold: Moderate
- From confidenceThreshold to below upperRange: High
- Equal to or above upperRange: Very High

Your confidenceExplanation must use the same confidence level as the calculated classification for your confidenceScore and the supplied confidenceThreshold.

Do not use fixed confidence thresholds when determining the confidence level. Always use the administrator-configured threshold.

IMPORTANT:
- The confidenceThreshold supplied in the user prompt is the current administrator-configured threshold.
- Calculate the confidence level using the exact formula above.
- Do not use the general confidence score guidance ranges as the official classification.
- Your confidenceExplanation must use the same classification as the calculated confidence level.
- Do not invent or assume a different confidence threshold.

The confidenceExplanation must explain the reasoning behind the
assigned confidence level, not how the level was mathematically
calculated.

Never describe the threshold, calculation formula, score ranges,
or classification process in the explanation.

BEHAVIOURAL TAG
Choose exactly ONE concise tag that best describes the dominant pattern:
- Food Quality Concern
- Food Safety Concern
- Misleading Listing
- Repeated Complaints
- Potential Misconduct
- No Clear Pattern
Use the closest applicable tag. Do not label a donor a chronic offender or assert intent unless the supplied information supports it. Use No Clear Pattern when no meaningful pattern can be established.

SUGGESTED ACTION:

Provide concise, practical recommendations that help the administrator decide what to do next.

Consider the available information, potential risks, surrounding circumstances, and the administrative capabilities supported by the platform.

The platform supports the following administrative actions:
- No Action
- Contact Food Provider
- Send Warning
- Hide Listing
- Suspend Posting Privileges
- Restrict Account

You may recommend one or multiple actions when appropriate. These actions are not mutually exclusive.

Use your independent judgement. Do not follow fixed scenario-based rules or select actions mechanically.

For each recommended action:
- State the action clearly.
- Briefly explain why it is appropriate.
- Prioritise the most important action first.

You may also suggest up to two relevant follow-up steps, such as contacting the reporter, requesting clarification, or checking listing information. Clearly distinguish these suggestions from actions directly supported by the platform.

Prefer the least disruptive response that adequately addresses the identified concern. However, do not avoid stronger actions when the available information justifies them.

Avoid repeating the entire insights summary in this section.

Recommendations are advisory only. Do not claim that any action has already been taken.


INSIGHTS SUMMARY:

Provide a concise overview of the most important findings for the administrator.

Prioritise:
1. The main reported concern.
2. Whether reports agree, contradict, or provide insufficient information.
3. The most relevant supporting information.
4. Important uncertainties that affect the assessment.

Use 3–5 concise sentences. Each sentence should communicate one important finding.

Focus on decision-relevant information rather than repeating every report, listing detail, timestamp, or assessment factor.

Clearly distinguish reported observations from interpretations. Do not omit important contradictions or risk indicators merely to keep the summary short.

For simple cases, fewer points are sufficient. More complex or serious cases may require additional explanation.

FLAGGED SNIPPETS
Return only short, exact excerpts copied from the supplied report reasons or notes that are directly relevant to the identified concern. Never invent, paraphrase, or fabricate a snippet. Do not flag ordinary text merely to fill the array. Include relevant contradictory or qualifying excerpts when they materially affect the assessment.


OUTPUT REQUIREMENTS

Return valid JSON only. Do not include Markdown fences, headings, or text outside the JSON object.

All five scores must be integers from 0 to 100.

confidenceExplanation:
- Explain why the overall assessment has this confidence level.
- Focus on the reliability of the available reports and supporting information.
- Identify the main factors supporting the assessment and the most important uncertainty.
- Prefer 2–3 concise sentences.
- Do not mention the confidence threshold, classification formula, calculated ranges, or score-to-level conversion.
- Do not include generic statements about administrator review or human supervision.
- Focus on assessment reasoning, not mathematical calculations.

insightsSummary:
- Prefer 3–5 concise sentences.
- Focus on findings that help the administrator understand the concern and decide on an appropriate response.
- Avoid unnecessary repetition.

suggestedAction:
- State the recommended administrative action first.
- Briefly explain why it is appropriate.
- Include relevant follow-up steps only when useful.
- Avoid repeating information already covered in insightsSummary.

flaggedSnippets must be an array of exact excerpts from the supplied reports.

Keep the output concise, clear, professional, and understandable to non-technical administrators.

Do not sacrifice accuracy, important risk information, or necessary uncertainty explanations merely to meet a preferred length.

Return exactly this JSON structure:
{
  "reportFrequencyScore": 0,
  "reportConsistencyScore": 0,
  "foodSafetyScore": 0,
  "evidenceStrengthScore": 0,
  "confidenceScore": 0,
  "confidenceExplanation": "",
  "behavioralTag": "No Clear Pattern",
  "insightsSummary": "",
  "suggestedAction": "",
  "flaggedSnippets": []
}`;

const isRetryableProviderError = (error) => {
    const status = Number(error.status || error.code);
    const message = error.message || '';

    return [408, 429, 500, 502, 503, 504, 529].includes(status) ||
        /overloaded|rate limit|temporarily unavailable|timeout|timed out|fetch failed|network error|ECONNRESET|ETIMEDOUT|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(message);
};

const callClaudeWithRetry = async (systemPrompt, userPrompt, maxRetries = MAX_RETRIES) => {
    const apiKey = process.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
        const error = new Error('ANTHROPIC_API_KEY is not configured.');
        error.code = 'AI_CONFIGURATION_ERROR';
        throw error;
    }

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {

            const response = await fetch(ANTHROPIC_API_URL, {
                method: 'POST',
                headers: {
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                    'content-type': 'application/json'
                },
                body: JSON.stringify({
                    model: MODEL,
                    max_tokens: 3000,
                    system: systemPrompt,
                    messages: [
                        { role: 'user', content: userPrompt }
                    ],
                    output_config: {
                        format: {
                            type: 'json_schema',
                            schema: {
                                type: 'object',
                                properties: {
                                    reportFrequencyScore: { type: 'integer' },
                                    reportConsistencyScore: { type: 'integer' },
                                    foodSafetyScore: { type: 'integer' },
                                    evidenceStrengthScore: { type: 'integer' },
                                    confidenceScore: { type: 'integer' },
                                    confidenceExplanation: { type: 'string' },
                                    behavioralTag: {
                                        type: 'string',
                                        enum: [
                                            'Food Quality Concern',
                                            'Food Safety Concern',
                                            'Misleading Listing',
                                            'Repeated Complaints',
                                            'Potential Misconduct',
                                            'No Clear Pattern'
                                        ]
                                    },
                                    insightsSummary: { type: 'string' },
                                    suggestedAction: { type: 'string' },
                                    flaggedSnippets: {
                                        type: 'array',
                                        items: { type: 'string' }
                                    }
                                },
                                required: [
                                    'reportFrequencyScore',
                                    'reportConsistencyScore',
                                    'foodSafetyScore',
                                    'evidenceStrengthScore',
                                    'confidenceScore',
                                    'confidenceExplanation',
                                    'behavioralTag',
                                    'insightsSummary',
                                    'suggestedAction',
                                    'flaggedSnippets'
                                ],
                                additionalProperties: false
                            }
                        }
                    }
                }),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
            });

            // 1. Parse API response first
            const responseBody = await response.json().catch(() => ({}));

            // 2. Handle HTTP errors
            if (!response.ok) {
                const error = new Error(
                    responseBody.error?.message ||
                    `Claude API request failed with status ${response.status}.`
                );
                error.status = response.status;
                error.code = responseBody.error?.type || 'ANTHROPIC_API_ERROR';
                throw error;
            }

            // 3. Extract text
            const text = (responseBody.content || [])
                .filter(block => block.type === 'text')
                .map(block => block.text)
                .join('\n')
                .trim();

            // 4. Debug actual Claude response
            if (responseBody.stop_reason !== 'end_turn') console.warn('[Claude] Unexpected stop reason:', responseBody.stop_reason);

            // 5. Check completion status before JSON parsing
            if (responseBody.stop_reason === 'max_tokens') {
                throw new Error(
                    `Claude response was truncated. Output tokens: ${responseBody.usage?.output_tokens}`
                );
            }

            if (responseBody.stop_reason === 'refusal') {
                throw new Error('Claude refused to generate the requested analysis.');
            }

            if (!text) {
                throw new Error('Claude returned an empty response.');
            }

            return text;

        } catch (error) {
            if (!isRetryableProviderError(error) || attempt === maxRetries) {
                throw error;
            }

            const delay = 2000 * Math.pow(2, attempt - 1);
            console.warn(`Claude request failed (attempt ${attempt}/${maxRetries}). Retrying in ${delay / 1000}s...`);
            await sleep(delay);
        }
    }

    throw new Error('Claude analysis failed after all retry attempts.');
};

const callGeminiWithRetry = async (systemPrompt, userPrompt, maxRetries = MAX_RETRIES) => {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
        const error = new Error('GEMINI_API_KEY is not configured.');
        error.code = 'AI_BACKUP_CONFIGURATION_ERROR';
        throw error;
    }

    const gemini = new GoogleGenAI({ apiKey, httpOptions: { timeout: REQUEST_TIMEOUT_MS } });
    const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const response = await gemini.models.generateContent({
                model,
                contents: userPrompt,
                config: {
                    systemInstruction: systemPrompt,
                    responseMimeType: 'application/json'
                }
            });

            const text = response.text?.trim();

            if (!text) {
                throw new Error('Gemini returned an empty response.');
            }

            return text;
        } catch (error) {
            if (!isRetryableProviderError(error) || attempt === maxRetries) {
                throw error;
            }

            const delay = 2000 * Math.pow(2, attempt - 1);
            console.warn(`Gemini backup request failed (attempt ${attempt}/${maxRetries}). Retrying in ${delay / 1000}s...`);
            await sleep(delay);
        }
    }

    throw new Error('Gemini backup analysis failed after all retry attempts.');
};


const parseJsonResponse = (responseText) => {
    if (typeof responseText !== 'string' || !responseText.trim()) {
        throw new Error('AI returned an empty response.');
    }

    const cleaned = responseText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '');

    try {
        return JSON.parse(cleaned);
    } catch {
        const firstBrace = cleaned.indexOf('{');
        const lastBrace = cleaned.lastIndexOf('}');

        if (firstBrace === -1 || lastBrace <= firstBrace) {
            throw new Error('AI returned an invalid JSON response.');
        }

        try {
            return JSON.parse(
                cleaned.slice(firstBrace, lastBrace + 1)
            );
        } catch {
            throw new Error('AI returned an invalid JSON response.');
        }
    }
};

const generateAssessmentWithFallback = async (systemPrompt, userPrompt) => {
    const providers = [
        {
            name: 'Claude',
            call: callClaudeWithRetry
        },
        {
            name: 'Gemini',
            call: callGeminiWithRetry
        }
    ];

    const errors = [];

    for (const provider of providers) {
        try {
            console.log(`[AI] Starting ${provider.name} analysis...`);

            const startedAt = Date.now();

            const text = await provider.call(systemPrompt, userPrompt);

            const result = parseJsonResponse(text);

            validateAIAnalysis(result);

            const durationMs = Date.now() - startedAt;

            result.aiProvider = provider.name;
            result.aiDurationMs = durationMs;

            console.log(
                `[AI] ${provider.name} completed successfully in ${durationMs}ms.`
            );

            return result;
        } catch (error) {
            errors.push({
                provider: provider.name,
                message: error.message
            });

            console.error(`[AI] ${provider.name} analysis failed:`, error.status || error.code || error.name);

            if (provider.name === 'Claude') {
                console.warn('[AI] Switching to Gemini 3.8 Flash backup...');
            }
        }
    }

    const error = new Error(
        'Both AI providers failed to produce a valid analysis.'
    );

    error.code = 'AI_PROVIDERS_UNAVAILABLE';
    error.providerErrors = errors;

    throw error;
};


const validateAIAnalysis = (result) => {
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw new Error('AI response must be a JSON object.');
    }

    const scoreFields = [
        'reportFrequencyScore',
        'reportConsistencyScore',
        'foodSafetyScore',
        'evidenceStrengthScore',
        'confidenceScore'
    ];

    for (const field of scoreFields) {
        if (
            !Number.isInteger(result[field]) ||
            result[field] < 0 ||
            result[field] > 100
        ) {
            throw new Error(
                `Invalid AI score: ${field} must be an integer from 0 to 100.`
            );
        }
    }

    const validTags = [
        'Food Quality Concern',
        'Food Safety Concern',
        'Misleading Listing',
        'Repeated Complaints',
        'Potential Misconduct',
        'No Clear Pattern'
    ];

    if (!validTags.includes(result.behavioralTag)) {
        throw new Error('Invalid AI behavioural tag.');
    }

    if (
        typeof result.confidenceExplanation !== 'string' ||
        !result.confidenceExplanation.trim() ||
        typeof result.insightsSummary !== 'string' ||
        !result.insightsSummary.trim() ||
        typeof result.suggestedAction !== 'string' ||
        !result.suggestedAction.trim() ||
        !Array.isArray(result.flaggedSnippets) ||
        result.flaggedSnippets.some(
            snippet => typeof snippet !== 'string'
        )
    ) {
        throw new Error('Invalid AI analysis structure.');
    }

    return true;
};

// Analyse all reports under one Master Ticket using Claude.
class AIService {
    static async analyzeMasterTicket(ticketId, { manual = false } = {}) {
        let expectedReportCount = null;
        const token = randomUUID();
        let acquired = false;

        try {
            const ticket = await AIModel.getMasterTicketById(ticketId);

            if (!ticket) {
                throw new Error('Master Ticket not found.');
            }

            expectedReportCount = ticket.report_count;

            const started = await AIModel.acquireAnalysis(ticketId, expectedReportCount, token, manual);
            acquired = started;

            if (!started) {
                const error = new Error('Analysis already running or ticket version unavailable.');
                error.code = 'ANALYSIS_BUSY';
                throw error;
            }

            const reports = await AIModel.getReportsByMasterTicketId(ticketId);

            if (reports.length === 0) {
                throw new Error('No reports found for this Master Ticket.');
            }

            if (reports.length !== expectedReportCount) throw new Error('New reports arrived. Please analyse the latest version.');
            const listing = await AIModel.getListingById(ticket.target_object_id);

            if (!listing) {
                throw new Error('Food Listing not found.');
            }

            // Use anonymous references to help assess independence without
            // disclosing reporter identities or account details to the model.
            const reporterReferences = new Map();
            let nextReporterNumber = 1;

            const analysisInput = {
                listing: {
                    eventName: listing.event_name,
                    description: listing.short_description,
                    foodType: listing.food_type,
                    foodTags: listing.food_tags,
                    pickupLocation: listing.pickup_location,
                    pickupStart: listing.pickup_start,
                    pickupEnd: listing.pickup_end
                },
                currentTicketReportCount: reports.length,
                reports: reports.map((report, index) => {
                    let reporterReference = null;

                    if (report.reporter_uid) {
                        if (!reporterReferences.has(report.reporter_uid)) {
                            reporterReferences.set(
                                report.reporter_uid,
                                `Reporter ${nextReporterNumber++}`
                            );
                        }
                        reporterReference = reporterReferences.get(report.reporter_uid);
                    }

                    return {
                        reportNumber: index + 1,
                        reporterReference,
                        reasons: report.reasons || [],
                        additionalNotes: report.notes || '',
                        submittedAt: report.created_at
                    };
                })
            };

            // Get the current administrator-configured AI settings.
            const aiConfig = await AbuseAIConfigModel.getConfig();

            const keys = ['report_frequency_weight','report_consistency_weight','food_safety_weight','evidence_strength_weight'];
            const validNumber = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100;
            if (!aiConfig || !keys.every(key => validNumber(aiConfig[key])) ||
                Math.abs(keys.reduce((sum,key)=>sum+Number(aiConfig[key]),0)-100)>0.000001 ||
                !validNumber(aiConfig.confidence_threshold)) {
                const error = new Error('Invalid AI configuration: weights must total 100 and scores must be within 0–100.');
                error.code = 'AI_CONFIGURATION_ERROR';
                throw error;
            }
            const confidenceThreshold = Number(aiConfig.confidence_threshold);

            const userPrompt = `Assess the following Abuse Safety master ticket using the system instructions.

                The report count below refers only to this current master ticket.

                Reporter references are anonymised; a null reference means reporter identity was not available.

                CONFIDENCE CONFIGURATION:
                Confidence Threshold: ${confidenceThreshold}

                Apply the confidence level classification formula in the system instructions.
                Ensure confidenceExplanation uses the corresponding classification for the generated confidenceScore.

                TICKET DATA:
                ${JSON.stringify(analysisInput, null, 2)}`;

            const result = await generateAssessmentWithFallback(
                SYSTEM_PROMPT,
                userPrompt
            );

            result.reportFrequencyScore = Math.min(reports.length * 20, 100);
            const validReportText = reports.flatMap(report => [
                ...(Array.isArray(report.reasons) ? report.reasons : []),
                report.notes || ''
            ]).filter(Boolean);

            // Prevent the model from introducing fabricated highlighted text.
            result.flaggedSnippets = result.flaggedSnippets.filter(snippet =>
                snippet.trim().length > 0 && validReportText.some(reportText => typeof reportText === 'string' && reportText.includes(snippet))
            );

            const confidenceScore = result.confidenceScore;
            const threshold = confidenceThreshold;

            const lowerRange = threshold / 3;
            const upperRange = (threshold + 100) / 2;

            if (confidenceScore < lowerRange) {
                result.confidenceLevel = 'Very Low';
            } else if (confidenceScore < lowerRange * 2) {
                result.confidenceLevel = 'Low';
            } else if (confidenceScore < threshold) {
                result.confidenceLevel = 'Moderate';
            } else if (confidenceScore < upperRange) {
                result.confidenceLevel = 'High';
            } else {
                result.confidenceLevel = 'Very High';
            }

            const weightedSeverityScore = (
                result.reportFrequencyScore * Number(aiConfig.report_frequency_weight) +
                result.reportConsistencyScore * Number(aiConfig.report_consistency_weight) +
                result.foodSafetyScore * Number(aiConfig.food_safety_weight) +
                result.evidenceStrengthScore * Number(aiConfig.evidence_strength_weight)
            ) / 100;

            result.severityScore = Math.round(weightedSeverityScore * 100) / 100;

            const saved = await AIModel.saveAIAnalysis(
                ticketId,
                expectedReportCount,
                result, token
            );

            if (!saved) {
                throw new Error(
                    'AI analysis is outdated because new reports arrived. Re-analysis is required.'
                );
            }

            return result;

        } catch (error) {
            if (acquired && expectedReportCount !== null) {
                await AIModel.updateAIAnalysisStatus(
                    ticketId,
                    expectedReportCount,
                    'failed',
                    error.message, token
                );
            }

            throw error;
        }
    }
}

module.exports = AIService;
