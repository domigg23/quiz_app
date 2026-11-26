// Prüft Passwörter und verwaltet die Anmeldung über sichere Sitzungsschlüssel.
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
const derive = promisify(scrypt)
// Aufwand für scrypt: Das Hashen soll absichtlich Rechenzeit und Speicher benötigen.
const settings = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
// Eine Anmeldung bleibt höchstens sieben Tage gültig.
const duration = 7 * 24 * 60 * 60 * 1000
const error = (status, message) => {
  throw Object.assign(new Error(message), { status })
}
// Zufällige Sitzungsschlüssel werden in der Datenbank nur als SHA-256-Hash gespeichert.
const digest = (token) => createHash('sha256').update(token).digest('hex')

// Ein zufälliger Salt sorgt dafür, dass gleiche Passwörter unterschiedliche gespeicherte Hashes ergeben.
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const key = await derive(password, salt, 64, settings)
  return ['scrypt', settings.N, settings.r, settings.p, salt, key.toString('hex')].join(
    '$'
  )
}
// Berechnet den Hash der Eingabe mit dem gespeicherten Salt und vergleicht die Ergebnisse.
export async function verifyPassword(password, encoded) {
  const [name, N, r, p, salt, hex] = (encoded || '').split('$')
  if (name !== 'scrypt' || !hex) {
    return false
  }
  const expected = Buffer.from(hex, 'hex')
  const key = await derive(password, salt, 64, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: 64 * 1024 * 1024
  })
  return key.length === expected.length && timingSafeEqual(key, expected)
}
// Prüft die Eingaben. Benutzernamen werden für die Anmeldung einheitlich kleingeschrieben.
function credentials(input, register) {
  let username = ''
  if (typeof input?.username === 'string') {
    username = input.username.trim().toLowerCase()
  }
  const password = input?.password
  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    error(400, 'Benutzername: 3–30 Buchstaben (a–z), Zahlen oder Unterstriche.')
  }
  if (
    typeof password !== 'string' ||
    password.length > 128 ||
    password.length < (register ? 10 : 1)
  ) {
    error(400, 'Das Passwort muss 10–128 Zeichen lang sein.')
  }
  return { username, password }
}
// HttpOnly sperrt JavaScript-Zugriffe auf das Cookie. SameSite beschränkt das Mitsenden an andere Seiten.
function cookie(res, token, req, age = duration / 1000) {
  const secure = req.socket.encrypted || process.env.COOKIE_SECURE === 'true'
  res.setHeader(
    'Set-Cookie',
    `quiz_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`
  )
}
// Liest nur den erwarteten Sitzungsschlüssel aus den Cookies der Anfrage.
function tokenFrom(req) {
  const cookies = (req.headers.cookie || '').split(';')
  for (const entry of cookies) {
    const cookie = entry.trim()
    if (cookie.startsWith('quiz_session=')) {
      const token = cookie.slice('quiz_session='.length)
      if (/^[a-f0-9]{64}$/.test(token)) {
        return token
      }
      return null
    }
  }
  return null
}
export function createAuth(db) {
  const limits = new Map()
  let active = 0
  // Begrenzt Anmeldeversuche und gleichzeitige Hash-Berechnungen, damit der Server nicht überlastet wird.
  function throttle(req) {
    const key = req.socket.remoteAddress
    const now = Date.now()
    if (!limits.has(key) && limits.size >= 1000) {
      limits.clear()
    }
    const entry = limits.get(key)
    const next =
      entry && entry.until > now ? entry : { count: 0, until: now + 15 * 60 * 1000 }
    next.count++
    limits.set(key, next)
    if (next.count > 30) {
      error(429, 'Zu viele Anmeldeversuche. Bitte später erneut versuchen.')
    }
    if (active >= 2) {
      error(429, 'Anmeldung ist gerade ausgelastet. Bitte kurz warten.')
    }
  }
  // Ersetzt eine alte Sitzung durch einen neuen zufälligen Schlüssel und setzt das Cookie.
  async function issue(user, req, res) {
    const token = randomBytes(32).toString('hex')
    const old = tokenFrom(req)
    if (old) {
      await db.execute('DELETE FROM auth_sessions WHERE token_hash=?', [digest(old)])
    }
    await db.execute('DELETE FROM auth_sessions WHERE expires_at<?', [Date.now()])
    await db.execute('INSERT INTO auth_sessions VALUES(?,?,?)', [
      digest(token),
      user.id,
      Date.now() + duration
    ])
    cookie(res, token, req)
    return { id: user.id, username: user.username }
  }
  return {
    // Ermittelt das Konto aus dem Cookie; eine abgelaufene Sitzung zählt nicht als Anmeldung.
    async user(req) {
      const token = tokenFrom(req)
      if (!token) {
        return null
      }
      const [rows] = await db.execute(
        `SELECT users.id,users.username FROM auth_sessions
        JOIN users ON users.id=auth_sessions.user_id WHERE token_hash=? AND expires_at>?`,
        [digest(token), Date.now()]
      )
      return rows[0] || null
    },
    // Legt eine neue Benutzer-ID an und speichert nur den Passwort-Hash.
    async register(input, req, res) {
      throttle(req)
      const { username, password } = credentials(input, true)
      active++
      try {
        const hash = await hashPassword(password)
        const user = { id: randomUUID(), username }
        try {
          await db.transaction(async (connection) => {
            const [existing] = await connection.execute(
              'SELECT id FROM users LIMIT 1 FOR UPDATE'
            )
            await connection.execute(
              'INSERT INTO users(id,username,password_hash) VALUES(?,?,?)',
              [user.id, username, hash]
            )
            // Das erste Konto übernimmt die alten lokalen Daten aus der Zeit vor der Kontenfunktion.
            if (!existing.length) {
              await connection.execute(
                'UPDATE rounds SET owner_id=? WHERE owner_id IS NULL',
                [user.id]
              )
              await connection.execute(
                "UPDATE quizzes SET owner_id=? WHERE owner_id IS NULL AND id LIKE 'eigen-%'",
                [user.id]
              )
              await connection.execute(
                'UPDATE questions SET owner_id=? WHERE owner_id IS NULL AND id>=100000',
                [user.id]
              )
            }
          })
        } catch (caughtError) {
          if (caughtError.code === 'ER_DUP_ENTRY') {
            error(409, 'Dieser Benutzername ist bereits vergeben.')
          }
          throw caughtError
        }
        return issue(user, req, res)
      } finally {
        active--
      }
    },
    // Prüft Benutzername und Passwort. Bei einem Fehler bleibt die Antwort absichtlich allgemein.
    async login(input, req, res) {
      throttle(req)
      const { username, password } = credentials(input, false)
      active++
      try {
        const [rows] = await db.execute(
          'SELECT id,username,password_hash FROM users WHERE username=?',
          [username]
        )
        let valid = false
        if (rows.length > 0) {
          valid = await verifyPassword(password, rows[0].password_hash)
        } else {
          // Auch unbekannte Konten benötigen eine Hash-Berechnung.
          // So verrät die Antwortzeit nicht einfach, ob ein Benutzer existiert.
          await derive(password, 'no-such-account-salt', 64, settings)
        }
        if (!valid) {
          error(401, 'Benutzername oder Passwort ist falsch.')
        }
        return issue(rows[0], req, res)
      } finally {
        active--
      }
    },
    // Macht die Sitzung in MySQL ungültig und entfernt das Cookie im Browser.
    async logout(req, res) {
      const token = tokenFrom(req)
      if (token) {
        await db.execute('DELETE FROM auth_sessions WHERE token_hash=?', [digest(token)])
      }
      cookie(res, '', req, 0)
    }
  }
}
