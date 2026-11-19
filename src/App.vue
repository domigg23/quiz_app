<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { auth, logout, expired } from './stores/auth'
import { loadQuizzes } from './stores/quiz'
const router=useRouter()
const error=ref('')
const busy=ref(false)
watch(()=>auth.user?.id,id=>{if(id)loadQuizzes()},{immediate:true})
async function signOut(){
  busy.value=true
  error.value=''
  try{await logout();await router.replace('/anmelden')}
  catch(e){error.value=e.message}
  finally{busy.value=false}
}
function sessionExpired(){expired();router.replace({path:'/anmelden',query:{weiter:router.currentRoute.value.fullPath}})}
window.addEventListener('quiz-auth-expired',sessionExpired)
onBeforeUnmount(()=>window.removeEventListener('quiz-auth-expired',sessionExpired))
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
    <RouterView :key="$route.fullPath" />
    <footer>Vue-Quiz · Teamprojekt</footer>
  </div></main>
</template>
