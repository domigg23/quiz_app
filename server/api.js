// HTTP-Schnittstelle zwischen Vue und Datenbank: Konten, Quizze, Antworten und Ergebnisse.
import { createAuth } from './auth.js'
import { randomInt, randomUUID } from 'node:crypto'
import {
  readQuizzes,
  difficulties,
  createQuiz,
  addQuestions,
  readHistory
} from './database.js'

// Mischt eine Kopie der Liste, ohne die ursprüngliche Reihenfolge zu verändern.
export function shuffle(items) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const temporary = result[i]
    result[i] = result[j]
    result[j] = temporary
  }
  return result
}

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status })
}
// Liest JSON-Eingaben und begrenzt ihre Größe, bevor sie weiterverarbeitet werden.
async function body(req) {
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (Buffer.byteLength(text) > 250000) {
      fail(413, 'Anfrage zu groß')
    }
  }
  try {
    return JSON.parse(text)
  } catch {
    fail(400, 'Ungültiges JSON')
  }
}
// Erstellt eine Ergebniszusammenfassung ohne Antwortlösungen oder Passwortdaten.
function result(round) {
  return {
    runId: round.id,
    quizId: round.quizId,
    quizTitle: round.title,
    difficulty: round.difficulty,
    isPractice: round.isPractice,
    score: round.verdicts.filter((v) => v.correct).length,
    total: round.questions.length,
    missedIds: round.verdicts.filter((v) => !v.correct).map((v) => v.questionId),
    completedAt: round.completedAt
  }
}
// Gibt nur die aktuelle Frage weiter. Die Lösung bleibt bis zur Abgabe auf dem Server.
function publicRound(round) {
  const question = round.questions[round.index]
  return {
    runId: round.id,
    total: round.questions.length,
    current: round.index + 1,
    score: round.verdicts.filter((v) => v.correct).length,
    isPractice: round.isPractice,
    difficulty: round.difficulty,
    completed: Boolean(round.completedAt),
    question: question && {
      id: question.id,
      question: question.question,
      category: question.category,
      difficulty: question.difficulty,
      answers: question.answers
    },
    remainingMs: Math.max(0, 20000 - (Date.now() - round.openedAt)),
    feedback: round.verdicts[round.index] || null
  }
}
// Prüft nur die aktuelle Antwort und trägt die Auswertung ein.
function checkAnswer(round, input) {
  const question = round.questions[round.index]
  if (!input || input.questionId !== question.id || round.completedAt) {
    fail(409, 'Frage ist nicht mehr aktuell')
  }
  if (
    input.answerIndex !== null &&
    (!Number.isInteger(input.answerIndex) ||
      input.answerIndex < 0 ||
      input.answerIndex >= question.answers.length)
  ) {
    fail(400, 'Ungültige Antwort')
  }
  if (!round.verdicts[round.index]) {
    const timedOut = Date.now() - round.openedAt >= 20000
    round.verdicts.push({
      questionId: question.id,
      selectedIndex: input.answerIndex,
      correct: !timedOut && input.answerIndex === question.correctIndex,
      timedOut: timedOut || input.answerIndex === null,
      correctIndex: question.correctIndex,
      explanation: question.explanation
    })
  }
}

// Geht erst nach einer ausgewerteten Antwort zur nächsten Frage weiter.
function advanceRound(round, input) {
  const question = round.questions[round.index]

  if (round.completedAt) {
    return
  }
  if (round.index > 0 && input?.questionId === round.questions[round.index - 1].id) {
    return
  }
  if (input?.questionId !== question.id || !round.verdicts[round.index]) {
    fail(409, 'Zuerst die aktuelle Frage beantworten')
  }
  // Nach der letzten Frage den Abschlusszeitpunkt speichern, sonst die nächste Frage starten.
  if (round.index + 1 === round.questions.length) {
    round.completedAt = new Date().toISOString()
  } else {
    round.index++
    round.openedAt = Date.now()
  }
}

