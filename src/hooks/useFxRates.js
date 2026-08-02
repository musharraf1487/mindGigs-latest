/**
 * useFxRates.js
 * The platform's cached exchange rates, live from `config/fxRates`.
 *
 * Written once a day by the refreshFxRates scheduled function; `config/*` is
 * public-read (firestore.rules) so a signed-out visitor browsing the directory
 * gets rates with no auth and no function call.
 *
 * Read the note above refreshFxRates in functions/index.js before using this:
 * these rates NEVER decide a charge. They exist to show a browsing buyer an
 * approximation, and to convert an expert's own prices when they deliberately
 * switch currency. Every Stripe session is still created in the seller's
 * currency at the seller's stated price.
 *
 * Returns `null` for `rates` until they load, and keeps returning null if the
 * doc doesn't exist yet (nothing has run the refresh). Every consumer must
 * render no approximation rather than a guess — convertAmount() returns null on
 * a null table, so this falls back safely by default.
 */
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';

// Module-level cache so the dozens of price cards on a directory page share one
// snapshot listener rather than opening one each.
let cached = null;
const listeners = new Set();
let unsubscribe = null;

function subscribe(fn) {
  listeners.add(fn);
  if (!unsubscribe) {
    unsubscribe = onSnapshot(
      doc(db, 'config', 'fxRates'),
      (snap) => {
        cached = snap.exists() ? snap.data() : null;
        listeners.forEach((l) => l(cached));
      },
      (err) => {
        // Rates are a nicety — a read failure must never break a price list.
        console.error('useFxRates: could not read config/fxRates', err);
        cached = null;
        listeners.forEach((l) => l(null));
      },
    );
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}

export function useFxRates() {
  const [table, setTable] = useState(cached);
  useEffect(() => subscribe(setTable), []);
  return table;
}
