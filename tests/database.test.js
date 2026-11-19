import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { openQuizDatabase, readQuizzes } from '../server/database.js'
import { createAuth } from '../server/auth.js'
import { createQuizApi, shuffle } from '../server/api.js'
const envFile=new URL('../server/.env',import.meta.url)
if(existsSync(envFile))process.loadEnvFile(fileURLToPath(envFile))
const testName=()=> 'quiz_app_test_'+randomBytes(8).toString('hex')
async function cleanup(db,name){
  if(!/^quiz_app_test_[a-f0-9]{16}$/.test(name))throw new Error('Unsafe test database name')
  try{await db.query('DROP DATABASE \`'+name+'\`')}finally{await db.close()}
}

test('MySQL preserves questions and rounds across reconnects; imports do not overwrite edits',async()=>{
  const name=testName()
  let db=await openQuizDatabase({databaseName:name})
  try{
    const quizzes=await readQuizzes(db)
    assert.equal(quizzes.flatMap(q=>q.questions).length,70)
    const questionText="Eigene Frage mit ' und Ω?"
    const [inserted]=await db.execute(
      "INSERT INTO questions(quiz_id,category,question,answers_json,correct_index,position,explanation,difficulty) VALUES(?,?,?,?,?,?,?,?)",
      ['fussball','Test',questionText,JSON.stringify(['A','B','C','D']),1,99,'Weil B richtig ist.','schwer'])
    const id=inserted.insertId
    await db.execute('UPDATE questions SET question=? WHERE id=?',['Eigene Änderung',1])
    await db.saveRound({id:'00000000-0000-0000-0000-000000000001',score:4})
    await db.close()
    db=await openQuizDatabase({databaseName:name})
    const saved=(await readQuizzes(db)).flatMap(q=>q.questions)
    assert.equal(saved.find(q=>q.id===id).question,questionText)
    assert.equal(saved.find(q=>q.id===1).question,'Eigene Änderung')
    assert.equal((await db.getRound('00000000-0000-0000-0000-000000000001')).score,4)
    assert.equal(saved.length,71)
  }finally{await cleanup(db,name)}
})

