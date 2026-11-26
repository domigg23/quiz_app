<script setup>
// Formular zum Erstellen eigener Quizze oder zum Ergänzen eigener Fragen.
import { computed, reactive, ref } from 'vue'
import { request } from '../api'
import { catalog, loadQuizzes, selectedId } from '../stores/quiz'
const mode = ref('quiz')
const title = ref('')
const category = ref('')
const description = ref('')
const quizId = ref('')
const busy = ref(false)
const error = ref('')
const saved = ref(null)
// Eine neue leere Frage mit vier Antworten. key hilft Vue, die Formularblöcke auseinanderzuhalten.
const draft = () => ({
  key: crypto.randomUUID(),
  question: '',
  answers: ['', '', '', ''],
  correctIndex: 0,
  explanation: '',
  difficulty: 'mittel'
})
// Die Fragenliste ist reaktiv: Neue und entfernte Fragen erscheinen sofort im Formular.
const questions = reactive([draft()])
const selectedQuiz = computed(() => catalog.quizzes.find((q) => q.id === quizId.value))
function add() {
  if (questions.length < 50) {
    questions.push(draft())
  }
}
function remove(index) {
  if (questions.length > 1) {
    questions.splice(index, 1)
  }
}
// Sendet je nach Auswahl ein neues Quiz oder zusätzliche Fragen an die API.
async function save() {
  busy.value = true
  error.value = ''
  saved.value = null
  // Der interne Formular-Schlüssel key wird nicht an die Datenbank geschickt.
  const data = { questions: questions.map(({ key, ...question }) => question) }
  if (mode.value === 'quiz') {
    Object.assign(data, {
      title: title.value,
      category: category.value,
      description: description.value
    })
  }
  try {
    const created = await request(
      mode.value === 'quiz'
        ? '/api/quizzes'
        : '/api/quizzes/' + quizId.value + '/questions',
      {
        method: 'POST',
        body: JSON.stringify(data)
      }
    )
    selectedId.value = created.id
    await loadQuizzes()
    saved.value = created
    title.value = ''
    category.value = ''
    description.value = ''
    questions.splice(0, questions.length, draft())
  } catch (caughtError) {
    error.value = caughtError.message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section class="question-card" aria-labelledby="create-title">
    <p class="eyebrow">Eigene Inhalte</p><h1 id="create-title">Quiz & Fragen erstellen</h1>
    <p>Deine Inhalte werden direkt in MySQL gespeichert und sind danach in neuen Quizrunden spielbar.</p>
    <p v-if="saved" class="success-message" role="status">
      Gespeichert: „{{ saved.title }}“ mit {{ saved.questionCount }} {{ saved.questionCount===1?'neuer Frage':'neuen Fragen' }}.
      <RouterLink to="/">In der Quiz-Auswahl öffnen →</RouterLink>
    </p>
    <p v-if="error" role="alert">{{ error }}</p>
    <form class="creation-form" @submit.prevent="save">
      <fieldset :disabled="busy">
        <legend>Was möchtest du erstellen?</legend>
        <div class="mode-options">
          <label><input v-model="mode" type="radio" value="quiz" name="create-mode" /> Neues Quiz</label>
          <label><input v-model="mode" type="radio" value="questions" name="create-mode" /> Fragen zu einem bestehenden Quiz</label>
        </div>
        <template v-if="mode==='quiz'">
          <label>Quiztitel<input v-model="title" maxlength="100" required placeholder="Zum Beispiel: Österreich" /></label>
          <label>Kategorie<input v-model="category" maxlength="100" required placeholder="Zum Beispiel: Geografie" /></label>
          <label>Beschreibung<textarea v-model="description" maxlength="1000" required rows="2"></textarea></label>
        </template>
        <template v-else>
          <label>Bestehendes Quiz<select v-model="quizId" required><option disabled value="">Quiz auswählen</option><option v-for="quiz in catalog.quizzes" :key="quiz.id" :value="quiz.id">{{ quiz.title }}</option></select></label>
          <p v-if="selectedQuiz">Die Fragen werden dem Thema „{{ selectedQuiz.title }}“ hinzugefügt.</p>
        </template>
        <fieldset v-for="(question,index) in questions" :key="question.key" class="question-draft">
          <legend>Frage {{ index+1 }}</legend>
          <label>Fragetext<textarea v-model="question.question" maxlength="1000" required rows="2"></textarea></label>
          <label>Schwierigkeit<select v-model="question.difficulty"><option value="leicht">Leicht</option><option value="mittel">Mittel</option><option value="schwer">Schwer</option></select></label>
          <fieldset class="answer-draft"><legend>Vier Antworten – richtige Lösung markieren</legend>
            <div v-for="(_,answerIndex) in question.answers" :key="answerIndex">
              <label><input v-model="question.correctIndex" type="radio" :name="'correct-'+question.key" :value="answerIndex" /> {{ String.fromCharCode(65+answerIndex) }} ist richtig</label>
              <input v-model="question.answers[answerIndex]" :aria-label="'Frage '+(index+1)+', Antwort '+String.fromCharCode(65+answerIndex)" maxlength="300" required />
            </div>
          </fieldset>
          <label>Erklärung zur Lösung<textarea v-model="question.explanation" maxlength="2000" required rows="3"></textarea></label>
          <button v-if="questions.length>1" type="button" class="secondary-button" @click="remove(index)">Frage {{ index+1 }} entfernen</button>
        </fieldset>
        <div class="page-actions">
          <button type="button" class="secondary-button" :disabled="questions.length>=50" @click="add">Weitere Frage hinzufügen</button>
          <button type="submit" class="primary-button">{{ busy?'Speichert …':mode==='quiz'?'Quiz speichern':'Fragen speichern' }}</button>
        </div>
      </fieldset>
    </form>
  </section>
</template>
