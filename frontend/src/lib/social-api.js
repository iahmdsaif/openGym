// The friends routes (api/social.js), as the screens call them. The card and the events are
// built in lib/social.js; this file only carries them.
import { api } from './api.js'
import { publication } from './social.js'

export const loadSocial = () => api('/api/social')
export const publishSocial = S => api('/api/social/me', { method: 'PUT', body: JSON.stringify(publication(S)) })
export const unpublishSocial = () => api('/api/social/me', { method: 'PUT', body: JSON.stringify({ share: false }) })