async function fixture(fn) {
  const name=testName()
  const db=await openQuizDatabase({databaseName:name})
  const handler=createQuizApi(db)
  const server=createServer((req,res)=>handler(req,res,()=>{res.statusCode=404;res.end()}))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base=`http://127.0.0.1:${server.address().port}`
  let cookie=''
  const call=async(path,method='GET',data,auth=false,extra={})=>{
    const response=await fetch(base+path,{
      method,headers:{'Content-Type':'application/json',Cookie:cookie,...extra},
      ...(data!==undefined?{body:JSON.stringify(data)}:{})
    })
    const setCookie=response.headers.get('set-cookie')
    if(setCookie)cookie=setCookie.split(';')[0]
    return {status:response.status,body:await response.json(),setCookie}
  }
  try {
    const registration=await call('/api/auth/register','POST',{username:'test_owner',password:'Test password 123!'})
    assert.equal(registration.status,201)
    await fn({db,call,user:registration.body.user})
  }
  finally { await new Promise(resolve=>server.close(resolve)); await cleanup(db,name) }
}
test('catalog and unanswered rounds never reveal solutions; filter, score, timeout and practice are server controlled', async()=>{
  await fixture(async({db,call,user})=>{
    const catalog=await call('/api/quizzes')
    assert.equal(catalog.status,200)
    assert.ok(!JSON.stringify(catalog.body).includes('correctIndex'))
    assert.ok(!JSON.stringify(catalog.body).includes('explanation'))
    assert.equal((await call('/api/quizzes','POST',{})).status,400)
    assert.equal((await call('/api/missing')).status,404)
    assert.equal((await call('/api/runs','POST',{quizId:'fussball',difficulty:'unbekannt'})).status,400)
    assert.equal((await call('/api/runs','POST',{quizId:'missing'})).status,404)
    assert.equal((await call('/api/runs','POST',{quizId:'fussball'},false,{Origin:'https://other.example'})).status,403)
    let round=(await call('/api/runs','POST',{quizId:'fussball',difficulty:'leicht'})).body
    const runId=round.runId
    const original=(await readQuizzes(db)).find(q=>q.id==='fussball')
    assert.equal(round.total,original.questions.filter(q=>q.difficulty==='leicht').length)
    assert.ok(!JSON.stringify(round).includes('correctIndex'))
    assert.equal((await call(`/api/runs/${runId}/result`)).status,409)
    assert.equal((await call(`/api/runs/${runId}/next`,'POST',{questionId:round.question.id})).status,409)
    assert.equal((await call(`/api/runs/${runId}/answer`,'POST',{questionId:round.question.id,answerIndex:999})).status,400)
    const missed=[]
    let index=0
    while(!round.completed){
      assert.equal(round.question.difficulty,'leicht')
      const q=original.questions.find(q=>q.id===round.question.id)
      assert.deepEqual([...round.question.answers].sort(),[...q.answers].sort())
      const answerIndex=round.question.answers.indexOf(q.answers[q.correctIndex])
      if(index===0){
        await db.updateRound(runId,state=>{state.openedAt=Date.now()-21000})
        missed.push(q.id)
      }
      const answered=await call(`/api/runs/${runId}/answer`,'POST',{questionId:q.id,answerIndex})
      assert.equal(answered.status,200)
      assert.equal(answered.body.feedback.correct,index!==0)
      assert.ok(answered.body.feedback.explanation)
      assert.equal(answered.body.feedback.correctIndex,answerIndex)
      const replay=await call(`/api/runs/${runId}/answer`,'POST',{questionId:q.id,answerIndex:(answerIndex+1)%4})
      assert.deepEqual(replay.body.feedback,answered.body.feedback)
      round=(await call(`/api/runs/${runId}/next`,'POST',{questionId:q.id})).body
      // Retrying the same next request must not skip a question.
      assert.equal((await call(`/api/runs/${runId}/next`,'POST',{questionId:q.id})).body.current,round.current)
      index++
    }
    const summary=await call(`/api/runs/${runId}/result`)
    assert.equal(summary.body.score,round.total-1)
    assert.deepEqual(summary.body.missedIds,missed)
    const practice=await call('/api/runs','POST',{quizId:'fussball',difficulty:'leicht',sourceRunId:runId})
    assert.equal(practice.body.total,1)
    assert.equal(practice.body.question.id,missed[0])
    assert.equal(practice.body.isPractice,true)
  })
})
test('removed question-management endpoints are unavailable',async()=>{
  await fixture(async({call})=>{
    for(const method of ['GET','POST','PUT']){
      const response=await call('/api/editor/questions',method,method==='GET'?undefined:{})
      assert.equal(response.status,404)
    }
  })
})
test('shuffle preserves every item and never mutates the input',()=>{
  const input=[1,2,3,4,5]
  for(let i=0;i<20;i++) assert.deepEqual(shuffle(input).sort(),input)
  assert.deepEqual(input,[1,2,3,4,5])
})

test('simultaneous submissions and next requests cannot overwrite a verdict or skip a question',async()=>{
  await fixture(async({call})=>{
    const started=(await call('/api/runs','POST',{quizId:'fussball',difficulty:'leicht'})).body
    const path='/api/runs/'+started.runId
    const questionId=started.question.id
    const replies=await Promise.all([
      call(path+'/answer','POST',{questionId,answerIndex:0}),
      call(path+'/answer','POST',{questionId,answerIndex:1})
    ])
    assert.equal(replies[0].status,200)
    assert.equal(replies[1].status,200)
    assert.deepEqual(replies[0].body.feedback,replies[1].body.feedback)
    const next=await Promise.all([
      call(path+'/next','POST',{questionId}),
      call(path+'/next','POST',{questionId})
    ])
    assert.equal(next[0].body.current,2)
    assert.equal(next[1].body.current,2)
    assert.equal(next[0].body.question.id,next[1].body.question.id)
  })
})

