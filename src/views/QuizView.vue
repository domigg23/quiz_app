<script setup>
// Steuert die Quizrunde im Browser. Die Antworten bewertet immer der Server.
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import QuizHeader from '../components/QuizHeader.vue'
import QuestionCard from '../components/QuestionCard.vue'
import { request } from '../api'
import { session, saveResult } from '../stores/quiz'

const route = useRoute()
const router = useRouter()
// Diese Werte steuern die Anzeige: aktuelle Runde, Ladezustand, Fehler und Restzeit.
const round = ref(null)
const busy = ref(false)
const error = ref('')
const timeLeft = ref(20)
const retryAction = ref('answer')
let interval
let deadline
// Verhindert, dass späte Serverantworten eine bereits verlassene Seite verändern.
let disposed = false
const feedback = computed(() => round.value?.feedback)
function stopTimer() {
  clearInterval(interval)
}
// Zeigt die vom Server vorgegebene Restzeit an. Nach Ablauf wird null als unbeantwortete Antwort gesendet.
function startTimer() {
  stopTimer()
  deadline = Date.now() + round.value.remainingMs
  function tick() {
    timeLeft.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    if (timeLeft.value === 0) {
      stopTimer()
      answer(null)
    }
  }
  interval = setInterval(tick, 200)
  tick()
}
// Erstellt eine Runde; bei einer Wiederholung wird die ursprüngliche Runden-ID mitgeschickt.
async function start() {
  busy.value = true
  error.value = ''
  retryAction.value = 'start'
  try {
    const source =
      route.query.modus === 'wiederholen'
        ? route.query.quelle || session.result?.runId
        : undefined
    if (route.query.modus === 'wiederholen' && !source) {
      throw new Error('Keine gespeicherte Runde zum Wiederholen vorhanden.')
    }
    const data = await request('/api/runs', {
      method: 'POST',
      body: JSON.stringify({
        quizId: route.params.id,
        difficulty: route.query.schwierigkeit || 'alle',
        sourceRunId: source
      })
    })
    if (disposed) {
      return
    }
    round.value = data
    busy.value = false
    startTimer()
  } catch (caughtError) {
    if (!disposed) {
      error.value = caughtError.message
    }
  } finally {
    busy.value = false
  }
}
const pendingIndex = ref(null)
// Schickt nur die gewählte Antwort zum Server. Lösung, Erklärung und Punkte kommen vom Server zurück.
async function answer(index) {
  if (busy.value || feedback.value || disposed) {
    return
  }
  stopTimer()
  pendingIndex.value = index
  busy.value = true
  error.value = ''
  retryAction.value = 'answer'
  try {
    const data = await request(`/api/runs/${round.value.runId}/answer`, {
      method: 'POST',
      body: JSON.stringify({ questionId: round.value.question.id, answerIndex: index })
    })
    if (!disposed) {
      round.value = data
    }
  } catch (caughtError) {
    if (!disposed) {
      error.value = caughtError.message
    }
  } finally {
    busy.value = false
  }
}
// Fordert die nächste Frage an oder lädt nach der letzten Frage das fertige Ergebnis.
async function next() {
  if (busy.value) {
    return
  }
  busy.value = true
  error.value = ''
  retryAction.value = 'next'
  try {
    const data = await request(`/api/runs/${round.value.runId}/next`, {
      method: 'POST',
      body: JSON.stringify({ questionId: round.value.question.id })
    })
    if (disposed) {
      return
    }
    if (data.completed) {
      const result = await request(`/api/runs/${data.runId}/result`)
      if (disposed) {
        return
      }
      saveResult(result)
      await router.replace('/ergebnis')
    } else {
      round.value = data
      busy.value = false
      startTimer()
    }
  } catch (caughtError) {
    if (!disposed) {
      error.value = caughtError.message
    }
  } finally {
    busy.value = false
  }
}
// Wiederholt nach einem Netzwerkfehler genau den zuletzt fehlgeschlagenen Schritt.
function retry() {
  if (retryAction.value === 'start') {
    start()
  } else if (retryAction.value === 'next') {
    next()
  } else answer(pendingIndex.value)
}
onMounted(start)
// Beim Verlassen der Seite den Timer beenden.
onBeforeUnmount(() => {
  disposed = true
  stopTimer()
})
</script>
<template>
  <section aria-label="Quizrunde">
    <p v-if="!round && busy" role="status">Zufallsrunde wird vorbereitet …</p>
    <p v-if="round?.isPractice" class="eyebrow">Wiederholungsrunde</p>
    <div v-if="error" class="question-card" role="alert">
      <p>{{ error }}</p><button class="primary-button" :disabled="busy" @click="retry">Erneut versuchen</button>
      <RouterLink class="secondary-link" to="/">Zur Auswahl</RouterLink>
    </div>
    <template v-if="round">
      <QuizHeader :current="round.current" :total="round.total" :score="round.score" :time-left="timeLeft"
        :progress="Math.round(((round.current - 1 + (feedback ? 1 : 0)) / round.total) * 100)" />
      <QuestionCard :question="round.question" :feedback="feedback" :locked="busy || !!feedback || !!error"
        @answer="answer" />
      <p v-if="busy" role="status">Wird vom Server verarbeitet …</p>
      <button v-if="feedback" class="primary-button" :disabled="busy" @click="next">
        {{ round.current === round.total ? 'Ergebnis anzeigen' : 'Nächste Frage' }}
      </button>
    </template>
  </section>
</template>
