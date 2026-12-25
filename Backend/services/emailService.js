
const { Resend } = require('resend');

const sendEmail = async ({ to, subject, html, text }) => {
    if (!process.env.RESEND_API_KEY) {
        throw new Error('RESEND_API_KEY is not configured.');
    }

    if (!process.env.RESEND_FROM_EMAIL) {
        throw new Error('RESEND_FROM_EMAIL is not configured.');
    }

    const resend = new Resend(process.env.RESEND_API_KEY);

    const { data, error } = await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
        ...(text ? { text } : {})
    });

    if (error) {
        throw new Error(`Email sending failed: ${error.message}`);
    }

    return data;
};

module.exports = {
    sendEmail
};
