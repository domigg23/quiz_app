// Legt fest, welche Vue-Seite zu welcher Browseradresse gehört.
import LoginView from './views/LoginView.vue'
import { auth, ensureAuth } from './stores/auth'
import { createRouter, createWebHashHistory } from 'vue-router'
import CatalogView from './views/CatalogView.vue'
import QuizView from './views/QuizView.vue'
import ResultView from './views/ResultView.vue'
import HistoryView from './views/HistoryView.vue'
import CreateView from './views/CreateView.vue'
import { catalog, loadQuizzes } from './stores/quiz'
// Hash-Routing nutzt Adressen wie #/quiz/fussball, ohne die ganze Webseite neu zu laden.
const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/anmelden', component: LoginView },
    { path: '/', component: CatalogView },
    // Die ID in der Adresse bestimmt das Quiz. Unbekannte Quiz-IDs führen zurück zur Auswahl.
    {
      path: '/quiz/:id',
      component: QuizView,
      beforeEnter: async (to) => {
        if (!catalog.quizzes.length) {
          await loadQuizzes()
        }
        if (!catalog.quizzes.some((q) => q.id === to.params.id)) {
          return '/'
        }
      }
    },
    { path: '/ergebnis', component: ResultView },
    { path: '/ergebnis/:runId', component: ResultView },
    { path: '/verlauf', component: HistoryView },
    { path: '/erstellen', component: CreateView },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})
// Vor jedem Seitenwechsel prüfen: Ohne gültige Anmeldung ist nur die Anmeldeseite erlaubt.
router.beforeEach(async (to) => {
  try {
    await ensureAuth()
  } catch {
    if (to.path === '/anmelden') {
      return
    }
    return { path: '/anmelden', query: { weiter: to.fullPath } }
  }
  if (!auth.user && to.path !== '/anmelden') {
    return { path: '/anmelden', query: { weiter: to.fullPath } }
  }
  if (auth.user && to.path === '/anmelden') {
    return '/'
  }
})
export default router
