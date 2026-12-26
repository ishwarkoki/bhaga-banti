import type { EmailMessage } from './email.js';

export const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );

const layout = (title: string, body: string) => `
  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
    <h1 style="color: #4F46E5;">${title}</h1>
    ${body}
    <p style="margin-top: 30px; color: #666;">Best regards,<br>The Bhaga-Banti Team</p>
  </div>`;

/** Transactional email templates, with user-supplied text HTML-escaped. */
export const emailTemplates = {
  addedToGroup: (to: string, groupName: string, addedBy: string): EmailMessage => ({
    to,
    subject: `You've been added to ${groupName}`,
    html: layout(
      'New Group!',
      `<p>${escapeHtml(addedBy)} has added you to the group "${escapeHtml(groupName)}".</p>
    <p>You can now add expenses and see your balances in this group.</p>`,
    ),
  }),
  newExpense: (
    to: string,
    groupName: string,
    payerName: string,
    amount: string,
    description: string,
  ): EmailMessage => ({
    to,
    subject: `New expense in ${groupName}`,
    html: layout(
      'New Expense Added',
      `<p>${escapeHtml(payerName)} paid <strong>₹${escapeHtml(amount)}</strong> for "${escapeHtml(description)}" in ${escapeHtml(groupName)}.</p>
    <p>Your balance has been updated accordingly.</p>`,
    ),
  }),

  settlementRecorded: (to: string, fromName: string, amount: string): EmailMessage => ({
    to,
    subject: 'Payment Received!',
    html: layout(
      'Payment Received',
      `<p>You received <strong>₹${escapeHtml(amount)}</strong> from ${escapeHtml(fromName)}.</p>
    <p>Your balance has been updated.</p>`,
    ),
  }),

  groupInvite: (
    to: string,
    groupName: string,
    invitedBy: string,
    inviteLink: string,
  ): EmailMessage => ({
    to,
    subject: `Invitation to join ${groupName}`,
    html: layout(
      "You're Invited!",
      `<p>${escapeHtml(invitedBy)} has invited you to join the group "${escapeHtml(groupName)}" on Bhaga-Banti.</p>
    <p>Click the button below to accept the invitation:</p>
    <div style="text-align: center; margin: 30px 0;">
      <a href="${escapeHtml(inviteLink)}" style="background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Accept Invitation</a>
    </div>
    <p style="color: #666; font-size: 14px;">This invitation link will expire in 7 days.</p>`,
    ),
  }),

  passwordReset: (to: string, resetLink: string): EmailMessage => ({
    to,
    subject: 'Reset your Bhaga-Banti password / ଆପଣଙ୍କ ପାସୱାର୍ଡ ରିସେଟ୍ କରନ୍ତୁ',
    html: layout(
      'Reset your password / ପାସୱାର୍ଡ ରିସେଟ୍ କରନ୍ତୁ',
      `<p>We got a request to reset your Bhaga-Banti password. Click the button below to choose a new one.</p>
    <p>ଆପଣଙ୍କ ଭାଗ-ବାଣ୍ଟି ପାସୱାର୍ଡ ରିସେଟ୍ କରିବାକୁ ଅନୁରୋଧ ମିଳିଛି। ନୂଆ ପାସୱାର୍ଡ ବାଛିବାକୁ ତଳ ବଟନ୍ ଦବାନ୍ତୁ।</p>
    <div style="text-align: center; margin: 30px 0;">
      <a href="${escapeHtml(resetLink)}" style="background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Reset password / ପାସୱାର୍ଡ ରିସେଟ୍</a>
    </div>
    <p style="color: #666; font-size: 14px;">This link expires in 1 hour. If you did not ask for this, you can ignore this email. / ଏହି ଲିଙ୍କ୍ ୧ ଘଣ୍ଟାରେ ଶେଷ ହେବ। ଆପଣ ଏହା ମାଗି ନଥିଲେ, ଏହି ଇମେଲ୍ ଅଣଦେଖା କରନ୍ତୁ।</p>`,
    ),
  }),
};
