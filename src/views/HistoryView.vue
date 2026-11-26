<script setup>
// Zeigt die abgeschlossenen Runden des angemeldeten Kontos aus MySQL.
import { onMounted, ref } from 'vue'
import { request } from '../api'
// Ergebnisse und aktuelle Seitennummer werden für die Anzeige gespeichert.
const items = ref([])
const page = ref(1)
const total = ref(0)
const loading = ref(false)
const error = ref('')
// Lädt eine Seite des persönlichen Verlaufs aus MySQL, statt nur Browserdaten anzuzeigen.
async function load(target = page.value) {
  loading.value = true
  error.value = ''
  try {
    const data = await request('/api/history?page=' + target)
    items.value = data.items
    page.value = data.page
    total.value = data.total
  } catch (caughtError) {
    error.value = caughtError.message
  } finally {
    loading.value = false
  }
}
// Formatiert den gespeicherten Zeitpunkt für eine gut lesbare österreichische Datumsanzeige.
function date(value) {
  return new Date(value).toLocaleString('de-AT')
}
onMounted(() => load())
</script>
<template>
  <section aria-labelledby="history-title">
    <p class="eyebrow">Deine Runden</p><h1 id="history-title">Ergebnisverlauf</h1>
    <p>Hier findest du deine abgeschlossenen Runden aus der Datenbank, einschließlich Wiederholungsrunden.</p>
    <button class="secondary-button" :disabled="loading" @click="load()">Aktualisieren</button>
    <p v-if="loading" role="status">Ergebnisse werden aus der Datenbank geladen …</p>
    <p v-else-if="error" role="alert">{{ error }}</p>
    <div v-else-if="!total" class="question-card"><h2>Noch keine Ergebnisse</h2><p>Schließe eine Quizrunde ab. Sie erscheint anschließend hier.</p><RouterLink class="primary-button start-link" to="/">Quiz auswählen</RouterLink></div>
    <template v-else>
      <p role="status">{{ total }} abgeschlossene Runden · Seite {{ page }} von {{ Math.ceil(total/20) }}</p>
      <ol class="history-list">
        <li v-for="item in items" :key="item.runId" class="question-card">
          <div><h2>{{ item.quizTitle }}</h2><p>{{ date(item.completedAt) }} · {{ item.difficulty==='alle'?'Alle Schwierigkeiten':item.difficulty }} · {{ item.isPractice?'Wiederholung':'Quizrunde' }}</p></div>
          <p><strong>{{ item.score }} / {{ item.total }} richtig · {{ Math.round(item.score/item.total*100) }} %</strong></p>
          <RouterLink class="primary-button start-link" :to="'/ergebnis/'+item.runId">Ergebnis ansehen</RouterLink>
        </li>
      </ol>
      <div class="page-actions">
        <button class="secondary-button" :disabled="page===1 || loading" @click="load(page-1)">Zurück</button>
        <button class="secondary-button" :disabled="page*20>=total || loading" @click="load(page+1)">Weiter</button>
      </div>
    </template>
  </section>
</template>
