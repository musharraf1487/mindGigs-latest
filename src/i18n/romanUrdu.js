/**
 * romanUrdu.js
 * The Roman-Urdu (Urdu written in Latin letters) dictionary for the site UI.
 *
 * Why a dictionary and not a full i18n refactor:
 * The app was built with English strings hardcoded directly in hundreds of
 * components, and there is no translation engine on the market that outputs
 * Roman Urdu (engines produce Urdu in Arabic script, not "Aap kaise hain"-style
 * Latin Urdu). So the realistic way to switch the whole site is a lookup table:
 * SiteTranslator walks the rendered page and swaps any English phrase it finds
 * here for its Roman-Urdu equivalent. Anything NOT in this table simply stays
 * in English — nothing breaks, it just isn't translated yet. Grow the table and
 * more of the site turns over; no component edits required.
 *
 * NOTE FOR A NATIVE SPEAKER: these translations are a solid first pass and
 * should be reviewed. Roman Urdu has no single standard spelling, so feel free
 * to adjust. Keys MUST stay the exact English text as it appears on screen.
 */

export const LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'ur-RO', label: 'Roman Hindi/Urdu', native: 'Roman Hindi/Urdu' },
];

export const DEFAULT_LANGUAGE = 'en';

export function isSupportedLanguage(code) {
  return LANGUAGES.some((l) => l.code === code);
}

/**
 * English phrase (exactly as rendered) → Roman Urdu.
 * Matching is whitespace-normalised and case-sensitive on the key.
 */
