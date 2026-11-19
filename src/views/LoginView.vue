<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authenticate } from '../stores/auth'
const router=useRouter()
const route=useRoute()
const mode=ref('login')
const username=ref('')
const password=ref('')
const confirmation=ref('')
const busy=ref(false)
const error=ref('')
function change(value) { mode.value=value; password.value='';confirmation.value='';error.value='' }
async function submit() {
  error.value=''
  if(mode.value==='register' && password.value!==confirmation.value){error.value='Die Passwörter stimmen nicht überein.';return}
  busy.value=true
  try {
    await authenticate(mode.value,username.value,password.value)
    password.value=''
    confirmation.value=''
    const next=route.query.weiter
    await router.replace(typeof next==='string' && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/anmelden')?next:'/')
  } catch(e){error.value=e.message}
  finally{busy.value=false}
}
</script>
<template>
  <section class="question-card auth-card">
    <p class="eyebrow">Dein Quiz-Konto</p><h1>{{ mode==='login'?'Anmelden':'Konto erstellen' }}</h1>
    <p>Melde dich an, um Quizze zu spielen, deine Ergebnisse zu sehen und eigene Fragen zu erstellen.</p>
    <div class="page-actions">
      <button class="secondary-button" :aria-pressed="mode==='login'" :disabled="busy" @click="change('login')">Anmelden</button>
      <button class="secondary-button" :aria-pressed="mode==='register'" :disabled="busy" @click="change('register')">Registrieren</button>
    </div>
    <form class="creation-form" @submit.prevent="submit">
      <fieldset :disabled="busy">
        <label>Benutzername<input v-model="username" autocomplete="username" required minlength="3" maxlength="30" pattern="[a-zA-Z0-9_]{3,30}" autocapitalize="none" spellcheck="false" /></label>
        <p class="hint">3–30 Buchstaben (a–z), Zahlen oder Unterstriche. Groß- und Kleinschreibung wird beim Anmelden gleich behandelt.</p>
        <label>Passwort<input v-model="password" type="password" :autocomplete="mode==='login'?'current-password':'new-password'" required :minlength="mode==='register'?10:1" maxlength="128" /></label>
        <template v-if="mode==='register'">
          <label>Passwort wiederholen<input v-model="confirmation" type="password" autocomplete="new-password" required minlength="10" maxlength="128" /></label>
          <p class="hint">Verwende ein langes, eigenes Passwort mit mindestens 10 Zeichen.</p>
        </template>
        <button class="primary-button">{{ busy?'Bitte warten …':mode==='login'?'Einloggen':'Konto erstellen' }}</button>
      </fieldset>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
