/**
 * Lets plain `node` run the app's source modules.
 *
 * Vite resolves extensionless relative imports (`./externalUrl`); Node's ESM
 * loader does not. Rather than litter the source with `.js` suffixes it does
 * not otherwise use, this hook retries a failed relative specifier with `.js`
 * appended. Used only by the scripts in this directory.
 */
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    if (relative && !/\.\w+$/.test(specifier)) return nextResolve(`${specifier}.js`, context);
    throw err;
  }
}
