'use strict';
const http = require('node:http');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createEngine} = require('./engine.cjs');

const script = '/upload/extension/poolbuy/catalog/view/javascript/sourcing.js';
const assets = new Map([
  ['/', ['text/html',readFileSync(join(__dirname,'../sourcing.html'))]],
  [script,['text/javascript',readFileSync(join(__dirname,'../../..',script))]]
]);

function createServer(engine=createEngine()) {
  return http.createServer({requestTimeout:10000,headersTimeout:8000},async (req,res)=>{
    const {origin,host} = req.headers;
    const local = ['127.0.0.1','localhost'];
    const port = req.socket.localPort;
    const reply = (code,value) => {
      res.writeHead(code,{'Content-Type':'application/json'});
      res.end(JSON.stringify(value));
    };
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    if (!local.some(name=>host === name+':'+port)) return reply(403,{error:'host'});
    if (origin) {
      const allowed = local.flatMap(name=>['http://'+name,'http://'+name+':3000','http://'+name+':8309','http://'+name+':'+port]);
      if (!allowed.includes(origin)) return reply(403,{error:'origin'});
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
    }
    if (req.method === 'GET' && assets.has(req.url)) {
      const [type,bytes] = assets.get(req.url);
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});
      return res.end(bytes);
    }
    if (req.method === 'GET' && req.url === '/metrics') return reply(200,engine.metrics());
    if (req.url !== '/review') return reply(404,{error:'route'});
    if (req.method === 'OPTIONS') {
      res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'});
      return res.end();
    }
    if (req.method !== 'POST') return reply(405,{error:'method'});
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(415,{error:'json_only'});
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) return reply(413,{error:'too_large'});
        chunks.push(chunk);
      }
      const result = await engine.run(JSON.parse(Buffer.concat(chunks).toString()));
      reply(200,result);
    } catch (error) {
      if (error.status === 429) {
        res.setHeader('Retry-After','5');
        return reply(429,{error:'busy'});
      }
      reply(400,{error:'invalid_review'});
    }
  });
}
if (require.main === module) createServer().listen(8012,'127.0.0.1',()=>{
  console.log('PoolBuy sourcing lab at http://127.0.0.1:8012/');
});
module.exports = {createServer};
