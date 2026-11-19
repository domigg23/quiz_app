import { reactive } from 'vue'
import { request } from '../api'
import { setAccount } from './quiz'
export const auth=reactive({user:null,ready:false})
let loading
function apply(user) {
  if(auth.user?.id!==user?.id)setAccount(user?.id)
  auth.user=user
  auth.ready=true
}
export async function ensureAuth() {
  if(auth.ready)return
  if(!loading)loading=request('/api/auth/me').then(data=>apply(data.user)).finally(()=>{loading=null})
  return loading
}
export async function authenticate(mode,username,password) {
  const data=await request('/api/auth/'+mode,{method:'POST',body:JSON.stringify({username,password})})
  apply(data.user)
}
export async function logout() {
  await request('/api/auth/logout',{method:'POST',body:'{}'})
  apply(null)
}
export function expired() { apply(null) }
