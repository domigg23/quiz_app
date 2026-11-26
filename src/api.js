// Gemeinsame fetch-Funktion: Alle Seiten sprechen darüber mit der Node-API.
export async function request(path, options = {}) {
  // fetch sendet die HTTP-Anfrage. Der Browser schickt das Sitzungscookie automatisch mit.
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers }
  })
  // Die JSON-Antwort des Servers wird in JavaScript-Daten umgewandelt.
  const data = await response.json()
  // Bei HTTP-Fehlern wird eine Meldung angezeigt; 401 bedeutet, dass die Anmeldung fehlt oder abgelaufen ist.
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new Event('quiz-auth-expired'))
    }
    throw Object.assign(new Error(data.error || `HTTP ${response.status}`), {
      status: response.status
    })
  }
  return data
}
