const supabase = require('../config/supabase');

class AIModel {

    // Get Master Ticket
    static async getMasterTicketById(ticketId) {
        const { data, error } = await supabase
            .from('abuse_master_tickets')
            .select('*')
            .eq('id', ticketId)
            .single();

        if (error) {
            throw new Error(error.message);
        }

        return data;
    }

    // Get ALL reports belonging to the Master Ticket
    static async getReportsByMasterTicketId(ticketId) {
        const { data, error } = await supabase
            .from('abuse_reports')
            .select(`
                id,
                reporter_uid,
                reasons,
                notes,
                created_at
            `)
            .eq('master_ticket_id', ticketId)
            .order('created_at', { ascending: true });

        if (error) {
            throw new Error(error.message);
        }

        return data || [];
    }

    // Get Food Listing details
    static async getListingById(listingId) {
        const { data, error } = await supabase
            .from('food_listings')
            .select(`
                id,
                event_name,
                short_description,
                food_type,
                food_tags,
                pickup_location,
                pickup_start,
                pickup_end
            `)
            .eq('id', listingId)
            .maybeSingle();

        if (error) {
            throw new Error(error.message);
        }

        return data;
    }

    static async acquireAnalysis(ticketId, version, token, manual) {
        const cutoff = new Date(Date.now() - 120000).toISOString();
        const conditions = ['ai_processing_token.is.null', 'ai_processing_version.neq.' + version];
        if (manual) conditions.push('ai_processing_started_at.lt.' + cutoff);
        let query = supabase.from('abuse_master_tickets').update({
            ai_processing_version: version,
            ai_processing_token: token,
            ai_processing_started_at: new Date().toISOString(),
            ai_analysis_status: 'processing',
            ai_analysis_error: null
        }).eq('id', ticketId).eq('report_count', version).eq('ticket_status','unresolved').or(conditions.join(','));
        if (!manual) query = query.lt('ai_analysis_version', version).or('ai_analysis_status.neq.failed,ai_processing_version.neq.' + version);
        const {data,error}=await query.select('id').maybeSingle();
        if(error) throw error;
        return !!data;
    }

    // Save AI analysis results to Master Ticket
    static async saveAIAnalysis(ticketId, expectedReportCount, result, token) {
        const { data, error } = await supabase
            .from('abuse_master_tickets')
            .update({
                calculated_severity_score: result.severityScore,

                ai_report_frequency_score: result.reportFrequencyScore,
                ai_report_consistency_score: result.reportConsistencyScore,
                ai_food_safety_score: result.foodSafetyScore,
                ai_evidence_strength_score: result.evidenceStrengthScore,
                ai_confidence_score: result.confidenceScore,
                ai_confidence_explanation: result.confidenceExplanation,
                ai_confidence_level: result.confidenceLevel,

                ai_behavioral_tag: result.behavioralTag,
                ai_insights_summary: result.insightsSummary,
                ai_suggested_action: result.suggestedAction,
                ai_flagged_snippets: result.flaggedSnippets,

                ai_analysis_status: 'completed',
                ai_analysis_version: expectedReportCount,
                ai_analysis_error: null,
                ai_processing_token: null,
                ai_processing_version: null,
                ai_processing_started_at: null,

                updated_at: new Date().toISOString()
            })
            .eq('id', ticketId)
            .eq('report_count', expectedReportCount)
            .eq('ai_processing_token', token)
            .eq('ticket_status','unresolved')
            .select()
            .maybeSingle();

        if (error) {
            throw new Error(error.message);
        }

        // No row updated means new reports arrived during AI analysis.
        if (!data) {
            return false;
        }

        return true;
    }

    // Update AI analysis status
    static async updateAIAnalysisStatus(ticketId, expectedReportCount, status, errorMessage = null, token) {
        const { data, error } = await supabase
            .from('abuse_master_tickets')
            .update({
                ai_analysis_status: status,
                ai_analysis_error: errorMessage,
                ai_processing_token: null,
                ai_processing_version: expectedReportCount,
                ai_processing_started_at: null
            })
            .eq('id', ticketId)
            .eq('report_count', expectedReportCount)
            .eq('ai_processing_token', token)
            .eq('ticket_status','unresolved')
            .select()
            .maybeSingle();

        if (error) {
            throw new Error(error.message);
        }

        return !!data;
    }
}

module.exports = AIModel;