export const ROMAN_URDU = {
  // ── Navigation ────────────────────────────────────────────────────────────
  'Home': 'Home',
  'Experts': 'Mahireen',
  'Browse Experts': 'Mahireen Dekhein',
  'Find an Expert': 'Mahir Talash Karein',
  'Find Experts': 'Mahireen Talash Karein',
  'Blog': 'Blog',
  'Pricing': 'Qeematain',
  'Log In': 'Log In',
  'Login': 'Login',
  'Sign In': 'Sign In',
  'Sign Up': 'Sign Up',
  'Sign up': 'Sign up',
  'Sign Up Free': 'Muft Sign Up',
  'Get Started': 'Shuru Karein',
  'Get Started Free': 'Muft Shuru Karein',
  'Log Out': 'Log Out',
  'Logout': 'Logout',
  'Sign Out': 'Sign Out',
  'Dashboard': 'Dashboard',
  'Settings': 'Settings',
  'Profile': 'Profile',
  'My Profile': 'Mera Profile',
  'View Profile': 'Profile Dekhein',
  'Menu': 'Menu',
  'Search': 'Talash',
  'Search...': 'Talash karein...',
  'Become an Expert': 'Expert Banein',

  // ── Common actions / buttons ────────────────────────────────────────────────
  'Book a Call': 'Call Book Karein',
  'Book a Session': 'Session Book Karein',
  'Book Now': 'Abhi Book Karein',
  'Book Consultation': 'Consultation Book Karein',
  'Learn More': 'Mazeed Jaanein',
  'Read More': 'Mazeed Parhein',
  'See All': 'Sab Dekhein',
  'View All': 'Sab Dekhein',
  'Save': 'Mehfooz Karein',
  'Save Changes': 'Tabdeeliyan Mehfooz Karein',
  'Saving...': 'Mehfooz ho raha hai...',
  'Saved': 'Mehfooz ho gaya',
  'Cancel': 'Mansookh Karein',
  'Continue': 'Jari Rakhein',
  'Submit': 'Jama Karein',
  'Next': 'Agla',
  'Back': 'Wapas',
  'Previous': 'Pichla',
  'Delete': 'Hazf Karein',
  'Remove': 'Hataein',
  'Edit': 'Tarmeem Karein',
  'Add': 'Shamil Karein',
  'Add New': 'Naya Shamil Karein',
  'Close': 'Band Karein',
  'Confirm': 'Tasdeeq Karein',
  'Apply': 'Lagoo Karein',
  'Send': 'Bhejein',
  'Send Message': 'Paighaam Bhejein',
  'Upload': 'Upload Karein',
  'Upload image': 'Tasveer Upload Karein',
  'Change image': 'Tasveer Tabdeel Karein',
  'Download': 'Download Karein',
  'Copy': 'Copy Karein',
  'Copied!': 'Copy ho gaya!',
  'Share': 'Share Karein',
  'View': 'Dekhein',
  'Update': 'Update Karein',
  'Create': 'Banaein',
  'Done': 'Mukammal',
  'Loading...': 'Load ho raha hai...',
  'Loading': 'Load ho raha hai',
  'Please wait...': 'Baraaye meharbani intezaar karein...',
  'Yes': 'Haan',
  'No': 'Nahi',
  'OK': 'Theek hai',
  'Optional': 'Ikhtiyari',
  'Required': 'Zaroori',

  // ── Settings ──────────────────────────────────────────────────────────────
  'General': 'Aam',
  'Notifications': 'Ittila’at',
  'Billing': 'Billing',
  'Expert Profile': 'Expert Profile',
  'Language': 'Zabaan',
  'Display Language': 'Display Zabaan',
  'Account': 'Account',
  'Your account, profile, notifications and payouts — one place.':
    'Aap ka account, profile, ittila’at aur payouts — aik hi jagah.',
  'Change Password': 'Password Tabdeel Karein',
  'Current Password': 'Mojooda Password',
  'New Password': 'Naya Password',
  'Full Name': 'Poora Naam',
  'Phone': 'Phone',
  'Phone Number': 'Phone Number',
  'Location': 'Maqaam',
  'Delete Account': 'Account Hazf Karein',
  'Danger Zone': 'Khatray Ka Elaqa',
  'Start Selling on mindGigs': 'mindGigs par bechna shuru karein',

  // ── Auth ────────────────────────────────────────────────────────────────────
  'Email': 'Email',
  'Email Address': 'Email Pata',
  'Password': 'Password',
  'Confirm Password': 'Password ki Tasdeeq',
  'Forgot Password?': 'Password Bhool Gaye?',
  'Forgot your password?': 'Apna password bhool gaye?',
  'Create Account': 'Account Banaein',
  'Create your account': 'Apna account banaein',
  'Welcome back': 'Khush Aamdeed',
  'Welcome Back': 'Khush Aamdeed',
  'Remember me': 'Mujhe yaad rakhein',
  'Already have an account?': 'Pehle se account hai?',
  'Don’t have an account?': 'Account nahi hai?',

  // ── Dashboard / sections ─────────────────────────────────────────────────────
  'Overview': 'Jaiza',
  'Bookings': 'Bookings',
  'My Bookings': 'Meri Bookings',
  'Messages': 'Paighamat',
  'Earnings': 'Aamdani',
  'Payouts': 'Payouts',
  'Highlights': 'Highlights',
  'Custom Offerings': 'Custom Offerings',
  'Books': 'Kitabein',
  'Products': 'Mahsoolat',
  'Digital Products': 'Digital Mahsoolat',
  'Newsletter': 'Newsletter',
  'Affiliate': 'Affiliate',
  'Analytics': 'Analytics',
  'Users': 'Users',
  'Transactions': 'Len Den',
  'Reviews': 'Jaizay',
  'History': 'Tareekh',
  'Sessions': 'Sessions',
  '1:1 Sessions': '1:1 Sessions',
  'Purchases': 'Khareedari',

  // ── Public profile / content ─────────────────────────────────────────────────
  'About': 'Baare Mein',
  'No reviews yet': 'Abhi tak koi jaiza nahi',
  'Leave a Review': 'Jaiza Likhein',
  'Write a Review': 'Jaiza Likhein',
  'per session': 'fi session',
  'Add Highlight': 'Highlight Shamil Karein',
  'Edit Highlight': 'Highlight Tarmeem Karein',
  'No highlights yet': 'Abhi tak koi highlight nahi',
  'Showcase awards, press mentions, and other achievements.':
    'Awards, press mentions aur deegar kaamyabiyan numayaan karein.',

  // ── Footer ──────────────────────────────────────────────────────────────────
  'Privacy Policy': 'Privacy Policy',
  'Terms': 'Shara’it',
  'Terms of Service': 'Shara’it-e-Khidmat',
  'Contact': 'Raabta',
  'Contact Us': 'Humse Raabta Karein',
  'About Us': 'Humaare Baare Mein',
  'Help': 'Madad',
  'Support': 'Support',
  'Currency': 'Currency',
  'Follow us': 'Hamein follow karein',
  'All rights reserved.': 'Tamaam haqooq mehfooz hain.',

  // ── Booking flow ────────────────────────────────────────────────────────────
  // Step indicator
  'Pick a time': 'Waqt chunein',
  'Your details': 'Aap ki tafseelat',
  'Confirm & pay': 'Tasdeeq aur adaigi',
  'create your account': 'apna account banayein',
  // Calendar / slot picking
  'Previous month': 'Pichla maheena',
  'Next month': 'Agla maheena',
  'No open slots this month. Try the next month.':
    'Is maheenay koi slot khaali nahi. Agla maheena try karein.',
  'Continue to sign up': 'Sign up jari rakhein',
  'Sign in': 'Sign in',
  // Details step
  'Your name': 'Aap ka naam',
  'Your email': 'Aap ki email',
  'Your Google Calendar invite and Meet link go here.':
    'Aap ka Google Calendar invite aur Meet link yahan aayega.',
  'Phone number (optional)': 'Phone number (ikhtiyari)',
  'Coupon code (optional)': 'Coupon code (ikhtiyari)',
  'Have a coupon code?': 'Coupon code hai?',
  'Checking code…': 'Code check ho raha hai…',
  // Confirm & pay
  'Confirm your call': 'Apni call ki tasdeeq karein',
  'Review & pay': 'Jaiza aur adaigi',
  'Expert': 'Mahir',
  'Session': 'Session',
  'Duration': 'Muddat',
  'Date': 'Tareekh',
  'Time': 'Waqt',
  'Total': 'Kul',
  'Paid': 'Ada shuda',
  'Free': 'Muft',
  'Booking…': 'Booking ho rahi hai…',
  'Confirm Your Time': 'Apna Waqt Tasdeeq Karein',
  'Confirm Booking': 'Booking Tasdeeq Karein',
  'Processing…': 'Process ho raha hai…',
  'Confirm & Pay': 'Tasdeeq aur Adaigi',
  'Secured by Stripe · 256-bit encryption': 'Stripe se mehfooz · 256-bit encryption',
  'Converted prices are indicative — your card is charged in US dollars, and your bank or Stripe may convert at its own rate at checkout.':
    'Tabdeel shuda qeematain sirf andazan hain — aap ke card se US dollars mein charge liya jata hai, aur aap ka bank ya Stripe checkout par apni rate se tabdeel kar sakta hai.',
  'You\'ve already paid — this just locks in your time. No further charge.':
    'Aap pehle hi adaigi kar chuke hain — yeh sirf aap ka waqt pakka karta hai. Koi mazeed charge nahi.',
  // Success screen
  'Booking Confirmed!': 'Booking ki tasdeeq ho gayi!',
  '✓ Confirmed': '✓ Tasdeeq shuda',
  'Go to Dashboard': 'Dashboard par jaayen',
  'Back to Home': 'Wapas Home',
  'A Google Calendar invite with your Google Meet link is on its way to your email.':
    'Aap ke Google Meet link ke saath Google Calendar invite aap ki email par bheja ja raha hai.',
  // Toasts / errors
  'Please enter your name and email.': 'Baraaye meharbani apna naam aur email darj karein.',
  'Please pick a date and a time.': 'Baraaye meharbani tareekh aur waqt chunein.',
  'Please pick a date and a time first.': 'Baraaye meharbani pehle tareekh aur waqt chunein.',
  'Could not load availability.': 'Dastyabi load nahi ho saki.',
  'Failed to book the call. Please try again.':
    'Call book nahi ho saki. Baraaye meharbani dobara koshish karein.',
  'Failed to start payment. Please try again.':
    'Adaigi shuru nahi ho saki. Baraaye meharbani dobara koshish karein.',
  'Sign in to finish your booking.': 'Apni booking mukammal karne ke liye sign in karein.',
  'Please log in to book a call.': 'Call book karne ke liye log in karein.',
  'Please log in to book a session.': 'Session book karne ke liye log in karein.',
  'Please log in to schedule your call.': 'Apni call shedule karne ke liye log in karein.',
  'Booking is not configured. Please contact support.':
    'Booking configure nahi hai. Baraaye meharbani support se raabta karein.',
  'That time was taken while you were signing up — please pick another.':
    'Woh waqt aap ke sign up ke doran le liya gaya — baraaye meharbani doosra chunein.',

  // ── Signup page ─────────────────────────────────────────────────────────────
  'Create Your Account': 'Apna Account Banaein',
  'Join mindGigs': 'mindGigs ka hissa banein',
  'Book sessions, buy from experts, and earn a 7.5% lifetime commission on everyone you refer. Want to sell too? Turn that on any time from your dashboard.':
    'Sessions book karein, mahireen se khareedein, aur jin logon ko aap refer karein un sab par 7.5% taa-hayaat commission kamayein. Bechna bhi chahte hain? Apne dashboard se jab chahein on karein.',
  'Create Account →': 'Account Banaein →',
  'Creating Account...': 'Account ban raha hai...',
  'Welcome to mindGigs!': 'mindGigs mein khush aamdeed!',
  'Sign up with Google': 'Google se sign up karein',
  'Or continue with email': 'Ya email se jari rakhein',
  'Phone Number (Optional)': 'Phone Number (Ikhtiyari)',
  'Have a Referral Code? (Optional)': 'Referral Code hai? (Ikhtiyari)',
  'Referral code applied automatically from the link you followed.':
    'Jis link se aap aaye us se referral code khud-ba-khud lag gaya.',
  'By creating an account you agree to our': 'Account bana kar aap ittefaq karte hain hamari',
  'and': 'aur',
  'Log In →': 'Login karein →',
  'Enter your full name': 'Apna poora naam likhein',
  'Min 8 characters': 'Kam az kam 8 characters',
  'Invalid code — fix it or clear the field to continue.':
    'Ghalat code — isay theek karein ya field saaf karein jari rakhne ke liye.',
  '✓ Code applied': '✓ Code lag gaya',
  'You\'re signing up via a referral link — you\'ll be linked to this expert automatically.':
    'Aap referral link ke zariye sign up kar rahe hain — aap khud-ba-khud is mahir se jur jayenge.',
  'Failed to create account.': 'Account banane mein nakami.',
  'Failed to sign up with Google.': 'Google se sign up nakaam raha.',
  'That referral code is invalid — fix it or clear it before continuing.':
    'Woh referral code ghalat hai — jari rakhne se pehle isay theek ya saaf karein.',
  'Still checking your referral code — one moment.':
    'Aap ka referral code abhi check ho raha hai — aik lamha.',

  // ── Login page ──────────────────────────────────────────────────────────────
  'Add Account': 'Account Shamil Karein',
  'Sign in to your mindGigs account to continue.':
    'Jari rakhne ke liye apne mindGigs account mein sign in karein.',
  'Sign in with Google': 'Google se sign in karein',
  'Sign In →': 'Sign In karein →',
  'Signing In...': 'Sign in ho raha hai...',
  'Don\'t have an account?': 'Account nahi hai?',
  'Create one →': 'Aik banayein →',
  'No Account Found': 'Koi Account Nahi Mila',
  'Can\'t Sign In': 'Sign In Nahi Ho Saka',
  '← Back to sign in': '← Wapas sign in par',
  'Reset password': 'Password reset karein',
  'If you meant to sign in, go back and try again — or reset your password.':
    'Agar aap sign in karna chahte the, wapas ja kar dobara koshish karein — ya apna password reset karein.',
  'Password Reset': 'Password Bahali',
  'Forgot Password': 'Password Bhool Gaye',
  'We\'ll send a reset link to your email.': 'Hum aap ki email par reset link bhejenge.',
  'Send Reset Link': 'Reset Link Bhejein',
  '← Back to Login': '← Wapas Login',
  'Incorrect password. Please try again, or reset it below.':
    'Ghalat password. Baraaye meharbani dobara koshish karein, ya neeche se reset karein.',
  'Reset link sent! Check your email.': 'Reset link bhej diya! Apni email check karein.',
  'Failed to send reset email.': 'Reset email bhejne mein nakami.',
  'Failed to sign in with Google.': 'Google se sign in nakaam raha.',

  // ── Onboarding (expert setup wizard) ────────────────────────────────────────
  // Header / progress
  'You\'ll keep your account, bookings and referral code — this adds selling to it. Your selling tools appear in the sidebar the moment you finish.':
    'Aap ka account, bookings aur referral code barqarar rahenge — yeh us mein bechna shamil karta hai. Mukammal karte hi aap ke selling tools sidebar mein aa jate hain.',
  'Profile Setup': 'Profile Tayyari',
  'Add First Offer': 'Pehla Offer Shamil Karein',
  // Step 1 — profile
  'Step 01': 'Marhala 01',
  'Set Up Your Profile': 'Apna Profile Set Up Karein',
  'Skip for now →': 'Abhi ke liye chhodein →',
  'Photo selected. Click to change.': 'Photo muntakhab. Tabdeel karne ke liye click karein.',
  'Click to upload profile photo': 'Profile photo upload karne ke liye click karein',
  'Tell experts and visitors who you are and what you offer...':
    'Mahireen aur visitors ko batayein aap kaun hain aur kya pesh karte hain...',
  'Professional Headline': 'Peshawarana Headline',
  'Shown below your name on your profile card': 'Aap ke profile card par naam ke neeche nazar aata hai',
  'Your Public Handle': 'Aap ka Public Handle',
  'Only lowercase letters, numbers, hyphens': 'Sirf chhote harf, numbers, hyphens',
  'Expertise Tags': 'Maharat ke Tags',
  'Suggest one from my bio and tags': 'Meri bio aur tags se tajweez karein',
  'Socials & links (optional)': 'Socials aur links (ikhtiyari)',
  'Which one would you like to add?': 'Aap kaunsa shamil karna chahenge?',
  'Add another': 'Aik aur shamil karein',
  'Add socials': 'Socials shamil karein',
  'All links added.': 'Tamaam links shamil ho gaye.',
  // Step 1 — booking availability
  'Booking availability': 'Booking Dastyabi',
  'When can clients book sessions with you? Slot length and buffers live in Settings — the defaults work for most experts.':
    'Clients aap ke saath sessions kab book kar sakte hain? Slot ki tawalat aur buffers Settings mein hain — defaults aksar experts ke liye kaafi hain.',
  'Google Calendar connected': 'Google Calendar connect ho gaya',
  'Connect Google Calendar': 'Google Calendar Connect Karein',
  'Optional — hides your busy times from your booking page.':
    'Ikhtiyari — aap ki masroof auqaat ko booking page se chhupa deta hai.',
  'What does connecting my calendar do?': 'Calendar connect karne se kya hota hai?',
  'Busy times on your own calendar are hidden from your booking page, so nobody books over something you already have. mindGigs only reads free/busy — never event details. The consent screen opens in a new tab, so you won\'t lose anything you\'ve entered here, and bookings work fine without it.':
    'Aap ke apne calendar ki masroof auqaat booking page se chhupi rehti hain, taake koi aisi cheez par booking na kare jo aap ke paas pehle se hai. mindGigs sirf free/busy parhta hai — kabhi event ki tafseelat nahi. Consent screen naye tab mein khulti hai, is liye jo aap ne yahan likha hai woh zaya nahi hoga, aur bookings is ke baghair bhi theek chalti hain.',
  // Step 2 — offers
  'Step 02': 'Marhala 02',
  'Add Your First Offer': 'Apna Pehla Offer Shamil Karein',
  'You can fill in multiple offer types — all non-empty ones will be saved.':
    'Aap kai offer types bhar sakte hain — jo khaali nahi hongi woh sab mehfooz hongi.',
  'Every price you set below is in this currency. Buyers can still pay in their own — Stripe converts at checkout.':
    'Neeche aap jo bhi qeemat set karte hain woh isi currency mein hai. Khareedaar phir bhi apni currency mein ada kar sakte hain — Stripe checkout par tabdeel kar deta hai.',
  'Digital Product': 'Digital Mahsool',
  'Subscription Name': 'Subscription Ka Naam',
  'What\'s Included': 'Kya Shamil Hai',
  'Product Title': 'Mahsool Ka Title',
  'Description': 'Tafseel',
  'What\'s inside and who is it for?': 'Andar kya hai aur kis ke liye hai?',
  'Upload file (PDF, ZIP, DOC) — optional': 'File upload karein (PDF, ZIP, DOC) — ikhtiyari',
  'Use this for anything you sell — 1:1 sessions, workshops, courses, consulting packages, group programs, and more. Add as many as you like.':
    'Ise har us cheez ke liye istemal karein jo aap bechte hain — 1:1 sessions, workshops, courses, consulting packages, group programs, waghera. Jitni chahein shamil karein.',
  'Offer Title': 'Offer Ka Title',
  'Offer Type / Format': 'Offer Ki Qisam / Format',
  'What\'s included, how it works, who it\'s for...': 'Kya shamil hai, kaise kaam karta hai, kis ke liye hai...',
  'Add another offer': 'Aik aur offer shamil karein',
  'Showcase an award, press mention, or achievement on your profile.':
    'Apne profile par koi award, press mention, ya kaamyabi numayaan karein.',
  'Title': 'Unwan',
  'Link (optional)': 'Link (ikhtiyari)',
  'Image (optional)': 'Tasveer (ikhtiyari)',
  'Upload image (PNG, JPG) — optional': 'Tasveer upload karein (PNG, JPG) — ikhtiyari',
  // Nav / submit
  '← Back': '← Wapas',
  'Continue →': 'Jari Rakhein →',
  'Launch My Profile': 'Mera Profile Launch Karein',
  'Launching...': 'Launch ho raha hai...',
  // Toasts
  'User not authenticated': 'User tasdeeq shuda nahi',
  'Please sign in again to connect your calendar.': 'Apna calendar connect karne ke liye dobara sign in karein.',
  'Calendar connection is not configured. Please contact support.':
    'Calendar connection configure nahi hai. Baraaye meharbani support se raabta karein.',
  'Please choose a public username before publishing your profile.':
    'Apna profile publish karne se pehle aik public username chunein.',
  'You\'re an expert now — your profile is live and your selling tools are in the sidebar.':
    'Ab aap expert hain — aap ka profile live hai aur aap ke selling tools sidebar mein hain.',
  'Profile live! Your page is ready.': 'Profile live ho gaya! Aap ka page tayyar hai.',
};

/** Trim + collapse internal whitespace so "Save   Changes\n" matches "Save Changes". */
export function normalizePhrase(text) {
  return text.trim().replace(/\s+/g, ' ');
}

/** Look up the Roman-Urdu for a rendered English phrase, or null if not in the table. */
export function translatePhrase(text, lang) {
  if (lang !== 'ur-RO') return null;
  const key = normalizePhrase(text);
  if (!key) return null;
  const hit = ROMAN_URDU[key];
  return hit && hit !== key ? hit : null;
}
