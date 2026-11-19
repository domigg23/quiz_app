<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ResultScreen from '../components/ResultScreen.vue'
import { request } from '../api'
import { session, saveResult } from '../stores/quiz'
const router=useRouter()
const route=useRoute()
const result=ref(null)
const loading=ref(true)
const error=ref('')
async function refresh() {
  const id=route.params.runId || session.result?.runId
  loading.value=true
  error.value=''
  try {
    const runId=id || (await request('/api/history')).items[0]?.runId
    if(runId) {
      const data=await request('/api/runs/'+runId+'/result')
      if(route.params.runId)result.value=data
      else { saveResult(data); result.value=session.result }
    }
  } catch(e) { error.value=e.message }
  finally { loading.value=false }
}
function play(practice=false) {
  router.push({path:'/quiz/'+result.value.quizId,query:{
    schwierigkeit:result.value.difficulty,
    ...(practice?{modus:'wiederholen',quelle:result.value.runId}:{})
  }})
}
onMounted(refresh)
</script>
<template>
  <p v-if="loading" role="status">Gespeichertes Ergebnis wird aus der Datenbank geladen …</p>
  <section v-else-if="error" role="alert" class="question-card"><p>{{ error }}</p><button class="primary-button" @click="refresh">Erneut versuchen</button><RouterLink class="secondary-link" to="/verlauf">Zum Ergebnisverlauf</RouterLink></section>
  <template v-else-if="result">
    <p class="result-topic">{{ result.quizTitle }} · {{ result.difficulty==='alle'?'Alle Schwierigkeiten':result.difficulty }}</p>
    <p class="result-topic">Gespielt am {{ new Date(result.completedAt).toLocaleString('de-AT') }}</p>
    <p v-if="session.storageError" role="status">{{ session.storageError }}</p>
    <ResultScreen :is-practice="result.isPractice" :missed-count="result.missedIds.length"
      :score="result.score" :total="result.total" :percentage="Math.round(result.score/result.total*100)"
      :best-score="result.bestScore" @practice="play(true)" @restart="play()" />
    <p class="result-topic"><RouterLink to="/verlauf">Alle Ergebnisse ansehen</RouterLink></p>
  </template>
  <section v-else class="result-card"><h1>Noch kein Ergebnis</h1><p>Starte eine Quizrunde oder öffne ein gespeichertes Ergebnis aus dem Verlauf.</p><RouterLink class="primary-button start-link" to="/verlauf">Zum Ergebnisverlauf</RouterLink></section>
</template>
