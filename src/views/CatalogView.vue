<script setup>
// Themenauswahl mit Suche, Filtern und Master-Detail-Ansicht.
import { computed, ref, watch } from 'vue'
import { catalog, selectedId, loadQuizzes } from '../stores/quiz'

// Suchtext, Kategorie und Schwierigkeit sind mit den Eingabefeldern verbunden.
const search = ref('')
const category = ref('')
const difficulty = ref('alle')
// Berechnet die Fragenanzahl für die ausgewählte Schwierigkeit.
const countFor = (quiz) =>
  quiz.questions.filter(
    (q) => difficulty.value === 'alle' || q.difficulty === difficulty.value
  ).length
const categories = computed(() =>
  [...new Set(catalog.quizzes.map((quiz) => quiz.category))].sort()
)
// computed berechnet die sichtbare Themenliste neu, sobald Suchtext, Kategorie oder Daten geändert werden.
const filteredQuizzes = computed(() => {
  const term = search.value.trim().toLocaleLowerCase('de')
  return catalog.quizzes.filter((quiz) => {
    const matchesCategory = !category.value || quiz.category === category.value
    const text = `${quiz.title} ${quiz.category} ${quiz.description}`
    const matchesSearch = text.toLocaleLowerCase('de').includes(term)
    return matchesCategory && matchesSearch
  })
})
// Das ausgewählte Quiz liefert die Informationen für die Detailansicht.
const selected = computed(() =>
  filteredQuizzes.value.find((quiz) => quiz.id === selectedId.value)
)
// Nach dem Filtern ein sichtbares Thema auswählen, damit Liste und Detailansicht zusammenpassen.
watch(
  filteredQuizzes,
  (quizzes) => {
    if (!quizzes.some((quiz) => quiz.id === selectedId.value)) {
      selectedId.value = quizzes[0]?.id ?? ''
    }
  },
  { immediate: true }
)
function resetFilters() {
  search.value = ''
  category.value = ''
}
</script>

<template>
  <header class="catalog-heading">
    <p class="eyebrow">Wissen trainieren</p>
    <h1>Deine nächste Quizrunde</h1>
    <p>Entdecke ein Thema, teste dein Wissen und verbessere deinen Bestwert.</p>
  </header>
  <p v-if="catalog.loading" role="status">Quizdaten werden geladen …</p>
  <section v-else-if="catalog.error" role="alert" class="question-card">
    <h2>Die Themen fehlen noch</h2><p>{{ catalog.error }}</p>
    <button class="primary-button" @click="loadQuizzes">Erneut versuchen</button>
  </section>
  <template v-else>
    <div class="catalog-filters">
      <label for="quiz-search">Thema suchen
        <input id="quiz-search" v-model="search" type="search" placeholder="Titel, Kategorie oder Beschreibung" />
      </label>
      <label for="quiz-category">Kategorie
        <select id="quiz-category" v-model="category">
          <option value="">Alle Kategorien</option>
          <option v-for="item in categories" :key="item" :value="item">{{ item }}</option>
        </select>
      </label>
      <label for="quiz-difficulty">Schwierigkeit
        <select id="quiz-difficulty" v-model="difficulty">
          <option value="alle">Alle Schwierigkeiten</option>
          <option value="leicht">Leicht</option>
          <option value="mittel">Mittel</option>
          <option value="schwer">Schwer</option>
        </select>
      </label>
    </div>
    <p class="catalog-count" role="status">{{ filteredQuizzes.length }} von {{ catalog.quizzes.length }} Themen</p>
    <div v-if="filteredQuizzes.length" class="master-detail">
      <!-- Master: die anklickbare Themenliste. -->
      <aside aria-label="Quizthemen">
        <button v-for="quiz in filteredQuizzes" :key="quiz.id" class="topic-button"
          :class="{ active: selected?.id === quiz.id }" :aria-pressed="selected?.id === quiz.id"
          aria-controls="quiz-detail" @click="selectedId = quiz.id">
          <span class="eyebrow">{{ quiz.category }}</span>
          <strong>{{ quiz.title }}</strong><span>{{ countFor(quiz) }} Fragen</span>
        </button>
      </aside>
      <!-- Detail: Informationen zum aktuell ausgewählten Thema. -->
      <section v-if="selected" id="quiz-detail" class="question-card quiz-detail" aria-labelledby="detail-title">
        <p class="eyebrow">{{ selected.category }}</p><h2 id="detail-title">{{ selected.title }}</h2>
        <p>{{ selected.description }}</p>
        <dl class="quiz-facts"><div><dt>Umfang</dt><dd>{{ countFor(selected) }} Fragen</dd></div><div><dt>Zeitlimit</dt><dd>20 Sekunden je Frage</dd></div></dl>
        <p class="hint">Pro Frage ist eine Antwort richtig. Für jede richtige Antwort erhältst du einen Punkt.</p>
        <RouterLink class="primary-button start-link" :to="{ path: `/quiz/${selected.id}`, query: { schwierigkeit: difficulty } }" v-if="countFor(selected)">{{ selected.title }} starten →</RouterLink>
        <p v-if="!countFor(selected)" role="status">Für diese Schwierigkeit gibt es hier noch keine Fragen. Wähle eine andere Stufe.</p>
      </section>
    </div>
    <section v-else class="question-card empty-state">
      <h2>Keine passenden Themen</h2><p>Versuche einen anderen Suchbegriff oder wähle eine andere Kategorie.</p>
      <button class="primary-button" @click="resetFilters">Filter zurücksetzen</button>
    </section>
  </template>
</template>
