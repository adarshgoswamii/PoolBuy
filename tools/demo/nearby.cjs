const {request}=require('playwright')
const assert=require('node:assert/strict')

module.exports=async function verifyNearby(origin){
 const path=origin+'/index.php?route=extension/poolbuy/nearby&language=en-gb'
 const group={zone:'IN-226',item:'Tata',period:'now'}
 const url=path+'&'+new URLSearchParams(group)
 const clients=[]
 try {
  for(let n=1;n<=5;n++){
   const client=await request.newContext()
   clients.push(client)
   const html=await (await client.get(url)).text()
   const nonce=html.match(/name="nonce" value="([a-f0-9]{64})"/)?.[1]
   assert.ok(nonce,'Missing registration form: '+html.replace(/<[^>]*>/g,' ').trim().slice(0,180))
   const form={...group,nonce,action:'join'}
   if(n===1)assert.match(await (await client.post(path,{form:{...form,nonce:'invalid'}})).text(),/Session expired/)
   const result=await (await client.post(path,{form})).text()
   assert.match(result,/Interest saved/)
   if(n<3)assert.match(result,/Fewer than 3 registrations/)
   else assert.ok(result.includes(n+' registrations'))
   if(n===5){
    const repeat=await (await client.post(path,{form})).text()
    assert.match(repeat,/5 registrations/)
    assert.match(repeat,/Draft a group quote/)
    const left=await (await client.post(path,{form:{...form,action:'leave'}})).text()
    assert.match(left,/4 registrations/)
    assert.doesNotMatch(left,/Draft a group quote/)
   }
  }
  console.log('Verified shared demand, privacy threshold, duplicate join, group unlock and withdrawal')
 } finally {await Promise.all(clients.map(c=>c.dispose()))}
}