test('creates full quizzes and extra questions atomically; history returns only completed summaries from MySQL',async()=>{
  await fixture(async({db,call,user})=>{
    const question={question:'Was ist 2 + 2?',answers:['Drei','Vier','Fünf','Sechs'],
      correctIndex:1,explanation:'Zwei plus zwei ergibt vier.',difficulty:'leicht'}
    assert.equal((await call('/api/history')).body.total,0)
    const bad=await call('/api/quizzes','POST',{title:'Ungültig',category:'Test',description:'Test',
      questions:[question,{...question,answers:['A','A','B','C']}]})
    assert.equal(bad.status,400)
    assert.equal((await readQuizzes(db)).length,7)
    const created=await call('/api/quizzes','POST',{title:"Eigenes Quiz ' Ω",category:'Test',description:'Ein eigenes Quiz.',questions:[question]})
    assert.equal(created.status,201)
    const id=created.body.id
    const catalogue=(await call('/api/quizzes')).body
    assert.equal(catalogue.find(q=>q.id===id).questions.length,1)
    assert.ok(!JSON.stringify(catalogue).includes('correctIndex'))
    assert.equal((await call('/api/quizzes/'+id+'/questions','POST',{questions:[]})).status,400)
    assert.equal((await call('/api/quizzes/missing/questions','POST',{questions:[question]})).status,404)
    assert.equal((await call('/api/quizzes/'+id+'/questions','POST',{questions:[question]},false,{Origin:'https://other.example'})).status,403)
    let round=(await call('/api/runs','POST',{quizId:id,difficulty:'leicht'})).body
    assert.equal((await call('/api/history')).body.total,0)
    await call('/api/runs/'+round.runId+'/answer','POST',{questionId:round.question.id,answerIndex:round.question.answers.indexOf('Vier')})
    await call('/api/runs/'+round.runId+'/next','POST',{questionId:round.question.id})
    const history=(await call('/api/history')).body
    assert.equal(history.total,1)
    assert.equal(history.items[0].score,1)
    assert.equal(history.items[0].quizTitle,"Eigenes Quiz ' Ω")
    assert.ok(!JSON.stringify(history).includes('correctIndex'))
    assert.ok(!JSON.stringify(history).includes('explanation'))
    const source=await db.getRound(round.runId)
    for(let i=0;i<20;i++){
      await db.saveRound({...source,id:'00000000-0000-0000-0000-'+String(i).padStart(12,'0'),
        completedAt:new Date(Date.UTC(2020,0,i+1)).toISOString()},user.id)
    }
    assert.equal((await call('/api/history')).body.items.length,20)
    assert.equal((await call('/api/history?page=2')).body.items.length,1)
    assert.equal((await call('/api/history?page=2')).body.total,21)
    assert.equal((await call('/api/history?page=0')).status,400)
    const added=await call('/api/quizzes/'+id+'/questions','POST',{questions:[{...question,question:'Was ist 3 + 1?'}]})
    assert.equal(added.status,201)
    assert.equal((await readQuizzes(db)).find(q=>q.id===id).questions.length,2)
    assert.equal((await db.getRound(round.runId)).questions.length,1)
  })
})

