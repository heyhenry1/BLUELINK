const assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {dtmfFrequencies}=require('../src/services/dtmf.ts');
assert.deepEqual(dtmfFrequencies('1'),[697,1209]);assert.deepEqual(dtmfFrequencies('5'),[770,1336]);assert.deepEqual(dtmfFrequencies('#'),[941,1477]);assert.deepEqual(dtmfFrequencies('*'),[941,1209]);assert.equal(dtmfFrequencies('x'),null);assert.equal(dtmfFrequencies(''),null);
const {resolveVariables,validVariableName}=require('../src/services/variables.ts');
assert.deepEqual(resolveVariables('Hi {{company}}', {company:'A & B'},true),{rendered:'Hi A &amp; B',missing:[]});assert.deepEqual(resolveVariables('{{missing}} {{missing}}',{}),{rendered:'{{missing}} {{missing}}',missing:['missing']});assert.equal(resolveVariables('{{constructor}}',{}).missing.length,1);assert.equal(validVariableName('custom_note'),true);assert.equal(validVariableName('company'),false);assert.equal(validVariableName('__proto__'),false);
const {renderTemplatePreview}=require('../src/services/campaignHelpers.ts');assert.equal(renderTemplatePreview('Hi {{greeting}}',null,{greeting:'there'}).rendered,'Hi there');
console.log('PASS: 13 DTMF mapping, custom variable validation, escaping, unresolved tokens and campaign preview checks.');
