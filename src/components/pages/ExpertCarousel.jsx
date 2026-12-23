import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Autoplay, FreeMode, Scrollbar } from 'swiper/modules';
import 'swiper/css';
import 'swiper/css/free-mode';
import 'swiper/css/scrollbar';
import { VerifiedBadge } from '../common/VerifiedBadge';
import { Price } from '../common/Price';
import { profilePath, spaClick } from '../../utils/spaLink';

/**
 * The homepage "Featured Experts" carousel, split into its own lazily-loaded
 * chunk. Swiper (its JS plus three CSS files) is heavy and this carousel sits
 * below the fold, so LandingBoard mounts it only once it scrolls near the
 * viewport — which keeps Swiper off the initial mobile download, where JS
 * parse time hurts most. Hover state lives here because nothing else uses it.
 *
 * Markup is a verbatim move of the old inline <Swiper> block; only `experts`
 * (was `liveCarouselExperts`) and `nav` are now props.
 */
export default function ExpertCarousel({ experts, nav }) {
  const [hoveredExpertId, setHoveredExpertId] = useState(null);

  return (
    <Swiper
      modules={[FreeMode, Autoplay, Scrollbar]}
      spaceBetween={30}
      slidesPerView={1.2}
      freeMode={true}
      loop={experts.length >= 4}
      speed={5000}
      autoplay={{ delay: 0, disableOnInteraction: false, pauseOnMouseEnter: true }}
      allowTouchMove={true}
      scrollbar={{ draggable: true, hide: false }}
      breakpoints={{
        640: { slidesPerView: 2.2 },
        1024: { slidesPerView: 3.2 },
      }}
      className="lb-experts-swiper lb-experts-marquee"
    >
      {experts.map((expert) => {
        const isHovered = hoveredExpertId === expert.id;

        return (
          <SwiperSlide key={expert.id}>
            <motion.div
              onClick={() => nav('public-profile', { expertId: expert.id, expert: expert })}
              onMouseEnter={() => setHoveredExpertId(expert.id)}
              onMouseLeave={() => setHoveredExpertId(null)}
              style={{
                background: '#fdfbf7',
                borderRadius: '44px',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                cursor: 'pointer',
                border: expert.isVerified ? '1.5px solid rgba(26,184,160,0.25)' : '1px solid rgba(15, 23, 42, 0.03)',
                transition: 'all 0.5s cubic-bezier(0.165, 0.84, 0.44, 1)',
                transform: isHovered ? 'translateY(-8px)' : 'translateY(0)',
                boxShadow: isHovered ? '0 24px 48px rgba(15, 23, 42, 0.1)' : 'none',
                position: 'relative',
              }}
            >
              <div
                style={{
                  width: '100%',
                  aspectRatio: '0.82',
                  overflow: 'hidden',
                  position: 'relative',
                  background: expert.image
                    ? 'var(--teal)'
                    : `hsl(${(expert.name?.charCodeAt(0) || 0) * 37 % 360}, 45%, 55%)`
                }}
              >
                {expert.image ? (
                  <img
                    src={expert.imageThumb || expert.image}
                    alt={expert.name}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: 'top center',
                      transition: 'transform 0.8s cubic-bezier(0.165, 0.84, 0.44, 1)',
                      transform: isHovered ? 'scale(1.15)' : 'scale(1)',
                    }}
                  />
                ) : (
                  <div style={{
                    width: '100%', height: '100%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '4rem', fontWeight: 800, color: '#fff', opacity: 0.9,
                    fontFamily: 'var(--fu)',
                  }}>
                    {(expert.name || 'E').charAt(0).toUpperCase()}
                  </div>
                )}

                {/* Expertise overlay on hover */}
                <div
                  style={{
                    position: 'absolute', bottom: 0, left: 0, width: '100%',
                    padding: '40px 20px 20px',
                    background: 'linear-gradient(to top, rgba(25, 181, 166, 0.95) 0%, rgba(25, 181, 166, 0.4) 60%, transparent 100%)',
                    transition: 'all 0.4s ease',
                    opacity: isHovered ? 1 : 0,
                    transform: isHovered ? 'translateY(0)' : 'translateY(20px)',
                    display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center'
                  }}
                >
                  <span style={{ color: 'white', fontSize: '0.65rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', opacity: 0.8 }}>Key Expertise</span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                    {(expert.expertise || ['Expert']).slice(0, 2).map((tag, i) => (
                      <span key={i} style={{
                        background: 'white', color: 'var(--teal)',
                        padding: '3px 10px', borderRadius: '99px',
                        fontSize: '0.7rem', fontWeight: 700,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                      }}>{tag}</span>
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ padding: '24px 20px', textAlign: 'center' }}>
                <h3 style={{
                  fontFamily: 'var(--fd)', fontWeight: 800, fontSize: '1.2rem',
                  color: 'var(--text-main)', marginBottom: 4,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}>
                  {/* The name is a real link so Google can reach the profile —
                      the card's onClick is invisible to a crawler. See
                      utils/spaLink.js. */}
                  <a
                    href={profilePath(expert)}
                    onClick={spaClick(() => nav('public-profile', { expertId: expert.id, expert: expert }))}
                    style={{ color: 'inherit', textDecoration: 'none' }}
                  >
                    {expert.name}
                  </a>
                  {expert.isVerified && <VerifiedBadge size={16} />}
                </h3>
                <p style={{
                  fontSize: '0.82rem', color: 'var(--sl)', fontWeight: 500, margin: 0,
                  display: '-webkit-box', WebkitLineClamp: 1,
                  WebkitBoxOrient: 'vertical', overflow: 'hidden',
                }}>{expert.role}</p>
                {expert.price && (
                  <p style={{ fontSize: '0.78rem', color: 'var(--teal)', fontWeight: 700, marginTop: 6 }}><Price amount={expert.price} suffix="/session" /></p>
                )}
              </div>
            </motion.div>
          </SwiperSlide>
        );
      })}
    </Swiper>
  );
}
