<script setup>
// Anmeldung und Registrierung: Eingaben erfassen und an die API senden.
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authenticate } from '../stores/auth'
const router = useRouter()
const route = useRoute()
// mode schaltet zwischen Anmeldung und Registrierung um. ref aktualisiert das Formular automatisch.
const mode = ref('login')
const username = ref('')
const password = ref('')
const confirmation = ref('')
const showPassword = ref(false)
const showConfirmation = ref(false)
const busy = ref(false)
const error = ref('')
// Beim Wechsel des Formulars Passwörter und alte Fehlermeldungen leeren.
function change(value) {
  if (mode.value === value) {
    return
  }
  mode.value = value
  password.value = ''
  confirmation.value = ''
  showPassword.value = false
  showConfirmation.value = false
  error.value = ''
}
// Prüft die Wiederholung des Passworts und sendet die Anmeldung oder Registrierung an den Server.
async function submit() {
  error.value = ''
  if (mode.value === 'register' && password.value !== confirmation.value) {
    error.value = 'Die Passwörter stimmen nicht überein.'
    return
  }
  busy.value = true
  try {
    await authenticate(mode.value, username.value, password.value)
    password.value = ''
    confirmation.value = ''
    // Nach der Anmeldung nur zu einer internen Seite weiterleiten, nicht zu einer fremden Webseite.
    const next = route.query.weiter
    await router.replace(
      typeof next === 'string' &&
        next.startsWith('/') &&
        !next.startsWith('//') &&
        !next.startsWith('/anmelden')
        ? next
        : '/'
    )
  } catch (caughtError) {
    error.value = caughtError.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="auth-scene" aria-label="Dein Quiz-Konto">
    <div class="auth-intro">
      <span class="intro-label"><span class="intro-dot"></span> Für deinen nächsten Aha-Moment</span>
      <h1>Bleib neugierig.<br><span>Werde besser.</span></h1>
      <p class="intro-copy">Eine Frage nach der anderen. Entdecke neue Themen, fordere dich heraus und mach dein Wissen sichtbar.</p>
      <div class="quiz-illustration" aria-hidden="true">
        <div class="illustration-orbit"></div>
        <div class="mini-card mini-card-back"></div>
        <div class="mini-card mini-card-front">
          <div class="mini-top"><span class="mini-symbol">?</span><span>Wissen beginnt<br>mit einer Frage.</span></div>
          <div class="mini-answer"><span>A</span><i></i></div>
          <div class="mini-answer mini-answer-right"><span>✓</span><strong>Neues lernen.</strong></div>
          <div class="mini-answer"><span>C</span><i></i></div>
        </div>
        <div class="illustration-spark">✦</div>
      </div>
      <ul class="intro-benefits">
        <li><span aria-hidden="true">✓</span> Deine Ergebnisse im Blick</li>
        <li><span aria-hidden="true">✓</span> Eigene Quizze & Fragen</li>
        <li><span aria-hidden="true">✓</span> Lernen in deinem Tempo</li>
      </ul>
    </div>

    <div class="auth-panel">
      <div class="auth-switch" role="group" aria-label="Anmelden oder registrieren">
        <button type="button" :class="{ active: mode==='login' }" :aria-pressed="mode==='login'" :disabled="busy" @click="change('login')">Anmelden</button>
        <button type="button" :class="{ active: mode==='register' }" :aria-pressed="mode==='register'" :disabled="busy" @click="change('register')">Registrieren</button>
      </div>

      <header class="auth-heading">
        <p class="panel-eyebrow">{{ mode==='login'?'Dein Wissen wartet auf dich':'Dein erster Schritt' }}</p>
        <h2>{{ mode==='login'?'Willkommen zurück.':'Dein Konto erstellen.' }}</h2>
        <p>{{ mode==='login'?'Melde dich an und knüpfe an deine letzte Runde an.':'Ein eigenes Konto für deine Quizze, Ergebnisse und Aha-Momente.' }}</p>
      </header>

      <form class="auth-form" @submit.prevent="submit">
        <fieldset :disabled="busy">
          <div class="auth-field">
            <label for="auth-username">Benutzername</label>
            <div class="auth-input">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg>
              <input id="auth-username" v-model="username" autocomplete="username" required minlength="3" maxlength="30" pattern="[a-zA-Z0-9_]{3,30}" autocapitalize="none" spellcheck="false" placeholder="Dein Benutzername" :aria-describedby="mode==='register'?'username-help':undefined" />
            </div>
            <p v-if="mode==='register'" id="username-help" class="field-help">3–30 Zeichen: Buchstaben (a–z), Zahlen oder Unterstriche.</p>
          </div>

          <div class="auth-field">
            <label for="auth-password">Passwort</label>
            <div class="auth-input">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg>
              <input id="auth-password" v-model="password" :type="showPassword?'text':'password'" :autocomplete="mode==='login'?'current-password':'new-password'" required :minlength="mode==='register'?10:1" maxlength="128" :placeholder="mode==='login'?'Dein Passwort':'Mindestens 10 Zeichen'" :aria-describedby="mode==='register'?'password-help':undefined" />
              <button type="button" class="password-toggle" :aria-label="showPassword?'Passwort verbergen':'Passwort anzeigen'" :aria-pressed="showPassword" @click="showPassword=!showPassword">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path v-if="showPassword" d="m3 3 18 18"/></svg>
              </button>
            </div>
            <p v-if="mode==='register'" id="password-help" class="field-help">Mindestens 10 Zeichen. Eine lange Passphrase ist gut merkbar.</p>
          </div>

          <div v-if="mode==='register'" class="auth-field">
            <label for="auth-confirmation">Passwort wiederholen</label>
            <div class="auth-input">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="m9 15 2 2 4-4"/></svg>
              <input id="auth-confirmation" v-model="confirmation" :type="showConfirmation?'text':'password'" autocomplete="new-password" required minlength="10" maxlength="128" placeholder="Noch einmal eingeben" />
              <button type="button" class="password-toggle" :aria-label="showConfirmation?'Wiederholung verbergen':'Wiederholung anzeigen'" :aria-pressed="showConfirmation" @click="showConfirmation=!showConfirmation">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path v-if="showConfirmation" d="m3 3 18 18"/></svg>
              </button>
            </div>
          </div>

          <p v-if="error" class="auth-error" role="alert">{{ error }}</p>
          <button class="auth-submit" type="submit">
            <span v-if="busy" class="auth-spinner" aria-hidden="true"></span>
            <span>{{ busy?'Bitte warten …':mode==='login'?'Einloggen':'Konto erstellen' }}</span>
            <span v-if="!busy" aria-hidden="true">→</span>
          </button>
        </fieldset>
      </form>

      <p class="auth-alternative">
        {{ mode==='login'?'Noch kein Konto?':'Schon dabei?' }}
        <button type="button" :disabled="busy" @click="change(mode==='login'?'register':'login')">{{ mode==='login'?'Jetzt registrieren':'Zur Anmeldung' }}</button>
      </p>
      <div class="auth-note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/></svg><span>Dein Konto. Dein Fortschritt.</span></div>
    </div>
  </section>
</template>

<style scoped>
/* Desktop: Einführungsbereich und Anmeldeformular nebeneinander. */
.auth-scene { display:grid; grid-template-columns:1fr 1.12fr; gap:40px; align-items:center; padding:20px 0 12px; }
.auth-intro { min-width:0; }
.intro-label { display:flex; align-items:center; gap:9px; color:#c4c9ed; font-size:.75rem; font-weight:600; letter-spacing:.02em; }
.intro-dot { width:7px; height:7px; background:#9defd2; border-radius:50%; box-shadow:0 0 14px #9defd250; flex-shrink:0; }
.auth-intro h1 { font-size:clamp(2.3rem,4.6vw,3.4rem); line-height:1.12; letter-spacing:-.055em; margin:24px 0 20px; font-weight:800; }
.auth-intro h1 span { color:#a8efd8; }
.intro-copy { color:#b9c3d7; max-width:330px; line-height:1.8; font-size:.94rem; margin:0; }
.intro-benefits { list-style:none; padding:0; display:grid; gap:13px; font-size:.84rem; color:#d0d7e8; margin:12px 0 0; }
.intro-benefits li { display:flex; align-items:center; gap:10px; }
.intro-benefits li>span { width:19px; height:19px; display:grid; place-items:center; border-radius:50%; color:#b0f1dc; background:#a8efd814; font-size:.68rem; }
.quiz-illustration { height:225px; position:relative; isolation:isolate; max-width:330px; margin:8px 0; }
.illustration-orbit { position:absolute; width:230px; height:180px; background:radial-gradient(ellipse,#8177ee28,transparent 70%); left:20px; top:20px; }
.mini-card { position:absolute; border-radius:17px; width:220px; height:158px; top:31px; left:24px; }
.mini-card-back { background:#7567db25; border:1px solid #b8b1f02b; transform:rotate(-12deg); left:14px; top:35px; }
.mini-card-front { background:linear-gradient(140deg,#242b4d,#19223b); border:1px solid #b4bee336; padding:16px; transform:rotate(4deg); box-shadow:0 15px 40px #0003; }
.mini-top { display:flex; gap:10px; align-items:center; margin-bottom:13px; font-size:.73rem; font-weight:650; line-height:1.5; color:#e7eafd; }
.mini-symbol { width:30px; height:30px; background:#9385ff24; color:#c6bfff; border-radius:9px; display:grid; place-items:center; font-size:1rem; }
.mini-answer { height:21px; display:flex; align-items:center; gap:10px; margin-top:5px; border:1px solid #a7b5de1c; border-radius:5px; padding:0 8px; color:#91a1c0; font-size:.5rem; }
.mini-answer i { width:90px; height:3px; background:#96a4cc33; border-radius:2px; }
.mini-answer-right { color:#b5f7dd; border-color:#a8efd857; background:#a8efd811; }
.mini-answer-right strong { font-weight:500; font-size:.56rem; }
.illustration-spark { position:absolute; left:260px; top:52px; color:#b5adf4; font-size:2.5rem; transform:rotate(15deg); }
/* Helle Formularfläche als Kontrast zum dunklen Hintergrund. */
.auth-panel { color:#202738; background:#fafbff; padding:32px; border-radius:24px; border:1px solid #fff8; box-shadow:0 24px 70px #0003; color-scheme:light; min-width:0; }
.auth-switch { display:grid; grid-template-columns:1fr 1fr; padding:4px; gap:4px; border-radius:12px; background:#eaecf4; }
.auth-switch button { border:0; background:transparent; padding:11px 8px; color:#596175; font-size:.83rem; font-weight:650; border-radius:9px; cursor:pointer; transition:background .15s,color .15s; }
.auth-switch button.active { background:#fff; color:#4434ae; box-shadow:0 2px 6px #25304b12; }
.auth-heading { margin:30px 0 24px; }
.panel-eyebrow { text-transform:uppercase; letter-spacing:.12em; color:#696186; font-size:.64rem; font-weight:750; margin:0 0 10px; }
.auth-heading h2 { margin:0 0 12px; font-size:1.65rem; letter-spacing:-.04em; line-height:1.2; }
.auth-heading>p:last-child { margin:0; color:#626b7c; font-size:.86rem; line-height:1.7; }
.auth-form fieldset { border:0; padding:0; margin:0; min-width:0; }
.auth-field { margin-bottom:19px; }
.auth-field label { display:block; color:#32394b; font-size:.8rem; font-weight:650; margin-bottom:8px; }
.auth-input { display:flex; align-items:center; border:1px solid #d5dbe6; border-radius:10px; background:#fff; min-height:48px; transition:border-color .15s,box-shadow .15s; }
.auth-input:focus-within { border-color:#7563dc; box-shadow:0 0 0 3px #7563dc1a; }
.auth-input>svg { width:18px; height:18px; color:#788296; margin-left:13px; flex-shrink:0; }
.auth-input input { width:100%; min-width:0; border:0; outline:0; background:transparent; color:#202738; padding:13px 10px; font:inherit; font-size:.88rem; border-radius:10px; }
.auth-input input::placeholder { color:#6c7587; }
.auth-input input:focus-visible { outline:0; }
.password-toggle { border:0; background:transparent; color:#697386; display:grid; place-items:center; width:42px; min-width:42px; height:44px; padding:10px; cursor:pointer; border-radius:8px; margin-right:2px; }
.password-toggle:hover { color:#4935b1; background:#f2efff; }
.password-toggle svg { width:19px; height:19px; }
.field-help { color:#697386; font-size:.71rem; line-height:1.6; margin:7px 0 0; }
.auth-submit { display:flex; gap:10px; align-items:center; justify-content:center; width:100%; border:0; background:#5b43cf; color:#fff; border-radius:10px; padding:14px 18px; min-height:49px; font-weight:700; font-size:.88rem; cursor:pointer; box-shadow:0 5px 12px #5b43cf24; transition:background .15s,transform .15s; }
.auth-submit:hover:not(:disabled) { background:#4b34b8; transform:translateY(-1px); }
.auth-submit>span:last-child:not(:first-child) { font-size:1.05rem; }
.auth-alternative { text-align:center; color:#626b7c; font-size:.77rem; margin:24px 0; line-height:1.8; }
.auth-alternative button { border:0; background:transparent; padding:0 3px; color:#5b43cf; cursor:pointer; font-weight:700; font-size:inherit; }
.auth-alternative button:hover { text-decoration:underline; }
.auth-note { border-top:1px solid #e1e5ee; padding-top:19px; display:flex; gap:7px; align-items:center; justify-content:center; color:#737c8d; font-size:.7rem; }
.auth-note svg { width:15px; height:15px; }
.auth-error { background:#fff0f0; border:1px solid #efc6c6; color:#9d3030; border-radius:9px; padding:12px; font-size:.8rem; line-height:1.6; margin:0 0 18px; }
.auth-spinner { width:15px; height:15px; border:2px solid #fff5; border-top-color:white; border-radius:50%; animation:auth-spin .8s linear infinite; }
@keyframes auth-spin { to { transform:rotate(360deg); } }
.auth-panel :is(button,input):focus-visible { outline-color:#6550cf; }
/* Auf kleinen Bildschirmen stehen die Bereiche untereinander. */
@media(max-width:760px) {
  .auth-scene { grid-template-columns:1fr; max-width:460px; margin:0 auto; gap:28px; padding-top:4px; }
  .auth-intro h1 { font-size:2.5rem; margin:14px 0 12px; }
  .intro-copy { max-width:100%; font-size:.86rem; line-height:1.65; }
  .quiz-illustration,.intro-benefits { display:none; }
  .intro-label { font-size:.69rem; }
  .auth-panel { padding:26px; border-radius:20px; }
  .auth-input input { font-size:16px; }
}
@media(max-width:380px) {
  .auth-panel { padding:22px 18px; }
  .auth-heading h2 { font-size:1.5rem; }
  .auth-input input { font-size:16px; }
}
</style>
