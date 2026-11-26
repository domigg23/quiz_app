<script setup>
// Zeigt eine Frage und meldet die angeklickte Antwort an die Quizseite zurück.
import { nextTick, ref, watch } from 'vue'
// Props sind die Daten der übergeordneten Quizseite: Frage, Auswertung und Sperrzustand.
const props = defineProps({ question: Object, feedback: Object, locked: Boolean })
// Ein Event meldet die ausgewählte Antwort zurück. Diese Komponente vergibt selbst keine Punkte.
defineEmits(['answer'])
const heading = ref(null)
// Nach einem Fragenwechsel den Fokus auf die Überschrift setzen; das hilft bei Tastaturbedienung.
watch(
  () => props.question?.id,
  async () => {
    await nextTick()
    heading.value?.focus()
  },
  { immediate: true }
)
</script>
<template>
  <section v-if="question" class="question-card" aria-labelledby="question-title">
    <div class="question-topline"><span class="category">{{ question.category }} · {{ question.difficulty }}</span><span class="hint">Eine Antwort ist richtig</span></div>
    <h2 id="question-title" ref="heading" tabindex="-1">{{ question.question }}</h2>
    <div class="answers" role="group" aria-labelledby="question-title">
      <button v-for="(answer,index) in question.answers" :key="index" type="button" class="answer-button"
        :class="{ selected:feedback?.selectedIndex===index, correct:feedback && index===feedback.correctIndex,
          wrong:feedback && feedback.selectedIndex===index && !feedback.correct }"
        :aria-disabled="locked" :aria-pressed="feedback?.selectedIndex===index"
        @click="!locked && $emit('answer',index)">
        <span class="answer-letter" aria-hidden="true">{{ String.fromCharCode(65+index) }}</span>
        <span class="answer-text">{{ answer }}</span>
        <span v-if="feedback && index===feedback.correctIndex" class="answer-state">✓ Richtige Lösung</span>
      </button>
    </div>
    <!-- Die Erklärung wird erst nach der Auswertung durch den Server angezeigt. -->
    <div v-if="feedback" class="explanation" role="status" aria-atomic="true">
      <strong>{{ feedback.correct ? 'Richtig!' : feedback.timedOut ? 'Zeit abgelaufen.' : 'Leider falsch.' }}</strong>
      <p>Richtige Antwort: {{ question.answers[feedback.correctIndex] }}</p>
      <p>{{ feedback.explanation }}</p>
      <p class="hint">Lies die Erklärung in Ruhe und klicke dann auf Weiter.</p>
    </div>
  </section>
</template>
