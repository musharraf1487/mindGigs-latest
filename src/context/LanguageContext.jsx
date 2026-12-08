/**
 * LanguageContext.jsx
 * Holds the visitor's chosen UI language and applies it site-wide.
 *
 * How the choice sticks:
 *   1. localStorage ('mg_lang') is what's applied on THIS device, read
 *      synchronously on first paint so there's no English flash.
 *   2. For a signed-in user the choice is also written to their user doc
 *      (`preferredLanguage`) so it follows them to other devices. On login we
 *      adopt that saved preference if the device has none of its own yet.
 *
 * Switching language reloads the page on purpose. The actual translation is a
 * DOM pass (see SiteTranslator) that rewrites English text into Roman Urdu;
 * reloading is the clean, bulletproof way to get back to pristine English when
 * switching the other way, instead of trying to un-translate every node live.
 */
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from './AuthContext';
import { DEFAULT_LANGUAGE, isSupportedLanguage } from '../i18n/romanUrdu';

const STORAGE_KEY = 'mg_lang';

const LanguageContext = createContext({
  language: DEFAULT_LANGUAGE,
  setLanguage: () => {},
});

export function useLanguage() {
  return useContext(LanguageContext);
}

function readStored() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v && isSupportedLanguage(v) ? v : null;
  } catch {
    return null;
  }
}

export function LanguageProvider({ children }) {
  const { currentUser, userData } = useAuth();
  const [language, setLanguageState] = useState(() => readStored() || DEFAULT_LANGUAGE);

  const setLanguage = useCallback(
    (code) => {
      if (!isSupportedLanguage(code) || code === language) return;
      try {
        localStorage.setItem(STORAGE_KEY, code);
      } catch {
        /* storage may be blocked (private mode); the reload still applies the
           in-memory choice for this session via the firestore write below. */
      }
      // Remember it on the account too, so it carries across devices. Fire and
      // forget — the reload is what actually applies the new language.
      if (currentUser?.uid) {
        updateDoc(doc(db, 'users', currentUser.uid), { preferredLanguage: code }).catch(() => {});
      }
      setLanguageState(code);
      // Reload so the page renders fresh and SiteTranslator applies the choice
      // from a clean English baseline.
      window.location.reload();
    },
    [language, currentUser]
  );

  // Cross-device adoption: a freshly signed-in account whose device has no
  // explicit choice yet inherits the preference saved on the user doc.
  useEffect(() => {
    if (readStored()) return; // the device's own choice always wins
    const pref = userData?.preferredLanguage;
    if (pref && isSupportedLanguage(pref) && pref !== language) {
      try {
        localStorage.setItem(STORAGE_KEY, pref);
      } catch {
        /* ignore */
      }
      window.location.reload();
    }
  }, [userData, language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export default LanguageProvider;
