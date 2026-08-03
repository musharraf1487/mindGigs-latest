/**
 * Firebase Storage, deliberately split out of config/firebase.js.
 *
 * `getStorage` was initialised alongside `auth` and `db`, which put the whole
 * firebase/storage SDK (~33 KB minified) into the entry chunk on every page —
 * including expert profiles and the directory, which never upload anything.
 *
 * Every consumer is inside a route that is lazily loaded (the expert dashboard
 * sections and the onboarding wizard), so importing it from here instead means
 * Rollup places the SDK in those chunks and a visitor from search never pays
 * for it.
 *
 * Same `app` instance as config/firebase.js — importing that module here is
 * what guarantees initializeApp has already run, so there is exactly one
 * Firebase app however these two modules are loaded.
 */
import { getStorage } from 'firebase/storage';
import { app } from './firebase';

export const storage = getStorage(app);
