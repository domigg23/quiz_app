<script setup>
// Gemeinsamer Rahmen: Navigation, angemeldetes Konto und Platz für die aktuelle Seite.
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { auth, logout, expired } from './stores/auth'
import { loadQuizzes } from './stores/quiz'
const router = useRouter()
const error = ref('')
const busy = ref(false)
// Nach der Anmeldung die Quizliste für das passende Konto laden.
watch(
  () => auth.user?.id,
  (id) => {
    if (id) {
      loadQuizzes()
    }
  },
  { immediate: true }
)
// Abmelden und anschließend zur Anmeldeseite wechseln.
async function signOut() {
  busy.value = true
  error.value = ''
  try {
    await logout()
    await router.replace('/anmelden')
  } catch (caughtError) {
    error.value = caughtError.message
  } finally {
    busy.value = false
  }
}
// Bei einer abgelaufenen Sitzung wieder zur Anmeldung führen und das ursprüngliche Ziel merken.
function sessionExpired() {
  expired()
  router.replace({
    path: '/anmelden',
    query: { weiter: router.currentRoute.value.fullPath }
  })
}
// Die fetch-Funktion kann eine abgelaufene Sitzung melden; beim Verlassen wird der Listener entfernt.
window.addEventListener('quiz-auth-expired', sessionExpired)
onBeforeUnmount(() => window.removeEventListener('quiz-auth-expired', sessionExpired))
</script>
<template>
  <main class="app-shell"><div class="quiz-layout">
    <nav class="navigation">
      <RouterLink to="/">Quiz</RouterLink>
      <div v-if="auth.user" class="nav-links">
        <RouterLink to="/">Quiz-Auswahl</RouterLink><RouterLink to="/ergebnis">Letztes Ergebnis</RouterLink>
        <RouterLink to="/verlauf">Ergebnisverlauf</RouterLink><RouterLink to="/erstellen">Quiz erstellen</RouterLink>
        <span>Angemeldet: {{ auth.user.username }}</span><button class="secondary-button logout-button" :disabled="busy" @click="signOut">Abmelden</button>
      </div>
    </nav>
    <p v-if="error" role="alert">{{ error }}</p>
    <!-- Vue Router setzt hier die Seite ein, die zur aktuellen Adresse gehört. -->
    <RouterView :key="$route.fullPath" />
    <footer>Vue-Quiz · Teamprojekt</footer>
  </div></main>
</template>
