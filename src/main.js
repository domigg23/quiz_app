// Startet Vue, verbindet den Router und setzt die App in das HTML-Element #app.
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './assets/main.css'
createApp(App).use(router).mount('#app')
