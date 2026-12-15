const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'};
const files = new Set(['index.html','style.css','app.js','core.js']);
const args = process.argv.slice(2);
const port = Number(process.env.PORT || (args.includes('--port') && args[args.indexOf('--port')+1]) || 5173);
http.createServer((req,res)=>{
  const name = new URL(req.url,'http://localhost').pathname.slice(1) || 'index.html';
  if (!files.has(name)) return res.writeHead(404).end();
  res.setHeader('Content-Type',types[path.extname(name)]+'; charset=utf-8');
  fs.createReadStream(path.join(__dirname,name)).pipe(res);
}).listen(port,()=>console.log('Feedshift on http://localhost:'+port));
