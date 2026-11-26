// Alle MySQL-Zugriffe laufen über eine einzelne Verbindung ohne Pool.
import mysql from 'mysql2/promise'
import { randomUUID } from 'node:crypto'

export const difficulties = ['leicht', 'mittel', 'schwer']

function parseJson(value) {
  return typeof value === 'string' ? JSON.parse(value) : value
}

export async function openQuizDatabase({
  databaseName = process.env.DB_NAME || 'quiz_app'
} = {}) {
  // Den Datenbanknamen prüfen, bevor er in einen SQL-Befehl eingesetzt wird.
  if (!/^[a-zA-Z0-9_]{1,64}$/.test(databaseName)) {
    throw new Error('DB_NAME darf nur Buchstaben, Zahlen und Unterstriche enthalten.')
  }

  // Eine einzige Verbindung für die gesamte Laufzeit des Servers.
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'quiz_user',
    password: process.env.DB_PASSWORD || '',
    charset: 'utf8mb4'
  })

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    )
    await connection.query(`USE \`${databaseName}\``)
    // Themen wie Fußball oder Chemie werden in quizzes gespeichert.
    await connection.query(`CREATE TABLE IF NOT EXISTS quizzes (
      id VARCHAR(100) PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      category VARCHAR(100) NOT NULL,
      description TEXT NOT NULL,
      position INT NOT NULL
    ) ENGINE=InnoDB`)
    // questions enthält Fragen, Antwortmöglichkeiten, Lösung, Erklärung und Schwierigkeit.
    await connection.query(`CREATE TABLE IF NOT EXISTS questions (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      quiz_id VARCHAR(100) NOT NULL,
      category VARCHAR(100) NOT NULL,
      question TEXT NOT NULL,
      answers_json JSON NOT NULL,
      correct_index INT NOT NULL,
      position INT NOT NULL,
      explanation TEXT NOT NULL,
      difficulty VARCHAR(10) NOT NULL DEFAULT 'mittel',
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB AUTO_INCREMENT=100000`)
    // rounds speichert die vollständigen Quizrunden samt Antworten und Ergebnis.
    await connection.query(`CREATE TABLE IF NOT EXISTS rounds (
      id CHAR(36) PRIMARY KEY,
      state_json JSON NOT NULL
    ) ENGINE=InnoDB`)

    // users speichert Benutzerkonten. password_hash enthält niemals das Klartextpasswort.
    await connection.query(`CREATE TABLE IF NOT EXISTS users (
      id CHAR(36) PRIMARY KEY, username VARCHAR(30) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`)
    // auth_sessions ordnet gehashte Sitzungsschlüssel einem Konto und einer Ablaufzeit zu.
    await connection.query(`CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash CHAR(64) PRIMARY KEY, user_id CHAR(36) NOT NULL, expires_at BIGINT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX sessions_user(user_id)
    ) ENGINE=InnoDB`)
    // Bestehende Datenbanken erhalten owner_id. Dieses Feld kennzeichnet den Besitzer eines Eintrags.
    for (const table of ['quizzes', 'questions', 'rounds']) {
      const [columns] = await connection.query(
        'SHOW COLUMNS FROM ' + table + " LIKE 'owner_id'"
      )
      if (!columns.length) {
        await connection.query(
          'ALTER TABLE ' +
            table +
            ' ADD COLUMN owner_id CHAR(36) NULL, ADD INDEX (owner_id)'
        )
      }
    }


  } catch (error) {
    await connection.end()
    throw error
  }

  // Vorgänge nacheinander ausführen, damit sich Transaktionen nicht vermischen.
  let pending = Promise.resolve()
  function run(task) {
    const result = pending.then(task)
    pending = result.catch(() => {})
    return result
  }

  return {
    query: (sql, values) => run(() => connection.query(sql, values)),
    execute: (sql, values) => run(() => connection.execute(sql, values)),
    close: () => run(() => connection.end()),

    // Hilfsfunktion: Mehrere zusammengehörige SQL-Schritte als einen sicheren Vorgang ausführen.
    transaction(task) {
      return run(async () => {
        await connection.beginTransaction()
        try {
          const value = await task(connection)
          await connection.commit()
          return value
        } catch (error) {
          await connection.rollback()
          throw error
        }
      })
    },

    // Eine Runde anhand ihrer ID laden; mit userId nur die Runde des richtigen Kontos zurückgeben.
    getRound(id, userId) {
      return run(async () => {
        const [rows] = await connection.execute(
          'SELECT state_json FROM rounds WHERE id=?' + (userId ? ' AND owner_id=?' : ''),
          userId ? [id, userId] : [id]
        )
        return rows.length ? parseJson(rows[0].state_json) : null
      })
    },

    // Beim Start einer Runde auch die Besitzer-ID in MySQL speichern.
    saveRound(round, userId = null) {
      return run(() =>
        connection.execute(
          'INSERT INTO rounds (id,state_json,owner_id) VALUES (?, ?, ?)',
          [round.id, JSON.stringify(round), userId]
        )
      )
    },

    // Die Runde sperren, ändern und speichern. Gleichzeitige Antworten dürfen sich nicht überschreiben.
    updateRound(id, change, userId) {
      return run(async () => {
        await connection.beginTransaction()
        try {
          const [rows] = await connection.execute(
            'SELECT state_json FROM rounds WHERE id=?' +
              (userId ? ' AND owner_id=?' : '') +
              ' FOR UPDATE',
            userId ? [id, userId] : [id]
          )
          if (!rows.length) {
            await connection.rollback()
            return null
          }
          const round = parseJson(rows[0].state_json)
          change(round)
          await connection.execute('UPDATE rounds SET state_json=? WHERE id=?', [
            JSON.stringify(round),
            id
          ])
          await connection.commit()
          return round
        } catch (error) {
          await connection.rollback()
          throw error
        }
      })
    }
  }
}

