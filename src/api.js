export async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type':'application/json', ...options.headers }
  })
  const data = await response.json()
  if (!response.ok) {
    if(response.status===401 && !path.startsWith('/api/auth/'))window.dispatchEvent(new Event('quiz-auth-expired'))
    throw Object.assign(new Error(data.error || `HTTP ${response.status}`),{status:response.status})
  }
  return data
}
