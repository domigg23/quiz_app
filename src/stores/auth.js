// Gemeinsamer Anmeldestatus für alle Seiten der App.
import { reactive } from 'vue'
import { request } from '../api'
import { setAccount } from './quiz'
// reactive macht Änderungen an user und ready automatisch in der Oberfläche sichtbar.
export const auth = reactive({ user: null, ready: false })
let loading
// Beim Kontowechsel alte Quizdaten leeren, damit keine Daten des vorherigen Kontos angezeigt werden.
function apply(user) {
  if (auth.user?.id !== user?.id) {
    setAccount(user?.id)
  }
  auth.user = user
  auth.ready = true
}
// Fragt beim ersten Laden nach, ob das Cookie noch zu einer gültigen Sitzung gehört.
export async function ensureAuth() {
  if (auth.ready) {
    return
  }
  if (!loading) {
    loading = request('/api/auth/me')
      .then((data) => apply(data.user))
      .finally(() => {
        loading = null
      })
  }
  return loading
}
// mode entscheidet zwischen Registrierung und Anmeldung. Das Passwort wird nicht im Browser gespeichert.
export async function authenticate(mode, username, password) {
  const data = await request('/api/auth/' + mode, {
    method: 'POST',
    body: JSON.stringify({ username, password })
  })
  apply(data.user)
}
// Der Server entfernt die Sitzung; danach wird auch der Anmeldestatus im Browser geleert.
export async function logout() {
  await request('/api/auth/logout', { method: 'POST', body: '{}' })
  apply(null)
}
export function expired() {
  apply(null)
}