// Lädt gemeinsame Themen und private Inhalte des Kontos. Die Lösung wird erst später durch die API ausgeblendet.
export async function readQuizzes(db, userId) {
  const [quizzes] = await db.query(
    'SELECT id, title, category, description FROM quizzes' +
      (userId ? ' WHERE owner_id IS NULL OR owner_id=?' : '') +
      ' ORDER BY position, id',
    userId ? [userId] : []
  )
  const [questions] = await db.query(
    'SELECT * FROM questions' +
      (userId ? ' WHERE owner_id IS NULL OR owner_id=?' : '') +
      ' ORDER BY position, id',
    userId ? [userId] : []
  )

  return quizzes.map((quiz) => ({
    ...quiz,
    questions: questions
      .filter((question) => question.quiz_id === quiz.id)
      .map((question) => ({
        id: question.id,
        category: question.category,
        question: question.question,
        answers: parseJson(question.answers_json),
        correctIndex: question.correct_index,
        explanation: question.explanation,
        difficulty: question.difficulty
      }))
  }))
}

function invalid(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}
function required(value, label, limit) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) {
    invalid(label + ' ist erforderlich (maximal ' + limit + ' Zeichen).')
  }
  return value.trim()
}
// Neue Fragen auf Vollständigkeit, vier unterschiedliche Antworten und eine gültige Lösung prüfen.
function validateQuestions(input, category) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 50) {
    invalid('Bitte 1 bis 50 Fragen angeben.')
  }
  return input.map((inputQuestion, index) => {
    const prefix = 'Frage ' + (index + 1) + ': '
    if (!inputQuestion || typeof inputQuestion !== 'object') {
      invalid(prefix + 'Ungültige Frage.')
    }
    const question = required(inputQuestion.question, prefix + 'Fragetext', 1000)
    const explanation = required(inputQuestion.explanation, prefix + 'Erklärung', 2000)
    if (!Array.isArray(inputQuestion.answers) || inputQuestion.answers.length !== 4) {
      invalid(prefix + 'Vier Antworten sind erforderlich.')
    }
    const answers = inputQuestion.answers.map((a) => required(a, prefix + 'Antwort', 300))
    if (new Set(answers.map((a) => a.toLocaleLowerCase('de'))).size !== 4) {
      invalid(prefix + 'Die Antworten müssen unterschiedlich sein.')
    }
    if (
      !Number.isInteger(inputQuestion.correctIndex) ||
      inputQuestion.correctIndex < 0 ||
      inputQuestion.correctIndex > 3
    ) {
      invalid(prefix + 'Richtige Antwort auswählen.')
    }
    if (!difficulties.includes(inputQuestion.difficulty)) {
      invalid(prefix + 'Ungültige Schwierigkeit.')
    }
    return {
      question,
      explanation,
      answers,
      correctIndex: inputQuestion.correctIndex,
      difficulty: inputQuestion.difficulty,
      category: required(inputQuestion.category || category, prefix + 'Kategorie', 100)
    }
  })
}
// Die Fragewerte werden über Platzhalter an SQL übergeben, statt sie in den SQL-Text einzubauen.
async function insertQuestions(connection, quizId, questions, position, userId) {
  const ids = []
  for (const question of questions) {
    const [row] = await connection.execute(
      `INSERT INTO questions (quiz_id, category, question, answers_json, correct_index, position, explanation, difficulty,owner_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        quizId,
        question.category,
        question.question,
        JSON.stringify(question.answers),
        question.correctIndex,
        position++,
        question.explanation,
        question.difficulty,
        userId || null
      ]
    )
    ids.push(row.insertId)
  }
  return ids
}
// Speichert ein neues privates Quiz samt Fragen in einer Transaktion: ganz oder gar nicht.
export async function createQuiz(db, input, userId) {
  const title = required(input?.title, 'Titel', 100)
  const category = required(input?.category, 'Kategorie', 100)
  const description = required(input?.description, 'Beschreibung', 1000)
  const questions = validateQuestions(input.questions, category)
  return db.transaction(async (connection) => {
    const id = 'eigen-' + randomUUID()
    const [rows] = await connection.query(
      'SELECT COALESCE(MAX(position), -1) + 1 AS position FROM quizzes'
    )
    await connection.execute(
      'INSERT INTO quizzes (id,title,category,description,position,owner_id) VALUES (?, ?, ?, ?, ?, ?)',
      [id, title, category, description, rows[0].position, userId || null]
    )
    const questionIds = await insertQuestions(connection, id, questions, 0, userId)
    return { id, title, questionCount: questionIds.length }
  })
}
// Ergänzt eigene Fragen nur bei einem sichtbaren gemeinsamen oder eigenen Quiz.
export async function addQuestions(db, quizId, input, userId) {
  return db.transaction(async (connection) => {
    const [quizzes] = await connection.execute(
      'SELECT id, title, category,owner_id FROM quizzes WHERE id=? FOR UPDATE',
      [quizId]
    )
    if (
      !quizzes.length ||
      (userId && quizzes[0].owner_id && quizzes[0].owner_id !== userId)
    ) {
      invalid('Quiz nicht gefunden.', 404)
    }
    const questions = validateQuestions(input?.questions, quizzes[0].category)
    const [rows] = await connection.execute(
      'SELECT COALESCE(MAX(position), -1) + 1 AS position FROM questions WHERE quiz_id=?',
      [quizId]
    )
    const ids = await insertQuestions(
      connection,
      quizId,
      questions,
      rows[0].position,
      userId
    )
    return { id: quizId, title: quizzes[0].title, questionCount: ids.length }
  })
}
// Lädt nur abgeschlossene Runden des Kontos, neueste zuerst und jeweils 20 pro Seite.
export async function readHistory(db, page, userId) {
  const where =
    " WHERE JSON_EXTRACT(state_json, '$.completedAt') IS NOT NULL" +
    (userId ? ' AND owner_id=?' : '')
  const [counts] = await db.query(
    'SELECT COUNT(*) AS total FROM rounds' + where,
    userId ? [userId] : []
  )
  const [rows] = await db.query(
    `SELECT state_json FROM rounds${where}
     ORDER BY JSON_UNQUOTE(JSON_EXTRACT(state_json, '$.completedAt')) DESC, id DESC LIMIT ? OFFSET ?`,
    userId ? [userId, 20, (page - 1) * 20] : [20, (page - 1) * 20]
  )
  return { rounds: rows.map((row) => parseJson(row.state_json)), total: counts[0].total }
}
