// Startet API und Vue-Entwicklungsserver als zwei getrennte Prozesse.
import { fork, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
let client
let stopping = false
// Die Node-API wird als eigener Prozess gestartet.
const api = fork(fileURLToPath(new URL('../server/index.js', import.meta.url)), [], {
  cwd: root,
  stdio: ['inherit', 'inherit', 'inherit', 'ipc']
})
// Beim Beenden beide Prozesse stoppen, damit Port 3001 nicht unnötig belegt bleibt.
function stop(code = 0) {
  if (stopping) {
    return
  }
  stopping = true
  client?.kill()
  api.kill()
  process.exitCode = code
}
// Vue erst starten, nachdem die API ihre erfolgreiche Initialisierung gemeldet hat.
api.on('message', (message) => {
  if (message !== 'ready' || stopping) {
    return
  }
  client = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      '--configLoader',
      'runner',
      ...process.argv.slice(2)
    ],
    { cwd: root, stdio: 'inherit' }
  )
  client.on('error', (error) => {
    console.error(error.message)
    stop(1)
  })
  client.on('exit', (code) => stop(code ?? 1))
})
api.on('error', (error) => {
  console.error(error.message)
  stop(1)
})
api.on('exit', (code) => stop(code ?? 1))
process.once('SIGINT', () => stop())
process.once('SIGTERM', () => stop())
