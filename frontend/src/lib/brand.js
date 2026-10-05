// The one place this fork's identity lives. Upstream ships as openGym; a rebranded build changes
// NAME here and nothing in the locale files — t() (i18n-core.js) swaps the name into every
// translated sentence on the way out, so upstream's strings keep merging without conflicts.
export const UPSTREAM_NAME = 'openGym'
// Upstream's tests assert on upstream's sentences, so under vitest the name stays upstream's and
// those files keep merging untouched.
export const NAME = import.meta.env?.MODE === 'test' ? UPSTREAM_NAME : 'Gym Wolf'

// False for a build that upstream's releases cannot update: its APK is signed with another key,
// so the in-app updater and the "Get the Android app" link (both upstream's) are left out.
export const UPSTREAM_UPDATES = false

// "/openGym" is left alone: Documents/openGym is a real folder name on the phone, not the brand.
const UPSTREAM_RE = /(?<!\/)openGym/g
export const brandText = (s, name = NAME) => (name === UPSTREAM_NAME ? s : s.replace(UPSTREAM_RE, name))