export function createQuizApi(db) {
  const auth = createAuth(db)
  async function loadRound(id, userId) {
    const round = await db.getRound(id, userId)
    if (!round) {
      fail(404, 'Runde nicht gefunden')
    }
    return round
  }
  // Stellt eine Runde zusammen. Die HTTP-Anfrage bleibt dadurch übersichtlich.
  async function startRound(input, userId) {
    if (!input || typeof input.quizId !== 'string') {
      fail(400, 'Quiz fehlt')
    }
    const quiz = (await readQuizzes(db, userId)).find((q) => q.id === input.quizId)
    if (!quiz) {
      fail(404, 'Quiz nicht gefunden')
    }
    const difficulty = input.difficulty || 'alle'
    if (!['alle', ...difficulties].includes(difficulty)) {
      fail(400, 'Ungültige Schwierigkeit')
    }
    let questions = quiz.questions.filter(
      (q) => difficulty === 'alle' || q.difficulty === difficulty
    )
    // Im Lernmodus nur die Fragen verwenden, die in der ursprünglichen eigenen Runde offen geblieben sind.
    if (input.sourceRunId) {
      const source = await loadRound(String(input.sourceRunId), userId)
      if (
        !source.completedAt ||
        source.quizId !== quiz.id ||
        source.difficulty !== difficulty
      ) {
        fail(400, 'Keine passende abgeschlossene Runde')
      }
      const missed = result(source).missedIds
      questions = questions.filter((q) => missed.includes(q.id))
    }
    if (!questions.length) {
      fail(400, 'Für diese Auswahl gibt es keine offenen Fragen.')
    }
    questions = shuffle(questions).map((q) => {
      const order = shuffle(q.answers.map((_, i) => i))
      return {
        ...q,
        answers: order.map((i) => q.answers[i]),
        correctIndex: order.indexOf(q.correctIndex)
      }
    })
    const round = {
      id: randomUUID(),
      quizId: quiz.id,
      title: quiz.title,
      difficulty,
      isPractice: Boolean(input.sourceRunId),
      questions,
      index: 0,
      verdicts: [],
      openedAt: Date.now()
    }
    await db.saveRound(round, userId)

    return round
  }
  return async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost')
    const path = url.pathname
    if (path !== '/api' && !path.startsWith('/api/')) {
      return next()
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    // Schickt JavaScript-Daten als JSON mit dem passenden HTTP-Status zurück.
    const send = (data, status = 200) => {
      res.statusCode = status
      res.end(JSON.stringify(data))
    }
    try {
      // Anfragen fremder Webseiten zurückweisen; die API soll von unserer eigenen Oberfläche aufgerufen werden.
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
        fail(403, 'Fremder Ursprung nicht erlaubt')
      }
      // Diese Anmelde-Endpunkte sind auch ohne bestehende Sitzung erreichbar.
      if (path === '/api/auth/register' && req.method === 'POST') {
        const input = await body(req)
        const user = await auth.register(input, req, res)
        return send({ user }, 201)
      }
      if (path === '/api/auth/login' && req.method === 'POST') {
        const input = await body(req)
        const user = await auth.login(input, req, res)
        return send({ user })
      }
      if (path === '/api/auth/me' && req.method === 'GET') {
        return send({ user: await auth.user(req) })
      }
      if (path === '/api/auth/logout' && req.method === 'POST') {
        await auth.logout(req, res)
        return send({ ok: true })
      }
      // Alle folgenden Endpunkte verlangen eine Anmeldung. Die Benutzer-ID stammt aus der Sitzung.
      const user = await auth.user(req)
      if (!user) {
        fail(401, 'Bitte zuerst anmelden.')
      }
      // Persönlichen Ergebnisverlauf laden. page bestimmt die angezeigte Seite.
      if (path === '/api/history' && req.method === 'GET') {
        const page = Number(url.searchParams.get('page') || 1)
        if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) {
          fail(400, 'Ungültige Seite')
        }
        const history = await readHistory(db, page, user.id)
        return send({
          items: history.rounds.map(result),
          total: history.total,
          page,
          pageSize: 20
        })
      }
      // Neue Quizze und zusätzliche Fragen validieren und dem angemeldeten Konto zuordnen.
      const questionTarget = path.match(/^\/api\/quizzes\/([a-zA-Z0-9_-]+)\/questions$/)
      if (req.method === 'POST' && (path === '/api/quizzes' || questionTarget)) {
        if (
          !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
        ) {
          fail(403, 'Quizze können nur auf diesem Rechner erstellt werden.')
        }
        const input = await body(req)
        const created = questionTarget
          ? await addQuestions(db, questionTarget[1], input, user.id)
          : await createQuiz(db, input, user.id)
        return send(created, 201)
      }
      // Für die Auswahl nur Frage-IDs und Schwierigkeit senden, keine richtigen Antworten.
      if (path === '/api/quizzes') {
        if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET')
          fail(405, 'Nur GET ist erlaubt')
        }
        return send(
          (await readQuizzes(db, user.id)).map((quiz) => ({
            ...quiz,
            questions: quiz.questions.map((q) => ({ id: q.id, difficulty: q.difficulty }))
          }))
        )
      }
      // Die passende Schwierigkeit wählen und eine neue zufällige Runde speichern.
      if (path === '/api/runs' && req.method === 'POST') {
        const input = await body(req)
        const round = await startRound(input, user.id)
        return send(publicRound(round), 201)
      }
      // Runden-ID und gewünschte Aktion aus der Adresse lesen.
      const match = path.match(/^\/api\/runs\/([a-f0-9-]+)(?:\/(answer|next|result))?$/)
      if (match) {
        const action = match[2]
        if (req.method === 'GET') {
          const round = await loadRound(match[1], user.id)
          // Ein Ergebnis ist erst verfügbar, nachdem die Runde vollständig abgeschlossen wurde.
          if (action === 'result') {
            if (!round.completedAt) {
              fail(409, 'Runde ist noch nicht abgeschlossen')
            }
            return send(result(round))
          }
          if (!action) {
            return send(publicRound(round))
          }
        }
        if (req.method === 'POST' && ['answer', 'next'].includes(action)) {
          const input = await body(req)
          const round = await db.updateRound(
            match[1],
            (round) => {
              if (action === 'answer') {
                checkAnswer(round, input)
              } else {
                advanceRound(round, input)
              }
            },
            user.id
          )
          if (!round) {
            fail(404, 'Runde nicht gefunden')
          }
          return send(publicRound(round))
        }
        fail(405, 'Methode nicht erlaubt')
      }
      fail(404, 'API-Endpunkt nicht gefunden')
    } catch (error) {
      if (!error.status) {
        console.error(error)
      }
      send(
        {
          error: error.status
            ? error.message
            : 'Serverfehler beim Verarbeiten der Anfrage'
        },
        error.status || 500
      )
    }
  }
}
