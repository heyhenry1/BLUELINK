/* Standalone preview compiler used only when native Vite tooling is unavailable.
   All application modules are compiled from the same source. */
const fs = require('node:fs');
const path = require('node:path');
const {createRequire}=require('node:module');
const ts=require('typescript');
const tailwind=require('tailwindcss');
const root=path.resolve(__dirname,'..');
const src=path.join(root,'src');
const modules=[];const ids=new Map();
const requireCall=/\brequire\(\s*(['"])([^'"\r\n]+)\1\s*\)/g;
function resolve(from,spec){
 if(spec.endsWith('.css'))return null;
 if(spec.startsWith('.')){
  const target=path.resolve(path.dirname(from),spec);
  for(const candidate of [target,...['.ts','.tsx','.js','.cjs','.json'].map(x=>target+x),path.join(target,'index.ts'),path.join(target,'index.tsx'),path.join(target,'index.js')]){if(fs.existsSync(candidate)&&fs.statSync(candidate).isFile())return candidate;}
 }
 return createRequire(from).resolve(spec);
}
function add(file){
 if(file===null)return -1;
 if(ids.has(file))return ids.get(file);
 let id=modules.length;ids.set(file,id);modules.push(null);
 if(!path.isAbsolute(file))throw Error('Nonbrowser dependency: '+file);
 let code=fs.readFileSync(file,'utf8');
 if(file.endsWith('.json')) code='module.exports='+code+';';
 else if(file.startsWith(src+path.sep)){
  code=ts.transpileModule(code,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  // Vite's eager optional mock imports: compile only files present at build time.
  code=code.replace(/import\.meta\.glob\(\s*['"]\.\/([\w]+)\.\{js,ts\}['"]\s*,\s*\{\s*eager:\s*true\s*\}\s*\)/g,(_,stem)=>'{'+['.js','.ts'].filter(ext=>fs.existsSync(path.join(path.dirname(file),stem+ext))).map(ext=>JSON.stringify('./'+stem+ext)+':require('+JSON.stringify('./'+stem+ext)+')').join(',')+'}');
  if(code.includes('import.meta'))throw Error('Uncompiled import.meta: '+file);
 }
 // Pick the production branch of dependencies; literal requires become module IDs.
 code=code.replace(/process\.env\.NODE_ENV/g,'"production"');
 code=code.replace(requireCall,(whole,q,spec)=>{
   let dep;try{dep=resolve(file,spec);}catch(e){throw Error(path.relative(root,file)+' -> '+spec+': '+e.message)}
   return '__load('+add(dep)+')';
 });
 modules[id]=`function(module,exports,__load){\n${code}\n}`;
 return id;
}
async function main(){
 const entry=add(path.join(src,'main.tsx'));
 const tailwindRoot=path.dirname(require.resolve('tailwindcss/package.json'));
 const css=fs.readFileSync(path.join(src,'index.css'),'utf8');
 const compiler=await tailwind.compile(css,{base:src,loadStylesheet:async(id,base)=>{
  const file=id==='tailwindcss'?path.join(tailwindRoot,'index.css'):path.resolve(base,id);
  return {path:file,base:path.dirname(file),content:fs.readFileSync(file,'utf8')};
 }});
 const candidates=new Set();
 function scan(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())scan(file);else if(/\.[jt]sx?$/.test(file)){const text=fs.readFileSync(file,'utf8');for(const token of text.split(/[\s"'`<>={}]+/)){if(token&&token.length<200)candidates.add(token.replace(/^[,;]+|[,;]+$/g,''));}
 // Also collect arbitrary utilities containing commas/equality or template punctuation.
 for(const m of text.matchAll(/(?:[\w-]+:)*[\w-]+-\[[^\]\r\n]+\](?:\/[\d.]+)?/g))candidates.add(m[0]);
 }}}
 scan(src);const builtCss=compiler.build([...candidates]);
 const js=`(function(){const factories=[${modules.join(',\n')}];const cache={};function __load(id){if(id===-1)return {};if(cache[id])return cache[id].exports;const module={exports:{}};cache[id]=module;factories[id](module,module.exports,__load);return module.exports;}__load(${entry});})();`;
 const html='<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StudioPhone R32 Clean</title><style>'+builtCss.replace(/<\/style/gi,'<\\/style')+'</style></head><body><div id="root"></div><script>'+js.replace(/<\/script/gi,'<\\/script')+'</script></body></html>';
 const out=path.join(root,'dist-standalone','StudioPhone32.html');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,html);console.log('Built',modules.length,'modules;',builtCss.length,'CSS bytes;',html.length,'HTML characters:',out);
}
main().catch(e=>{console.error(e);process.exit(1)});