test('accounts hash passwords, protect sessions and isolate results and custom content',async()=>{
  await fixture(async({db,call,user})=>{
    const password='Test password 123!'
    const guest={Cookie:''}
    for(const path of ['/api/quizzes','/api/history']){
      assert.equal((await call(path,'GET',undefined,false,guest)).status,401)
    }
    const question={question:'Meine private Frage?',answers:['A','B','C','D'],correctIndex:1,explanation:'B ist richtig.',difficulty:'leicht'}
    const quiz=(await call('/api/quizzes','POST',{title:'Privat',category:'Test',description:'Mein Quiz',questions:[question]})).body
    const round=(await call('/api/runs','POST',{quizId:quiz.id})).body
    await call('/api/runs/'+round.runId+'/answer','POST',{questionId:round.question.id,answerIndex:0})
    await call('/api/runs/'+round.runId+'/next','POST',{questionId:round.question.id})
    assert.equal((await call('/api/history')).body.total,1)
    const second=await call('/api/auth/register','POST',{username:'second_user',password})
    assert.equal(second.status,201)
    assert.match(second.setCookie,/HttpOnly/)
    assert.match(second.setCookie,/SameSite=Strict/)
    assert.ok(!JSON.stringify(second.body).includes('password'))
    const [users]=await db.query('SELECT password_hash FROM users ORDER BY username')
    assert.equal(users.length,2)
    assert.ok(users.every(u=>u.password_hash.startsWith('scrypt$')&&!u.password_hash.includes(password)))
    assert.notEqual(users[0].password_hash,users[1].password_hash)
    const [sessions]=await db.query('SELECT token_hash FROM auth_sessions WHERE user_id=?',[second.body.user.id])
    assert.ok(sessions.every(s=>!second.setCookie.includes(s.token_hash)))
    assert.equal((await call('/api/history')).body.total,0)
    assert.ok(!(await call('/api/quizzes')).body.some(q=>q.id===quiz.id))
    for(const path of ['/api/runs/'+round.runId,'/api/runs/'+round.runId+'/result'])
      assert.equal((await call(path)).status,404)
    assert.equal((await call('/api/runs/'+round.runId+'/answer','POST',{questionId:round.question.id,answerIndex:1})).status,404)
    assert.equal((await call('/api/quizzes/'+quiz.id+'/questions','POST',{questions:[question]})).status,404)
    assert.equal((await call('/api/runs','POST',{quizId:'fussball',sourceRunId:round.runId})).status,404)
    await call('/api/quizzes/fussball/questions','POST',{questions:[question]})
    assert.equal((await call('/api/quizzes')).body.find(q=>q.id==='fussball').questions.length,11)
    assert.equal((await call('/api/auth/register','POST',{username:'SECOND_USER',password})).status,409)
    assert.equal((await call('/api/auth/login','POST',{username:'second_user',password:'WrongPassword'})).status,401)
    const logout=await call('/api/auth/logout','POST',{})
    assert.match(logout.setCookie,/Max-Age=0/)
    assert.equal((await call('/api/quizzes')).status,401)
    assert.equal((await call('/api/auth/login','POST',{username:'TEST_OWNER',password})).status,200)
    assert.equal((await call('/api/history')).body.total,1)
    assert.equal((await call('/api/quizzes')).body.find(q=>q.id==='fussball').questions.length,10)
    await db.execute('UPDATE auth_sessions SET expires_at=0 WHERE user_id=?',[user.id])
    assert.equal((await call('/api/auth/me')).body.user,null)
    assert.equal((await call('/api/history')).status,401)
  })
})

test('first account keeps legacy data and sessions survive a database reconnect',async()=>{
  const name=testName()
  let db=await openQuizDatabase({databaseName:name})
  const request={socket:{remoteAddress:'127.0.0.1'},headers:{}}
  let issuedCookie=''
  const response={setHeader(name,value){if(name==='Set-Cookie')issuedCookie=value}}
  try{
    await db.saveRound({id:'00000000-0000-0000-0000-000000000001',score:2})
    await db.execute("INSERT INTO quizzes(id,title,category,description,position) VALUES('eigen-legacy','Alt','Test','Vor Konten',99)")
    const auth=createAuth(db)
    const user=await auth.register({username:'first_user',password:'A different password 123'},request,response)
    assert.equal((await db.getRound('00000000-0000-0000-0000-000000000001',user.id)).score,2)
    const [rows]=await db.query("SELECT owner_id FROM quizzes WHERE id='eigen-legacy'")
    assert.equal(rows[0].owner_id,user.id)
    request.headers.cookie=issuedCookie.split(';')[0]
    await db.close()
    db=await openQuizDatabase({databaseName:name})
    const restored=await createAuth(db).user(request)
    assert.equal(restored.id,user.id)
    assert.equal(restored.username,'first_user')
  }finally{await cleanup(db,name)}
})
