import React, { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';

/**
 * The privacy policy, in full.
 *
 * The text lives in the SECTIONS array below rather than as a wall of hand-typed
 * JSX. It's a legal document that gets revised as a document — a section
 * inserted, a service provider added — and a flat data structure makes that a
 * one-line edit that can't accidentally break the markup around it. Every
 * paragraph still renders; nothing is collapsed or summarised.
 *
 * Paragraph shapes:
 *   'plain text'                       → a paragraph
 *   { label, text }                    → a paragraph with a bold lead-in
 *   { label, text, items: [{...}] }    → the above, plus an indented list
 */

const CONTACT_EMAIL = 'privacy@mindgigs.com';
const EFFECTIVE_DATE = 'August 9, 2026';

const SECTIONS = [
  {
    heading: '1. Who We Are',
    paragraphs: [
      "mindGigs operates the website at www.mindgigs.com. This Privacy Policy explains how we collect, use, share, and protect your personal information when you use our platform, including our expert marketplace, booking system, commission program, newsletter system, and all related services. By using mindGigs, you agree to this policy.",
    ],
  },
  {
    heading: '2. Information You Give Us',
    paragraphs: [
      {
        label: 'Account Registration',
        text: "When you sign up, we collect your name, email address, and password. You may register as an Expert or a Client. Experts additionally provide a professional headline, biography, expertise tags, social media links (LinkedIn, X, YouTube), profile photographs, and booking availability settings including working hours, available days, session duration, and timezone.",
      },
      {
        label: 'Payment Information',
        text: "Billing details, payment card information, and billing address are collected and processed directly by Stripe, our payment processor. We never see, access, or store your full card number. Stripe is PCI-DSS compliant.",
      },
      {
        label: 'Profile Content',
        text: "Experts upload session descriptions, subscription offerings, digital product files, book covers and descriptions, newsletter content, and any other material they publish on their profile page.",
      },
      {
        label: 'Communications',
        text: "Support requests, feedback, and any messages you send through the platform are stored to provide customer service.",
      },
      {
        label: 'Google Calendar Data',
        text: "If an Expert chooses to connect their Google Calendar, we request read-only access to their calendar's free/busy data through Google OAuth. We use this solely to check available time slots when Clients book sessions. We do not read event titles, descriptions, attendee lists, or any other calendar content — only whether a given time block is free or busy.",
      },
      {
        label: 'Newsletter Subscriptions',
        text: "When you subscribe to an Expert's newsletter on their public profile, we collect your email address and associate it with that Expert for the sole purpose of delivering their newsletters to you.",
      },
    ],
  },
  {
    heading: '3. Information We Collect Automatically',
    paragraphs: [
      "When you use the platform, we automatically collect your IP address, browser type and version, device type, operating system, pages you visit, time spent on each page, click patterns, referring URLs, and how you found us. We use cookies and similar tracking technologies to keep you logged in and to understand how the platform is used. Google Analytics collects anonymized usage data on our behalf.",
    ],
  },
  {
    heading: '4. Information from Third Parties',
    paragraphs: [
      {
        label: 'Google OAuth',
        text: "If you sign up or log in with Google, we receive your name, email address, and profile picture from Google. If you connect your Google Calendar, we receive an access token and refresh token that allow us to query your calendar's free/busy status. We store these tokens securely in our database and use them only for availability checking.",
      },
      {
        label: 'Stripe',
        text: "Our payment processor provides us with transaction confirmation data including payment status, amounts, timestamps, and session IDs. We do not receive your full card number from Stripe.",
      },
    ],
  },
  {
    heading: '5. How We Use Your Information',
    paragraphs: [
      "We use your information for the following purposes: to create and manage your account; to facilitate transactions between Experts and Clients; to process payments via Stripe and calculate commission splits; to create Google Meet video sessions for confirmed bookings; to send Google Calendar invitations to both parties for scheduled sessions; to check Expert availability via Google Calendar free/busy data when Clients book sessions; to send booking confirmation emails, session links, payment receipts, and payout notifications via our email system; to deliver Expert newsletters to subscribed email addresses via Gmail API; to display Expert profiles, offerings, and books to potential Clients; to track referral relationships and calculate affiliate commissions; to generate and validate referral and coupon codes; to improve, personalize, and optimize the platform; to detect, prevent, and address fraud, security issues, and abuse; and to comply with legal obligations and enforce our Terms of Service.",
    ],
  },
  {
    heading: '6. Commission and Referral Data',
    paragraphs: [
      "mindGigs operates a commission system where Experts earn 70% of every sale and mindGigs retains between 15% and 30% depending on referral involvement. When you sign up through an Expert's profile link, we record which Expert referred you by storing their user ID on your account permanently. This data is used solely to calculate lifetime referral commissions. When a coupon code is used at signup or checkout, we record which Expert or Client owns that code. Commission records including sale amounts, commission splits, and party identifiers are stored for financial compliance and are retained for seven years.",
      "Experts use their profile handle as their referral identifier. Clients who activate referral capabilities receive a system-generated coupon code. Both are stored on the user's account and in a separate codes collection for fast lookup during checkout.",
      "When you visit an Expert's public profile page, we store their identifier in your browser's local storage for 30 days to enable automatic referral tracking if you subsequently create an account. This data is stored locally on your device and is cleared after account creation.",
    ],
  },
  {
    heading: '7. Who Sees Your Information',
    paragraphs: [
      {
        label: 'Other Users',
        text: "Expert profiles including name, headline, biography, tags, offerings, books, and pricing are publicly visible to anyone visiting the platform. Client names and email addresses are shared with Experts only to the extent necessary to deliver purchased services, send booking confirmations, and create calendar events.",
      },
      {
        label: 'Service Providers',
        text: "We share data with the following third-party service providers who perform services on our behalf:",
        items: [
          {
            label: 'Stripe',
            text: "Payment processing. Receives transaction amounts, customer email, and billing details. Subject to Stripe's privacy policy at stripe.com/privacy.",
          },
          {
            label: 'Firebase (Google Cloud)',
            text: "Authentication, Firestore database, and file storage. Hosts all user accounts, booking records, commission data, subscriber lists, and uploaded content. Subject to Google Cloud's privacy policy.",
          },
          {
            label: 'Google Calendar API',
            text: "Creates calendar events with Google Meet links for confirmed bookings. Receives session title, date, time, and attendee email addresses (Expert and Client). For Experts who connect their calendar, reads free/busy data only. Subject to Google's privacy policy.",
          },
          {
            label: 'Google Meet',
            text: "Video sessions are conducted via Google Meet links generated through the Calendar API. Google processes audio and video data during sessions according to Google's privacy policy.",
          },
          {
            label: 'Gmail API',
            text: "Sends Expert newsletters to subscribers. Receives subscriber email addresses, newsletter subject and body content, and Expert sender information. Emails are sent through newsletter@mindgigs.com using domain-wide delegation. Subject to Google's privacy policy.",
          },
          {
            label: 'Resend',
            text: "Sends transactional emails including booking confirmations, payment receipts, and session links. Receives recipient email addresses and email content. Subject to Resend's privacy policy.",
          },
          {
            label: 'Google Analytics',
            text: "Collects anonymized usage data including pages visited, session duration, and interaction patterns. Subject to Google's privacy policy.",
          },
        ],
      },
      {
        label: 'Legal Disclosure',
        text: "We may disclose your information if required by law, to comply with a legal obligation, to protect our rights or property, to prevent fraud or abuse, to protect the personal safety of users or the public, or to defend against legal claims.",
      },
      {
        label: 'Business Transfers',
        text: "In the event of a merger, acquisition, or sale of assets, your information may be transferred as part of that transaction. We will notify registered users via email of any change in ownership.",
      },
    ],
  },
  {
    heading: '8. Google Calendar and Meet Integration',
    paragraphs: [
      "When an Expert connects their Google Calendar to mindGigs, we request the following OAuth scope: calendar.readonly. This grants us read-only access to query free/busy times. We do not read, modify, or delete any calendar events. The access token and refresh token are stored securely in our Firestore database. Experts can disconnect their Google Calendar at any time from their dashboard Settings, which immediately deletes the stored tokens.",
      "When a booking is confirmed and paid, our system creates a Google Calendar event using a mindGigs service account on a dedicated mindGigs calendar. This event includes the session title, scheduled date and time, and both the Expert and Client email addresses as attendees. Google automatically generates a Google Meet link attached to this event and sends calendar invitations to both parties. The Meet link, calendar event ID, and calendar link are stored on the booking record in our database.",
      "Google Meet sessions are conducted through Google's infrastructure. mindGigs does not record, monitor, or store any audio or video content from sessions.",
    ],
  },
  {
    heading: '9. Newsletter System',
    paragraphs: [
      "Experts can send newsletters to subscribers through mindGigs. Newsletters are composed in the Expert's dashboard and sent via the Gmail API through newsletter@mindgigs.com. Each email includes the Expert's name as the display sender and the Expert's personal email as the Reply-To address so that subscriber replies go directly to the Expert.",
      "Every newsletter email includes a mandatory unsubscribe link. Clicking it immediately removes you from that Expert's subscriber list. We do not share subscriber email addresses with Experts directly — Experts can see subscriber counts and delivery statistics but individual email addresses are only visible in the Expert's dashboard subscriber list.",
      "Subscriber data including email address, subscription date, status (active, unsubscribed, or bounced), and the Expert they subscribed to is stored in our Firestore database. Bounced email addresses are automatically marked and excluded from future sends. We implement sending rate limits (10 emails per batch with delays between batches) to maintain email deliverability and comply with Gmail sending policies.",
    ],
  },
  {
    heading: '10. Cookies and Local Storage',
    paragraphs: [
      {
        label: 'Essential Cookies',
        text: "We use cookies managed by Firebase Authentication to keep you logged in and maintain your session. These are necessary for the platform to function and cannot be disabled without losing access to your account.",
      },
      {
        label: 'Analytics Cookies',
        text: "Google Analytics sets cookies to collect anonymized usage data including pages visited, session duration, and navigation patterns. You can opt out by declining analytics cookies through our cookie consent banner or by installing the Google Analytics Opt-out Browser Add-on.",
      },
      {
        label: 'Functional Cookies',
        text: "Stripe and Firebase may set additional cookies for payment processing and authentication purposes. These are governed by their respective privacy policies.",
      },
      {
        label: 'Local Storage',
        text: "We use browser local storage to store referral tracking data (Expert identifier and 30-day expiry timestamp), cookie consent preferences, and UI state preferences. This data is stored only on your device and is not transmitted to our servers except when referral data is read during account creation.",
      },
    ],
  },
  {
    heading: '11. How Long We Keep Your Data',
    paragraphs: [
      "We retain your personal information for as long as your account is active or as needed to provide services. If you delete your account, we remove your personal data within 30 days except where retention is required by law or legitimate business purposes. Transaction records, commission data, and financial records are retained for seven years to comply with financial record-keeping requirements. Newsletter subscriber records are retained while the subscription is active and for 90 days after unsubscription to prevent duplicate re-subscription issues. Bounced email records are retained indefinitely to prevent repeated delivery attempts to invalid addresses.",
    ],
  },
  {
    heading: '12. How We Protect Your Data',
    paragraphs: [
      "All data transmitted between your browser and our servers is encrypted using TLS/SSL. Authentication is handled through Firebase with industry-standard security protocols. Payments are processed by Stripe, which maintains PCI-DSS Level 1 compliance. Google Calendar and Gmail API tokens are stored in Firestore with Firebase security rules restricting access to authorized functions only. Newsletter subscriber data is accessible only to the Expert who owns the subscriber list and to mindGigs administrators. We limit internal access to personal data to only those who need it to operate the platform. Domain-wide delegation credentials for the Gmail API are stored as encrypted Firebase secrets, not in source code or client-side storage.",
      "While we implement commercially reasonable security measures, no method of transmission over the Internet or electronic storage is 100% secure. We cannot guarantee absolute security of your data.",
    ],
  },
  {
    heading: '13. Your Rights and Choices',
    paragraphs: [
      {
        label: 'Access and Correction',
        text: "You can view and update your personal information at any time through your account dashboard.",
      },
      {
        label: 'Email Preferences',
        text: "You can unsubscribe from any Expert's newsletter using the unsubscribe link in the email. You will continue to receive transactional emails about your bookings, payments, and account activity as these are necessary for the operation of the services you purchased.",
      },
      {
        label: 'Google Calendar Disconnection',
        text: "Experts can disconnect their Google Calendar at any time from their dashboard Settings. This immediately deletes the stored OAuth tokens and stops availability checking against the external calendar.",
      },
      {
        label: 'Cookie Preferences',
        text: "You can control cookie preferences through the cookie consent banner shown on your first visit. You can also manage cookies through your browser settings.",
      },
      {
        label: 'Account Deletion',
        text: "You may request deletion of your account and associated personal data by emailing privacy@mindgigs.com. We will process your request within 30 days. Certain data may be retained as required by law, including financial transaction records and commission history which are anonymized but retained for seven years.",
      },
      {
        label: 'Data Portability',
        text: "You may request a copy of your personal data in a machine-readable format by emailing privacy@mindgigs.com.",
      },
    ],
  },
  {
    heading: '14. International Data Transfers',
    paragraphs: [
      "mindGigs is operated from the United States with development operations in Pakistan. Your information may be transferred to and processed in countries other than your country of residence, including the United States, where our Firebase servers, Stripe payment processing, and Google services are located. By using the platform, you consent to such transfers. We rely on the security measures of our service providers (Google Cloud, Stripe) to ensure adequate protection of your data during international transfers.",
    ],
  },
  {
    heading: "15. Children's Privacy",
    paragraphs: [
      "mindGigs is not intended for individuals under the age of 18. We do not knowingly collect personal information from children under 18. If we become aware that we have collected personal information from a child under 18, we will take steps to delete such information promptly. If you believe a child has created an account, please contact us at privacy@mindgigs.com.",
    ],
  },
  {
    heading: '16. Changes to This Policy',
    paragraphs: [
      "We may update this Privacy Policy from time to time to reflect changes in our practices, services, or legal requirements. We will notify registered users of material changes via email and update the effective date at the top of this page. Your continued use of the platform after such changes constitutes your acceptance of the updated policy. We encourage you to review this policy periodically.",
    ],
  },
  {
    heading: '17. Contact',
    paragraphs: [
      "For privacy-related questions, concerns, or requests, please contact us at:",
      { label: 'Email', text: CONTACT_EMAIL },
      { label: 'Website', text: 'www.mindgigs.com' },
    ],
  },
];

const bodyStyle = {
  fontSize: '0.88rem',
  color: 'var(--sl)',
  lineHeight: 1.7,
  margin: '0 0 14px',
};

const headingStyle = {
  fontSize: '0.95rem',
  fontWeight: 700,
  color: 'var(--gd)',
  margin: '0 0 12px',
};

/**
 * Turns the contact address into a mailto link wherever it appears in the body.
 * Split on the literal string rather than a regex over the whole document —
 * this is the only address in the text, and a general email matcher would also
 * catch newsletter@mindgigs.com, which is named as a sending address rather
 * than somewhere to write to.
 */
function linkifyContact(text) {
  const parts = String(text).split(CONTACT_EMAIL);
  if (parts.length === 1) return text;
  return parts.flatMap((part, i) => (
    i === 0
      ? [part]
      : [
          <a key={i} href={`mailto:${CONTACT_EMAIL}`} style={{ color: 'var(--teal)' }}>{CONTACT_EMAIL}</a>,
          part,
        ]
  ));
}

function Paragraph({ item }) {
  if (typeof item === 'string') return <p style={bodyStyle}>{linkifyContact(item)}</p>;

  return (
    <>
      <p style={bodyStyle}>
        <strong style={{ color: 'var(--gd)', fontWeight: 600 }}>{item.label}:</strong>{' '}
        {linkifyContact(item.text)}
      </p>
      {item.items && (
        <div style={{ margin: '0 0 14px', paddingLeft: 16, borderLeft: '2px solid rgba(25,181,166,0.15)' }}>
          {item.items.map((sub) => (
            <p key={sub.label} style={{ ...bodyStyle, margin: '0 0 10px' }}>
              <strong style={{ color: 'var(--gd)', fontWeight: 600 }}>{sub.label}:</strong>{' '}
              {linkifyContact(sub.text)}
            </p>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Stable anchor for a section, derived from its heading with the leading
 * number dropped: '10. Cookies and Local Storage' → 'cookies-and-local-storage'.
 * Renumbering the document therefore doesn't break a link someone shared, but
 * renaming a heading does — which is the right trade for a legal page where
 * headings are the stable part.
 */
function sectionId(heading) {
  return heading
    .replace(/^\d+\.\s*/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function PrivacyPolicy({ nav }) {
  // The footer's "Cookie Policy" links straight at section 10, and the ids make
  // any section shareable. Deferred a frame because the sections don't exist in
  // the DOM until after this first paint.
  useEffect(() => {
    const id = window.location.hash.replace(/^#/, '');
    if (!id) return;
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80 });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // nav() pushes real history entries (see App.jsx), so Back returns wherever
  // they came from — the signup form, most often. Falls back to the homepage
  // for someone who landed here with nothing behind them.
  const goBack = () => {
    if (window.history.length > 1) window.history.back();
    else nav('landingboard');
  };

  return (
    <div style={{ background: 'var(--cr)', minHeight: '100vh' }}>
      {/* Same bar as the public profile — this page is reachable from signup,
          where there is no other way back. */}
      <div
        style={{
          background: '#fff',
          borderBottom: '1px solid rgba(84,119,146,0.1)',
          padding: '20px 40px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          position: 'sticky',
          top: 0,
          zIndex: 50,
        }}
      >
        <span
          style={{
            fontFamily: 'var(--fb)',
            fontWeight: 700,
            fontSize: '1.1rem',
            color: '#0F172A',
            cursor: 'pointer',
            letterSpacing: '-0.04em',
            paddingLeft: 4,
          }}
          onClick={() => nav('landingboard')}
        >
          mind<span style={{ color: 'var(--teal)' }}>G</span>igs
        </span>
        <button
          className="btn btn-gh btn-sm"
          onClick={goBack}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <ArrowLeft size={14} /> Back
        </button>
      </div>

      <div style={{ maxWidth: 720, margin: '0 auto', padding: '48px 24px 80px' }}>
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--fu)',
            fontSize: '1.6rem',
            fontWeight: 800,
            color: 'var(--gd)',
            letterSpacing: '-0.02em',
          }}
        >
          Privacy Policy
        </h1>
        <p style={{ fontSize: '0.82rem', color: 'var(--mu)', fontStyle: 'italic', marginTop: 8 }}>
          Effective Date: {EFFECTIVE_DATE}
        </p>

        <div style={{ height: 1, background: 'rgba(0,0,0,0.06)', margin: '24px 0 8px' }} />

        {SECTIONS.map((section) => (
          <section key={section.heading} id={sectionId(section.heading)} style={{ marginTop: 28, scrollMarginTop: 80 }}>
            <h2 style={headingStyle}>{section.heading}</h2>
            {section.paragraphs.map((item, i) => (
              <Paragraph key={i} item={item} />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
