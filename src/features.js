// Hidden feature switches. Public builds ship with everything here OFF (the plain defaults);
// the owner can turn a premium feature on on his own phone, or a buyer of the product can
// enable it per release. Stored locally, never sent anywhere.
const KEY = 'drip.features';
const DEFAULTS = {
  smartAccent: false, // visual accent picked from the cover itself ("idealne przełamanie"); off = classic complement
};
let flags = { ...DEFAULTS };
try { flags = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* defaults */ }

export const feature = (name) => !!flags[name];
export function toggleFeature(name) {
  flags = { ...flags, [name]: !flags[name] };
  try { localStorage.setItem(KEY, JSON.stringify(flags)); } catch { /* memory only */ }
  return flags[name];
}
