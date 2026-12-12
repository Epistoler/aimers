// Shared AIMERS gateway. Pure ranking and estimation use no external inference.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const number=(x,d=0)=>Number.isFinite(Number(x))?Number(x):d;
const db=r=>{if(r.error)throw Error("Gateway database operation failed: "+r.error.code);return r.data};
const stop=(message,status=400)=>Object.assign(Error(message),{status});
export const BASE={groq:"https://api.groq.com/openai/v1",openrouter:"https://openrouter.ai/api/v1"};
export function familyOf(p){
 if(!p||p.kind!=="openai")return null;
 const base=String(p.base||"").replace(/\/$/,"");
 if(base===BASE.groq)return "groq";if(base===BASE.openrouter)return "openrouter";
 if(/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[0-9a-f]{32}\/ai\/v1$/.test(base))return "cloudflare";
 return null;
}
export function eligibleName(family,model){
 return typeof model==="string"&&model.length<=250&&/^[\w@./:-]+$/.test(model)&&(
 family==="openrouter"?model.endsWith(":free")&&model!=="openrouter/free":
 family==="cloudflare"?model.startsWith("@cf/")||model.startsWith("@hf/"):
 family==="groq"?true:false);
}
export function estimate(kind,prompt,meta={}){
 const defaults={doubt:32,magic:52,exam:46,mark:48,generate:48,verify:68,revision:67,author:86,plan:82,review:76,chapter_lesson:86,chapter_plan:82,chapter_review:76,test:15};
 // Inspect the actual user request, never the giant appended tool contract.
 const q=String(meta.request??"").slice(0,4000), lower=q.toLowerCase();
 let raw=defaults[kind]??50;
 const reasons=["task baseline "+raw];
 if(/\b(prove|derive|justify|critique|evaluate|compare|analyse|analyze|why|reasoning|multi.step)\b/i.test(q)){raw+=15;reasons.push("reasoning signal")}
 if(/\b(simulation|simulate|reorganis\w*|reorganiz\w*|entire|design|construct|proof)\b/i.test(q)){raw+=15;reasons.push("creation/structure signal")}
 if(/\d.*(?:[+×÷=]|calculate)|\b(numerical|quadratic|trigonometry|solve|equation|circuit)\b/i.test(q)){raw+=12;reasons.push("mathematical signal")}
 if(/\b(define|name|identify|what is|meaning of)\b/i.test(q)&&!/\b(why|derive|compare|justify|prove|calculate)\b/i.test(q)){raw-=12;reasons.push("recall signal")}
 if(q.length>500){raw+=8;reasons.push("long request")}
 if(meta.marks>=5){raw+=10;reasons.push("extended exam answer")}
 const coverage=clamp(number(meta.context,0),0,1);
 // Source quality is an estimate; mere prompt length cannot make a hard problem easy.
 const discount=Math.round(Math.min(24,raw*.30*coverage));
 if(discount)reasons.push("relevant context -"+discount);
 const tool=meta.solved===true?12:0;if(tool)reasons.push("verified deterministic solution -12");
 const floor={author:60,plan:60,review:50,chapter_lesson:60,chapter_plan:60,chapter_review:50,revision:40,verify:42,mark:30,generate:30,magic:25,exam:25}[kind]??10;
 const score=clamp(Math.round(Math.max(floor,raw-discount-tool)),0,100);
 const level=score<=25?1:score<=50?2:score<=75?3:4;
 // Bound the reservation by bytes, a conservative upper estimate for common text tokenizers,
 // including extra framing overhead. Output is actually capped in the API request.
 const input=new TextEncoder().encode(String(prompt)).length+256;
 const output={author:8192,plan:8192,revision:4096,review:4096,chapter_lesson:4096,chapter_plan:3072,chapter_review:1024,generate:4096,magic:2400,exam:2200,doubt:1600,verify:1600,mark:700,test:32}[kind]??2048;
 const structured=meta.structured===true||["mark","generate","verify","revision","author","plan","review","chapter_lesson","chapter_plan","chapter_review"].includes(kind);
 return {kind,score,level,input,output,structured,reasons};
}
export function rank(models,pools,usage,task,opts={}){
 const ranked=[],skipped=[];
 for(const m of models){
  const pool=pools.find(p=>p.family===m.family),u=usage.models?.find(x=>x.model_id===m.id),g=usage.pools?.find(x=>x.family===m.family);
  const out=Math.min(task.output,m.output_tokens);
  let reason="";
  if(!m.approved||!pool?.approved||!m.active||!m.secret||!eligibleName(m.family,m.model))reason="not approved/connected";
  else if(opts.student&&!(m.student_allowed&&pool.student_allowed))reason="student eligibility not approved";
  else if(opts.only&&m.id!==opts.only)reason="another model was selected";
  else if(task.structured&&!m.structured)reason="structured output not qualified";
  else if(task.input+out>m.context_tokens||out<task.output)reason="context/output too small";
  else if(m.level<task.level)reason="below required level";
  else if(m.family==="cloudflare"&&(!Number(m.neuron_input)||!Number(m.neuron_output)||!pool.units_daily))reason="neuron rates missing";
  else if(u?.cooldown&&Date.parse(u.cooldown)>Date.now())reason="model cooldown";
  else if(number(u?.calls)>=m.rpd||number(g?.calls)>=pool.rpd||number(u?.tokens)+task.input+out>m.tpd||number(g?.tokens)+task.input+out>pool.tpd)reason="daily budget";
  if(reason){skipped.push({model:m.model,family:m.family,reason});continue}
  const stats=usage.tasks?.find(x=>x.model_id===m.id&&x.task===task.kind);
  // Beta-smoothed historical measurements, not self-reported model confidence.
  const reviewed=number(stats?.reviewed),correct=number(stats?.correct);
  const quality=reviewed>=5?(correct+2)/(reviewed+4):.70;
  if(reviewed>=5&&quality<.55){skipped.push({model:m.model,family:m.family,reason:"low verified task accuracy"});continue}
  const reliability=(number(stats?.valid)+3)/(number(stats?.attempts)+4);
  const available=clamp(Math.min(1-number(u?.calls)/m.rpd,1-number(g?.calls)/pool.rpd,1-number(u?.tokens)/m.tpd,1-number(g?.tokens)/pool.tpd),0,1);
  const fit=1/(1+Math.max(0,m.level-task.level)*.65);
  const speed=stats?.latency?clamp(1-number(stats.latency)/60000,0,1):.5;
  const score=Math.round(10000*(.40*quality+.25*fit+.20*available+.10*reliability+.05*speed))/100;
  ranked.push({...m,score,out,quality,reviewed,available,reliability});
 }
 ranked.sort((a,b)=>b.score-a.score||a.level-b.level||a.id.localeCompare(b.id));
 return {ranked,skipped};
}
export async function registry(sv,withSecrets=false){
 const [mr,pr,cr,ur]=await Promise.all([sv.from("ai_gateway_models").select("*"),sv.from("ai_gateway_pools").select("*"),sv.from("ai_providers").select(withSecrets?"id,name,kind,model,base,active,secret":"id,name,kind,model,base,active"),sv.rpc("ai_gateway_usage")]);
 const connections=db(cr),models=db(mr).map(m=>{const p=connections.find(x=>x.id===m.connection_id);return {...m,name:p?.name,base:p?.base,secret:withSecrets?p?.secret:undefined,active:!!p?.active&&familyOf(p)===m.family}});
 return {models,pools:db(pr),connections,usage:db(ur)};
}
function safeJSON(raw){
 const s=String(raw).trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"");return JSON.parse(s);
}
export function validate(kind,text,meta={}){
 if(typeof text!=="string"||!text.trim()||text.length>200000)throw Error("empty or oversized output");
 if(!meta.structured&&!["mark","generate","verify","revision","author","plan","review","chapter_lesson","chapter_plan","chapter_review"].includes(kind))return text;
 const v=safeJSON(text),E=globalThis.AimersLessonEngine,C=globalThis.AimersChatContract;
 if(kind==="mark"&&(!Number.isInteger(v?.marks)||v.marks<0||v.marks>number(meta.marks,5)||typeof v.right!=="string"||typeof v.missing!=="string"||typeof v.confidence!=="number"||v.confidence<0||v.confidence>1))throw Error("invalid marks structure");
 if(kind==="generate"&&(!Array.isArray(v)||!v.length||!v.every(q=>q&&typeof q.q==="string"&&typeof q.type==="string")))throw Error("invalid questions");
 if(kind==="verify"&&(!["Looks sound","Needs correction","Cannot verify"].includes(v?.verdict)||!Array.isArray(v.issues)))throw Error("invalid review");
 if(kind==="author"&&(!E||E.validate(v).length))throw Error("invalid lesson");
 if(kind==="revision"){if(!C||typeof v?.text!=="string"||!Array.isArray(v.operations))throw Error("invalid revision");if(v.operations.length&&meta.lesson)C.applyEdit(meta.lesson,v.operations)}
 if(["doubt","magic","exam"].includes(kind)){if(typeof v?.text!=="string"||!v.text.trim()||!Array.isArray(v.visuals)||v.visuals.length>3)throw Error("invalid tutor format");if(v.visuals.some(x=>typeof x.title!=="string"||E.validateWidget(x.component).length))throw Error("invalid visual")}
 if(meta.validator)meta.validator(v);
 return JSON.stringify(v);
}
const cooldown=(status,retry)=>status===429?Math.max(60,Math.min(86400,number(retry,60))):status===401||status===403?86400:status>=500||status===0?120:status===404?3600:0;
function resetSeconds(v){if(!v)return 0;const n=Number(v);if(Number.isFinite(n))return Math.max(0,n);let total=0;for(const m of String(v).matchAll(/(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)/g))total+=Number(m[1])*({ms:.001,s:1,m:60,h:3600,d:86400}[m[2]]);return Math.min(86400,Math.ceil(total))}
function retrySeconds(v){if(!v)return 0;const n=Number(v);if(Number.isFinite(n))return Math.max(0,n);const date=Date.parse(v);return Number.isFinite(date)?Math.max(0,Math.ceil((date-Date.now())/1000)):0}
function headers(r){const h={};for(const k of ["retry-after","x-ratelimit-limit-requests","x-ratelimit-remaining-requests","x-ratelimit-reset-requests","x-ratelimit-limit-tokens","x-ratelimit-remaining-tokens","x-ratelimit-reset-tokens"]){const v=r.headers.get(k);if(v)h[k]=v.slice(0,100)}return h}
async function invoke(m,prompt,out,task){
 const body={model:m.model,messages:[{role:"user",content:prompt}],max_tokens:out};
 if(m.family==="openrouter"){
  // Explicit free variant only; no BYOK, paid-model fallback or data-training route.
  body.provider={allow_fallbacks:false,data_collection:"deny",zdr:true,max_price:{prompt:0,completion:0}};
 }
 const r=await fetch(m.base.replace(/\/$/,"")+"/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+m.secret,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(25000),redirect:"error"});
 const h=headers(r);
 if(!r.ok)throw Object.assign(Error("Provider HTTP "+r.status),{http:r.status,quota:h});
 const j=await r.json(),choice=j?.choices?.[0];
 if(!choice||choice.finish_reason==="length")throw Object.assign(Error("incomplete output"),{invalid:true,quota:h});
 return {text:choice.message?.content,usage:j.usage||{},quota:h};
}
async function event(sv,task,decision){await sv.from("ai_gateway_events").insert({task:task.kind,complexity:task.score,required_level:task.level,decision})}
export async function run(sv,kind,prompt,meta={}){
 const task=estimate(kind,prompt,meta),r=await registry(sv,true),opts={student:meta.student!==false,only:meta.only};
 const {ranked,skipped}=rank(r.models,r.pools,r.usage,task,opts);
 const decisions=[...skipped],started=Date.now(),max=meta.only?1:3;
 let calls=0;
 for(const m of ranked){
  if(calls>=max||Date.now()-started>65000)break;
  const reserve=db(await sv.rpc("ai_gateway_reserve",{p_model:m.id,p_task:kind,p_level:task.level,p_complexity:task.score,p_rank:m.score,p_input:task.input,p_output:m.out,p_student:opts.student}));
  if(!reserve?.ok){decisions.push({model:m.model,family:m.family,reason:reserve?.reason||"reservation refused"});continue}
  calls++;const t=Date.now(),id=reserve.id;let result,valid,err;
  try{result=await invoke(m,prompt,m.out,task);valid=validate(kind,result.text,{...meta,structured:task.structured})}catch(e){err=e}
  const http=err?.http??(err&&!result&&!err.invalid?0:200);
  const status=!err?"valid":http===429?"rate_limit":[401,403].includes(http)?"auth_error":http===0||http===404||http>=500?"unavailable":"invalid";
  const quota=result?.quota||err?.quota||{};let secs=cooldown(http,retrySeconds(quota["retry-after"])||60);
  if(quota["x-ratelimit-remaining-requests"]==="0")secs=Math.max(secs,resetSeconds(quota["x-ratelimit-reset-requests"])||60);
  if(quota["x-ratelimit-remaining-tokens"]==="0")secs=Math.max(secs,resetSeconds(quota["x-ratelimit-reset-tokens"])||60);
  // Failed/unknown requests retain full reservations. Actual reported usage is telemetry only.
  const patch={status,latency_ms:Date.now()-t,quota_headers:quota,cooldown_until:secs?new Date(Date.now()+secs*1000).toISOString():null,actual_input:Number.isInteger(result?.usage?.prompt_tokens)&&result.usage.prompt_tokens>=0?result.usage.prompt_tokens:null,actual_output:Number.isInteger(result?.usage?.completion_tokens)&&result.usage.completion_tokens>=0?result.usage.completion_tokens:null};
  db(await sv.from("ai_gateway_attempts").update(patch).eq("id",id));
  decisions.push({model:m.model,family:m.family,rank:m.score,attempt:id,reason:status});
  if(!err){await event(sv,task,{signals:task.reasons,ranked:ranked.map(x=>({model:x.model,family:x.family,score:x.score})),decisions,selected:m.model});return {text:valid,provider:m.family+" / "+m.model,level:task.level,attempt:id}}
 }
 await event(sv,task,{signals:task.reasons,ranked:ranked.map(x=>({model:x.model,family:x.family,score:x.score})),decisions,selected:null});
 throw stop(calls?"No qualified model returned a usable answer within the free budget. Try later.":"No approved model has sufficient intelligence and free capacity. Check Intelligence Centre.",429);
}
export async function discover(p){
 const family=familyOf(p);if(!family||!p.secret)throw stop("Use a supported Groq, OpenRouter or Cloudflare connection.");
 let url=p.base.replace(/\/$/,"")+"/models";
 if(family==="cloudflare")url=p.base.replace(/\/v1\/?$/,"")+"/models/search?task=Text%20Generation&per_page=100";
 const r=await fetch(url,{headers:{Authorization:"Bearer "+p.secret},signal:AbortSignal.timeout(12000),redirect:"error"});
 if(!r.ok)throw stop("Model discovery returned HTTP "+r.status,502);
 const j=await r.json(),a=family==="cloudflare"?(Array.isArray(j.result)?j.result:j.result?.models||[]):j.data||[];
 return a.filter(x=>eligibleName(family,family==="cloudflare"?x.name:x.id)&& (family!=="openrouter"||(Number(x.pricing?.prompt)===0&&Number(x.pricing?.completion)===0&&(!x.architecture?.output_modalities||x.architecture.output_modalities.includes("text"))))).map(x=>({model:family==="cloudflare"?x.name:x.id,context:x.context_length||x.context_window||null,description:String(x.description||"").slice(0,120)})).slice(0,250);
}
export async function dashboard(sv){
 const r=await registry(sv,false),[a,e,v]=await Promise.all([sv.from("ai_gateway_attempts").select("id,model_id,model,family,task,status,complexity,required_level,rank_score,input_reserved,output_reserved,units_reserved,actual_input,actual_output,latency_ms,cooldown_until,quota_headers,created_at").order("created_at",{ascending:false}).limit(80),sv.from("ai_gateway_events").select("*").order("created_at",{ascending:false}).limit(40),sv.from("ai_gateway_reviews").select("*").order("reviewed_at",{ascending:false}).limit(500)]);
 return {...r,attempts:db(a),events:db(e),reviews:db(v)};
}
export function modelDefaults(family,model){
 const level=/120b|70b|72b|reason|thinking|deepseek.*r1/i.test(model)?3:/20b|27b|32b|30b|24b/i.test(model)?2:1;
 return {level,context_tokens:32768,output_tokens:8192,rpm:5,rpd:50,tpm:10000,tpd:100000,neuron_input:0,neuron_output:0,structured:true,approved:false,student_allowed:false};
}
export function validatePool(b){
 if(!["groq","openrouter","cloudflare"].includes(b.family))throw stop("Unknown pool.");
 const ints=(k,min,max)=>{const x=Number(b[k]);if(!Number.isSafeInteger(x)||x<min||x>max)throw stop("Invalid "+k);return x};
 const row={family:b.family,approved:b.approved===true,student_allowed:b.student_allowed===true,rpm:ints("rpm",1,b.family==="openrouter"?20:10000),rpd:ints("rpd",1,b.family==="openrouter"?50:100000),tpm:ints("tpm",1,1000000000),tpd:ints("tpd",1,10000000000),units_daily:b.family==="cloudflare"?ints("units_daily",1,10000):0,updated_at:new Date().toISOString()};
 return row;
}
export function validateModel(b,p){
 const family=familyOf(p);if(!eligibleName(family,b.model))throw stop("Select a specific eligible model. OpenRouter must end in :free.");
 const ints=(k,min,max)=>{const x=Number(b[k]);if(!Number.isSafeInteger(x)||x<min||x>max)throw stop("Invalid "+k);return x};
 const rates=k=>{const x=Number(b[k]||0);if(!Number.isFinite(x)||x<0||x>10000000)throw stop("Invalid "+k);return x};
 const row={connection_id:p.id,family,model:b.model,level:ints("level",1,4),context_tokens:ints("context_tokens",2048,2000000),output_tokens:ints("output_tokens",256,32768),rpm:ints("rpm",1,10000),rpd:ints("rpd",1,100000),tpm:ints("tpm",1,1000000000),tpd:ints("tpd",1,10000000000),neuron_input:rates("neuron_input"),neuron_output:rates("neuron_output"),structured:b.structured===true,approved:b.approved===true,student_allowed:b.student_allowed===true,updated_at:new Date().toISOString()};
 if(row.approved&&family==="cloudflare"&&(!row.neuron_input||!row.neuron_output))throw stop("Enter verified Cloudflare neuron prices before enabling.");
 return row;
}
