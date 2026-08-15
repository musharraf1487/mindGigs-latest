import React, { useState, useEffect } from 'react';
import { Users, ShoppingCart, ChevronRight, Gift } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { normalizeHandle } from '../../services/handleService';
import { resolveCouponCode } from '../../services/affiliateService';
import { getStoredReferralCode, clearStoredReferralCode, getVisitedExpertHandle } from '../../services/referralService';
import { intentDestination } from '../../services/pendingIntentService';

function AuthShell({ children, nav }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--cr)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        position: 'relative',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse 60% 60% at 50% 0%, rgba(25, 181, 166, 0.08) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />
      <div style={{ width: '100%', maxWidth: 480, position: 'relative', zIndex: 1 }}>
        <div
          style={{ textAlign: 'center', marginBottom: 32, cursor: 'pointer' }}
          onClick={() => nav('landingboard')}
        >
          <span
            style={{
              fontFamily: 'var(--fb)',
              fontWeight: 800,
              fontSize: '1.4rem',
              color: '#0F172A',
              letterSpacing: '-0.04em',
            }}
          >
            mind<span style={{ color: 'var(--teal)' }}>G</span>igs
          </span>
        </div>
        <div className="card" style={{ padding: 40 }}>{children}</div>
      </div>
    </div>
  );
}

// ── Per-role config ────────────────────────────────────────────────────────────
const ROLE_CONFIG = {
  expert: {
    badge: 'Get Started Free',
    title: 'Create Your Expert Profile',
    sub: 'Join thousands of experts monetizing their knowledge on mindGigs.',
    showHandle: true,
    btnLabel: 'Create Expert Account →',
    successMsg: "Account created! Let's set up your profile.",
    redirect: 'onboarding',
  },
  // Buyer + affiliate in one. Every account ships with its own referral code,
  // so there is no separate affiliate signup (or login) any more. Nor is this
  // a permanent choice: it only decides which side the account STARTS on —
  // "Become an Expert" in the profile menu adds a seller profile later without
  // a second account.
  client: {
    badge: 'Join as a Buyer',
    title: 'Create Your Buyer Account',
    sub: 'Book sessions, buy digital products, and subscribe to top experts — and earn a 7.5% lifetime commission on every expert you bring to mindGigs with your own referral code. You can add an expert profile any time.',
    showHandle: false,
    btnLabel: 'Create Buyer Account →',
    successMsg: 'Welcome! Your buyer account is ready.',
    redirect: 'dashboard',
  },
};
// ──────────────────────────────────────────────────────────────────────────────

// Shown when signup is reached without a role — the generic "Sign Up" / "Create
// one" entry points. Choosing here re-navigates with the role set, so the back
// button returns to this step instead of leaving the flow entirely.
//
// Admin isn't offered: there is exactly one admin account and it's provisioned
// out-of-band, never through self-service signup.
function RoleChooser({ nav, expertId }) {
  const roles = [
    {
      role: 'expert',
      icon: Users,
      title: 'Expert / Creator',
      sub: 'Sell sessions, products and subscriptions. Get your own public profile page.',
    },
    {
      role: 'client',
      icon: ShoppingCart,
      title: 'Client / Buyer',
      sub: 'Book sessions and buy from experts — plus a referral code to earn commissions.',
    },
  ];

  return (
    <>
      <div className="slabel">Create Your Account</div>
      <h2 className="stitle" style={{ fontSize: '1.8rem' }}>How do you want to join?</h2>
      <p style={{ fontSize: '.875rem', color: 'var(--sl)', marginBottom: 24 }}>
        Pick the account that fits you. You only choose this once — signing in later is the same for everyone.
      </p>

      <div className="login-selector">
        {roles.map((o) => (
          <div
            key={o.role}
            className="login-option"
            style={{ padding: '14px 16px', gap: 12 }}
            onClick={() => nav('signup', expertId ? { role: o.role, expertId } : { role: o.role })}
          >
            <div className="lp-icon-box" style={{ width: 44, height: 44, borderRadius: 10 }}>
              <o.icon size={20} />
            </div>
            <div style={{ flex: 1 }}>
              <div className="login-option-title" style={{ fontSize: '0.9rem' }}>{o.title}</div>
              <div className="login-option-sub" style={{ fontSize: '0.75rem' }}>{o.sub}</div>
            </div>
            <ChevronRight size={18} className="login-option-arrow" />
          </div>
        ))}
      </div>

      <p style={{ textAlign: 'center', marginTop: 24, fontSize: '.82rem', color: 'var(--mu)' }}>
        Already have an account?{' '}
        <span
          style={{ color: 'var(--gb)', cursor: 'pointer', fontWeight: 600 }}
          onClick={() => nav('login')}
        >
          Sign in →
        </span>
      </p>
    </>
  );
}

