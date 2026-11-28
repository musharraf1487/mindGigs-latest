import React, { useEffect, useRef, useState } from 'react';
import {
    Settings,
    BadgeCheck,
    Heart,
    MessageCircle,
    Home,
    Users,
    Calendar,
    Bookmark,
    User,
} from 'lucide-react';

/**
 * AppPhone — decorative, self-contained phone mockup for the homepage
 * "Judgment Beats Search Results" section (right column). It cycles through the
 * nine mindGigs use cases every 2.5s, cross-fading the feed card content.
 *
 * Purely decorative: the whole thing is aria-hidden and pointer-events:none, so
 * it is never a tab stop or click target. Styles live in landing-sections.css
 * under the `.ap-*` namespace. No animation library — a small index in state on
 * an interval, and a CSS enter animation replayed by keying the content block.
 * prefers-reduced-motion freezes it on the first use case with no motion.
 *
 * All content below is FICTIONAL and clearly swappable — no real people. The
 * avatar and cover are neutral placeholders; swap them for real media later.
 */

const CYCLE = [
    { label: 'For Authors', name: 'Maya Rivers', role: 'Bestselling Author', post: 'Just wrapped a reader Q&A, such thoughtful questions.', cta: 'Book a session', price: '$60', time: '2h', likes: 142, comments: 18 },
    { label: 'For Experts', name: 'Daniel Cho', role: 'Product Strategy Expert', post: 'Helped a founder fix their pricing today.', cta: 'Book a session', price: '$120', time: '45m', likes: 208, comments: 31 },
    { label: 'For Influencers', name: 'Zara Malik', role: 'Creator and Brand Coach', post: 'Showing my audience how I actually grew.', cta: 'Book a session', price: '$90', time: '1h', likes: 980, comments: 74 },
    { label: 'For Publishers', name: 'Horizon House', role: 'Publishing Partner', post: 'Our whole roster is booking globally now.', cta: 'View roster', price: null, time: '3h', likes: 86, comments: 12 },
    { label: 'For Affiliates', name: 'Omar Faruk', role: 'Affiliate Partner', post: 'Earned again sharing experts I believe in.', cta: 'Share and earn', price: null, time: '5h', likes: 134, comments: 9 },
    { label: 'For Coaches', name: 'Sarah Lin', role: 'Business Strategy Coach', post: 'Great session today on pricing with confidence.', cta: 'Book a session', price: '$75', time: '30m', likes: 176, comments: 22 },
    { label: 'For Psychologists', name: 'Dr. Lena Ford', role: 'Wellbeing Counsellor', post: 'A calm hour can reset a whole week.', cta: 'Book a session', price: '$100', time: '2h', likes: 221, comments: 28 },
    { label: 'For Actors', name: 'Jon Hale', role: 'Actor and Acting Coach', post: 'Loved coaching an aspiring actor today.', cta: 'Book a session', price: '$80', time: '4h', likes: 158, comments: 17 },
    { label: 'For Teachers', name: 'Aisha Khan', role: 'Maths Tutor', post: 'Another student cleared their exam, so proud.', cta: 'Book a session', price: '$40', time: '1h', likes: 312, comments: 41 },
];

// Initials for the placeholder avatar: skip honorifics like "Dr.".
function initials(name) {
    const words = name.split(/\s+/).filter((w) => !w.endsWith('.'));
    return words.slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');
}

export function AppPhone() {
    const [i, setI] = useState(0);
    const reduced = useRef(false);

    useEffect(() => {
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        reduced.current = mq.matches;
        if (mq.matches) return; // freeze on the first use case, no interval
        const id = setInterval(() => setI((p) => (p + 1) % CYCLE.length), 2500);
        return () => clearInterval(id);
    }, []);

    const item = CYCLE[i];

    return (
        <div className="ap-phone" aria-hidden="true">
            <div className="ap-frame">
                <div className="ap-screen">
                    {/* minimal status bar */}
                    <div className="ap-status">
                        <span>9:41</span>
                        <span className="ap-status-ind"><i /><i /><i /></span>
                    </div>

                    {/* top app bar: logo + wordmark · settings gear */}
                    <div className="ap-appbar">
                        <div className="ap-brand">
                            <span className="ap-logo">m</span>
                            <span className="ap-word">mind<b>G</b>igs</span>
                        </div>
                        <Settings className="ap-gear" size={17} strokeWidth={2} />
                    </div>

                    <p className="ap-tagline">One platform, every kind of expert.</p>

                    {/* animated block: chip + feed card cross-fade together.
                        keyed on `i` so the CSS enter animation replays each cycle. */}
                    <div className="ap-anim" key={i}>
                        <span className="ap-chip">{item.label}</span>

                        <div className="ap-card">
                            <div className="ap-card-head">
                                {/* swap-in: neutral avatar placeholder */}
                                <div className="ap-avatar">{initials(item.name)}</div>
                                <div className="ap-id">
                                    <div className="ap-name">
                                        {item.name}
                                        <BadgeCheck className="ap-tick" size={13} strokeWidth={2.5} />
                                    </div>
                                    <div className="ap-role">{item.role}</div>
                                </div>
                                <span className="ap-time">{item.time}</span>
                            </div>

                            <p className="ap-post">{item.post}</p>

                            {/* swap-in: neutral cover-image placeholder */}
                            <div className="ap-cover" />

                            <div className="ap-stats">
                                <span><Heart size={13} strokeWidth={2.2} />{item.likes}</span>
                                <span><MessageCircle size={13} strokeWidth={2.2} />{item.comments}</span>
                            </div>

                            <div className={`ap-cta${item.price ? ' has-price' : ''}`}>
                                <span className="ap-cta-label">{item.cta}</span>
                                {item.price && <span className="ap-cta-price">{item.price}</span>}
                            </div>
                        </div>
                    </div>

                    {/* bottom tab bar */}
                    <div className="ap-tabs">
                        <div className="ap-tab ap-tab-on"><Home size={17} strokeWidth={2.2} /><span>Home</span></div>
                        <div className="ap-tab"><Users size={17} strokeWidth={2} /><span>Experts</span></div>
                        <div className="ap-tab"><Calendar size={17} strokeWidth={2} /><span>Bookings</span></div>
                        <div className="ap-tab"><Bookmark size={17} strokeWidth={2} /><span>Saved</span></div>
                        <div className="ap-tab"><User size={17} strokeWidth={2} /><span>Profile</span></div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default AppPhone;