export function SignupPage({ nav, notify, role: requestedRole = null, expertId = null, emailHint = '' }) {
  const { signup, loginWithGoogle } = useAuth();
  // The affiliate portal was merged into the client one — an old link or stale
  // history entry asking for an affiliate signup lands on the buyer form,
  // which now grants the same referral code it used to.
  const role = requestedRole === 'affiliate' ? 'client' : requestedRole;
  const [name, setName] = useState('');
  // Pre-filled when they arrived from a failed sign-in that offered to create
  // an account instead — no point making them type the address twice.
  const [email, setEmail] = useState(emailHint || '');
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  // Pre-filled from a referral link (?ref=CODE, captured in App.jsx and held in
  // localStorage for 30 days) so a referred visitor never types a code by hand.
  // Still a plain editable field — they can clear or replace it.
  //
  // Second source: arriving here from an expert's profile (expertId set, which
  // is what the "you'll be linked to this expert" banner keys off). That path
  // has always credited the expert — signup falls back to expertId when no code
  // is entered — but it left the field blank, so the promise in the banner had
  // nothing visible backing it. Fill it with the expert's handle, which is their
  // coupon code, so the form shows the attribution it's actually recording.
  // Third source, and the backstop: a profile or blog page visited in the last
  // 30 days, with no expert threaded through the nav call.
  //
  // The visit alone is what AuthContext credits (it reads `mg_referrer`
  // directly, whatever this form shows), so gating the pre-fill on `expertId`
  // meant every entry point that forgot to pass one — the profile's own
  // "Create Your Profile" button among them — rendered an empty field while
  // still recording the attribution. The banner promised credit the form
  // appeared to contradict.
  //
  // `getVisitedExpertHandle(expertId)` keeps the uid check when we DO know
  // which expert we came from, so hopping between profiles still can't pre-fill
  // the wrong person's code. Unqualified, the stored visit is the only
  // attribution there is, so showing it is showing the truth.
  const linkedCode = () => getStoredReferralCode()
    || getVisitedExpertHandle(expertId || undefined);
  const [couponCode, setCouponCode] = useState(() => linkedCode() || '');
  // True only while the field still holds the value the link supplied. Drives
  // the "referral applied" banner and the don't-block-on-bad-link rule below;
  // any manual edit turns it off and the field behaves as hand-typed again.
  const [fromLink, setFromLink] = useState(() => !!linkedCode());
  // null | 'checking' | 'valid' | 'invalid' — a hand-typed invalid code blocks
  // submit until it's fixed or cleared, so no orphaned Auth account gets
  // created on a doomed coupon (mirrors the username availability pre-check).
  const [couponStatus, setCouponStatus] = useState(null);

  // Admin has no self-service signup — there is exactly one admin account,
  // provisioned out-of-band. Bounce away from this route entirely rather than
  // silently falling back to the expert config, in case it's ever reached
  // (e.g. via manipulated browser history state).
  useEffect(() => {
    if (role === 'admin') {
      notify('Admin access is invite-only and cannot be created here.', 'warn');
      nav('landingboard');
    }
  }, [role]);

  const cfg = ROLE_CONFIG[role] || ROLE_CONFIG.expert;

  useEffect(() => {
    if (!couponCode.trim()) { setCouponStatus(null); return; }
    setCouponStatus('checking');
    const t = setTimeout(async () => {
      try {
        const resolved = await resolveCouponCode(couponCode);
        if (resolved) { setCouponStatus('valid'); return; }
        // A dead link (revoked code, typo'd share, deleted account) must never
        // stand between the visitor and an account they came here to create —
        // they didn't type this and can't be expected to fix it. Drop it
        // silently and let signup proceed unattributed. A code the visitor
        // typed themselves still surfaces the error and blocks submit.
        if (fromLink) {
          setCouponCode('');
          setFromLink(false);
          setCouponStatus(null);
          clearStoredReferralCode();
          return;
        }
        setCouponStatus('invalid');
      } catch {
        setCouponStatus(null);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [couponCode, fromLink]);

  // Every account is handed a referral code at creation. Surface it right away
  // so the earning side isn't something they only discover by wandering into
  // the Affiliate tab.
  const announceReferralCode = (userDoc) => {
    if (!userDoc?.couponCode) return;
    notify(`Your referral code: ${userDoc.couponCode} — share it to earn 7.5% of everything the people you refer buy or sell.`, 'success');
  };

  // EVERY signup now consumes a referral code, not just experts. The code
  // entered here is what sets lifetime attribution (users.referredById), and
  // that attribution pays whether the new account ends up buying or selling —
  // so a buyer signing up through someone's link matters exactly as much as an
  // expert does.
  const signupCoupon = () => couponCode.trim() || null;

  // Attribution is permanent on the user doc once signup succeeds, so drop the
  // stored code — otherwise a later account created in the same browser gets
  // credited to the same referrer all over again.
  const consumeReferral = () => clearStoredReferralCode();

  // Where a finished signup lands. An account is almost never the thing someone
  // came here for — it's the wall they hit halfway through booking a session —
  // so when a flow parked its state on the way out, go back to THAT and let it
  // resume. The dashboard is only the destination for a signup that started as
  // one. The intent itself is consumed by the flow that resumes it, not here.
  const goAfterSignup = () => {
    const dest = intentDestination();
    if (dest) return nav(dest[0], dest[1]);
    nav(cfg.redirect);
  };

  const handleSignup = async () => {
    if (!name || !email || !pass) return notify('Please fill all fields', 'warn');
    if (cfg.showHandle && !username) return notify('Please enter a username', 'warn');
    if (couponStatus === 'invalid') return notify('That referral code is invalid — fix it or clear it before continuing.', 'warn');
    if (couponStatus === 'checking') return notify('Still checking your referral code — one moment.', 'warn');

    setLoading(true);
    try {
      const { userDoc } = await signup(email, pass, role, {
        name,
        phone: phone.trim() || null,
        handle: username || normalizeHandle(name),
        onboardingComplete: role !== 'expert',
      }, { expertId, couponCode: signupCoupon() });
      consumeReferral();
      notify(cfg.successMsg);
      announceReferralCode(userDoc);
      goAfterSignup();
    } catch (err) {
      console.error('Signup Error:', err);
      notify(err.message?.replace('Firebase: ', '') || 'Failed to create account.', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (role === 'admin') return null;

  // No role chosen yet — ask before showing any form. Placed after every hook
  // above so the hook order stays identical across both branches.
  if (!role) {
    return (
      <AuthShell nav={nav}>
        <RoleChooser nav={nav} expertId={expertId} />
      </AuthShell>
    );
  }

  return (
    <AuthShell nav={nav}>
      <div className="slabel">{cfg.badge}</div>
      <h2 className="stitle" style={{ fontSize: '1.8rem' }}>
        {cfg.title}
      </h2>
      <p style={{ fontSize: '.875rem', color: 'var(--sl)', marginBottom: 24 }}>
        {cfg.sub}
      </p>

      {expertId && (
        <div style={{ fontSize: '.8rem', color: 'var(--teal)', background: 'rgba(25,181,166,0.08)', borderRadius: 8, padding: '10px 14px', marginBottom: 20 }}>
          You're signing up via a referral link — you'll be linked to this expert automatically.
        </div>
      )}

      <button
        className="btn"
        style={{
          width: '100%',
          background: 'var(--surface-color)',
          color: 'var(--text-main)',
          border: '1px solid var(--card-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: '12px',
          borderRadius: '8px',
          fontWeight: 600,
          marginBottom: 16,
          boxShadow: 'var(--sc)',
          transition: 'all 0.2s ease',
          cursor: 'pointer',
        }}
        onMouseOver={(e) => {
          e.currentTarget.style.background = 'var(--bg-color)';
          e.currentTarget.style.borderColor = '#19b5a6';
        }}
        onMouseOut={(e) => {
          e.currentTarget.style.background = 'var(--surface-color)';
          e.currentTarget.style.borderColor = 'var(--card-border)';
        }}
        onClick={async () => {
          setLoading(true);
          try {
            const { userDoc, isNewAccount } = await loginWithGoogle(role || 'expert', { expertId, couponCode: signupCoupon() });
            consumeReferral();
            notify(cfg.successMsg);
            // Existing users reaching this button are really just logging in —
            // don't re-announce a code they've had all along.
            if (isNewAccount) announceReferralCode(userDoc);
            goAfterSignup();
          } catch (err) {
            console.error('Google Signup Error:', err);
            notify(err.message?.replace('Firebase: ', '') || 'Failed to sign up with Google.', 'error');
          } finally {
            setLoading(false);
          }
        }}
      >
        <img src="https://www.svgrepo.com/show/475656/google-color.svg" alt="Google" style={{ width: 20, height: 20 }} />
        Sign up with Google
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '20px 0' }}>
        <div style={{ height: 1, flex: 1, background: 'rgba(37,52,63,0.1)' }} />
        <span style={{ fontSize: '.75rem', color: 'var(--sl)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Or continue with email
        </span>
        <div style={{ height: 1, flex: 1, background: 'rgba(37,52,63,0.1)' }} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); handleSignup(); }}>
        <div className="field">
          <label className="label">Full Name</label>
        <input
          className="input"
          placeholder="Enter your full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      {cfg.showHandle && (
        <div className="field">
          <label className="label">Username</label>
          <div style={{ position: 'relative' }}>
            <span
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                fontSize: '.85rem',
                color: 'var(--mu)',
              }}
            >
              mindgigs.com/
            </span>
            <input
              className="input w-full"
              style={{ paddingLeft: 120 }}
              placeholder="yourname"
              value={username}
              onChange={(e) => setUsername(normalizeHandle(e.target.value))}
            />
          </div>
        </div>
      )}

      <div className="field">
        <label className="label">Email Address</label>
        <input
          className="input"
          placeholder="your@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="field">
        <label className="label">Phone Number (Optional)</label>
        <input
          className="input"
          type="tel"
          placeholder="+1 (555) 000-0000"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </div>
      <div className="field">
        <label className="label">Password</label>
        <input
          className="input"
          type="password"
          placeholder="Min 8 characters"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
        />
      </div>

      {/* Shown on EVERY signup now. A referral code entered here sets lifetime
          attribution regardless of which side the account starts on — whoever
          referred you earns 7.5% of everything you go on to buy or sell. It
          used to be expert-only, back when buyers weren't attributed at all. */}
      <div className="field">
        <label className="label">Have a Referral Code? (Optional)</label>
        <input
          className="input"
          placeholder="e.g. an expert's username or a referral code"
          value={couponCode}
          onChange={(e) => { setCouponCode(e.target.value); setFromLink(false); }}
        />
        {fromLink && couponStatus !== 'invalid' && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8, marginTop: 8,
            padding: '8px 12px', borderRadius: 8,
            background: 'rgba(26,184,160,0.07)', border: '1px solid rgba(26,184,160,0.2)',
          }}>
            <Gift size={14} color="var(--teal)" style={{ flexShrink: 0 }} />
            <span style={{ fontSize: '.75rem', color: 'var(--sl)' }}>
              Referral code applied automatically from the link you followed.
            </span>
          </div>
        )}
        {couponStatus === 'checking' && <div style={{ fontSize: '.75rem', color: 'var(--mu)', marginTop: 6 }}>Checking code…</div>}
        {couponStatus === 'valid' && !fromLink && <div style={{ fontSize: '.75rem', color: 'var(--teal)', marginTop: 6 }}>✓ Code applied</div>}
        {couponStatus === 'invalid' && <div style={{ fontSize: '.75rem', color: '#e84444', marginTop: 6 }}>Invalid code — fix it or clear the field to continue.</div>}
      </div>

      {/* Passive disclaimer — agreeing is implied by creating the account, so
          there's nothing here to tick and nothing gating submit. */}
      <p style={{ marginBottom: 20, fontSize: '.78rem', color: 'var(--mu)', lineHeight: 1.5 }}>
        By creating an account you agree to our{' '}
        <a href="#" style={{ color: 'var(--gb)' }}>Terms of Service</a> and{' '}
        <a
          href="#"
          style={{ color: 'var(--gb)' }}
          onClick={(e) => { e.preventDefault(); nav('privacy'); }}
        >
          Privacy Policy
        </a>.
      </p>
        {/* Every signup consumes the code now, so an unresolved or invalid one
            gates the button on both paths — submitting mid-check would either
            drop the attribution or fail the whole signup. */}
        <button
          className="btn btn-gr w-full btn-lg"
          type="submit"
          disabled={loading || couponStatus === 'invalid' || couponStatus === 'checking'}
        >
          {loading ? 'Creating Account...' : cfg.btnLabel}
        </button>
      </form>

      <p style={{ textAlign: 'center', marginTop: 20, fontSize: '.82rem', color: 'var(--mu)' }}>
        Already have an account?{' '}
        <span
          style={{ color: 'var(--gb)', cursor: 'pointer', fontWeight: 600 }}
          onClick={() => nav('login')}
        >
          Log In →
        </span>
      </p>
    </AuthShell>
  );
}
