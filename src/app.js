(function(){
'use strict';
/* ============ 数据与状态 ============ */
var WORDS=DATA.words, PUNCT=DATA.punct, DAILY=DATA.daily, PIPE=DATA.pipeline, CHARS=DATA.chars, STG=DATA.stages;
var KEY='writer_v1';
var prog;
try{ prog=JSON.parse(localStorage.getItem(KEY))||{}; }catch(e){ prog={}; }
prog.days=prog.days||{}; prog.sentences=prog.sentences||[]; prog.works=prog.works||[]; prog.moveSents=prog.moveSents||[];
prog.vault=prog.vault||[]; prog.vaultUsed=prog.vaultUsed||{};
prog.punct=prog.punct||{done:0,best:0}; prog.listen=prog.listen||{done:0,best:0};
prog.diag=prog.diag||null; prog.stars=prog.stars||0;
function save(){ try{ localStorage.setItem(KEY,JSON.stringify(prog)); }catch(e){} }

/* ============ 工具 ============ */
function $(s,el){ return (el||document).querySelector(s); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
function shuffle(a){ a=a.slice(); for(var i=a.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=a[i];a[i]=a[j];a[j]=t; } return a; }
function sample(a,n){ return shuffle(a).slice(0,n); }
function pad2(n){ return ('0'+n).slice(-2); }
function todayStr(){ var d=new Date(); return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate()); }
function dateOff(ds,n){ var p=ds.split('-'); var d=new Date(+p[0],+p[1]-1,+p[2]); d.setDate(d.getDate()+n); return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate()); }
function markToday(){ prog.days[todayStr()]=(prog.days[todayStr()]||0)+1; save(); }
function streak(){ var n=0,d=new Date();
  if(!prog.days[todayStr()]) d.setDate(d.getDate()-1);
  for(var g=0;g<400;g++){ var ds=d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());
    if(!prog.days[ds]) break;
    n++; d.setDate(d.getDate()-1); }
  return n; }
function addStars(n){ prog.stars+=n; save(); }
function byWord(w){ for(var i=0;i<WORDS.words.length;i++) if(WORDS.words[i].w===w) return WORDS.words[i]; return null; }
function wordGloss(w){ var x=byWord(w); return x?x.gloss:''; }

/* 拼音声调工具 */
var TONED={'ā':['a',1],'á':['a',2],'ǎ':['a',3],'à':['a',4],'ē':['e',1],'é':['e',2],'ě':['e',3],'è':['e',4],'ī':['i',1],'í':['i',2],'ǐ':['i',3],'ì':['i',4],'ō':['o',1],'ó':['o',2],'ǒ':['o',3],'ò':['o',4],'ū':['u',1],'ú':['u',2],'ǔ':['u',3],'ù':['u',4],'ǖ':['v',1],'ǘ':['v',2],'ǚ':['v',3],'ǜ':['v',4]};
function deTone(py){ var out='',tone=0;
  for(var i=0;i<py.length;i++){ var c=py.charAt(i);
    if(TONED[c]){ out+=TONED[c][0]; tone=TONED[c][1]; } else out+=c; }
  return {p:out.replace(/ü/g,'v'),t:tone}; }
var MARKS={'a':['ā','á','ǎ','à'],'o':['ō','ó','ǒ','ò'],'e':['ē','é','ě','è'],'i':['ī','í','ǐ','ì'],'u':['ū','ú','ǔ','ù'],'v':['ǖ','ǘ','ǚ','ǜ']};
function retone(p,t){ if(!t) return p;
  var idx=-1;
  if(p.indexOf('a')>=0) idx=p.indexOf('a');
  else if(p.indexOf('o')>=0) idx=p.indexOf('o');
  else if(p.indexOf('e')>=0) idx=p.indexOf('e');
  else if(p.indexOf('iu')>=0) idx=p.indexOf('iu')+1;
  else if(p.indexOf('ui')>=0) idx=p.indexOf('ui');
  else if(p.indexOf('i')>=0) idx=p.indexOf('i');
  else if(p.indexOf('u')>=0) idx=p.indexOf('u');
  else if(p.indexOf('v')>=0) idx=p.indexOf('v');
  if(idx<0) return p;
  return p.slice(0,idx)+MARKS[p.charAt(idx)][t-1]+p.slice(idx+1); }
var INIS=['zh','ch','sh','b','p','m','f','d','t','n','l','g','k','h','j','q','x','r','z','c','s','y','w'];
var NASSWAP={an:'ang',ang:'an',en:'eng',eng:'en',in:'ing',ing:'in'};
function nasalPartner(plain){
  var ini='',i;
  for(i=0;i<INIS.length;i++){ if(plain.indexOf(INIS[i])===0){ ini=INIS[i]; break; } }
  var fin=plain.slice(ini.length);
  if(!NASSWAP[fin]) return null;
  return ini+NASSWAP[fin]; }
function wordPartner(w){ var x=byWord(w); if(!x) return null;
  var pp=nasalPartner(deTone(x.py).p); if(!pp) return null;
  for(var i=0;i<WORDS.words.length;i++){ var y=WORDS.words[i];
    if(deTone(y.py).p===pp&&y.ini===x.ini&&y.tone===x.tone) return y.w; }
  return null; }

/* ============ 音频 ============ */
var curAudio=null, SEQTO=null;
var TOASTT=null;
function toast(msg){
  var el=document.getElementById('toast');
  if(!el){ el=document.createElement('div'); el.id='toast'; document.body.appendChild(el); }
  el.textContent=msg; el.className='show';
  if(TOASTT) clearTimeout(TOASTT);
  TOASTT=setTimeout(function(){ el.className=''; },2600); }
function speakCN(text){
  if(!('speechSynthesis' in window)){ toast('这台设备不能朗读，跟着文字读一读吧'); return; }
  try{ var u=new SpeechSynthesisUtterance(text); u.lang='zh-CN'; u.rate=.7;
    window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); }catch(e){ toast('这台设备不能朗读，跟着文字读一读吧'); } }
function stopAudio(){ if(SEQTO){ clearTimeout(SEQTO); SEQTO=null; }
  if(curAudio){ try{ curAudio.pause(); }catch(e){} curAudio=null; }
  if('speechSynthesis' in window){ try{ window.speechSynthesis.cancel(); }catch(e){} } }
/* 离开页面时掐灭一切后台收音/计时（不触发任何渲染回调） */
function killTransient(){
  if(SPK.on){ SPK.on=false; SPK.live=null; SPK.done=null;
    try{ SPK.r.stop(); }catch(e){} }
  if(typeof REC!=='undefined'&&REC.active){ try{ if(REC.mr&&REC.mr.state!=='inactive') REC.mr.stop(); }catch(e){} REC.active=false; }
  if(WP.timerId){ clearInterval(WP.timerId); WP.timerId=null; } }
function playWord(w,cb,slow){
  stopAudio();
  var src=AUDIO['w:'+w];
  if(src&&typeof Audio!=='undefined'){
    curAudio=new Audio(src);
    if(slow){ try{ curAudio.playbackRate=.72; }catch(e){} }
    try{ var pr=curAudio.play(); if(pr&&pr.catch) pr.catch(function(){ speakCN(w); }); }catch(e){ speakCN(w); }
    if(cb) curAudio.onended=cb;
  } else { speakCN(w); if(cb) setTimeout(cb,1200); } }
function playSeq(list,gap){
  stopAudio(); var i=0;
  function nx(){ if(i>=list.length) return; var w=list[i]; i++;
    playWord(w,function(){ SEQTO=setTimeout(nx,gap||650); }); }
  nx(); }

/* ============ 招式句：每轮末尾「用这招写一句」，累计进作品集 ============ */
var MOVES={
 senses:{nm:'五感',tip:'用两把以上的钥匙（看/听/闻/摸/想），写一句你身边的东西。'},
 rhetoric:{nm:'修辞',tip:'用比喻、拟人或夸张写一句，让画面一下子亮起来。'},
 words:{nm:'词语变装',tip:'把一个普通词换成更有味道的词，写一句。'},
 detail:{nm:'详略',tip:'把关键时刻的一个小动作写详细，写一句。'},
 punct:{nm:'标点',tip:'写一句话，中间画面换了就用句号。'}
};
function moveBox(kind){
  var m=MOVES[kind]||{nm:kind,tip:'用这招写一句'};
  return '<div class="panel"><h3>✍️ 用这招写一句 <span class="gl" style="font-weight:400">（30 秒）</span></h3>'
    +'<div class="gl">'+esc(m.tip)+'</div>'
    +'<textarea class="ta" id="mv-text" rows="2" placeholder="写一句就行，不用长…" style="min-height:70px;margin-top:6px"></textarea>'
    +'<div class="btnrow"><button class="btn green big" data-act="mv-save" data-k="'+kind+'">💾 收进招式句</button></div>'
    +'<div id="mv-msg"></div></div>';
}
function moveSave(kind){
  var ta=document.getElementById('mv-text');
  var t=String((ta&&ta.value)||'').trim();
  if(t.length<4){ alert('先写一句再收呀（4 个字以上）'); return; }
  var m=MOVES[kind]||{nm:kind};
  prog.moveSents=prog.moveSents||[];
  prog.moveSents.unshift({id:'mv'+Date.now()+'_'+prog.moveSents.length,d:todayStr(),kind:kind,nm:m.nm,text:t});
  save();
  var msg=document.getElementById('mv-msg');
  if(msg&&msg!==ta) msg.innerHTML='<div class="fdb ok">✅ 已收进作品集「招式句」！共 '+prog.moveSents.length+' 句。</div>';
  if(ta&&ta!==msg) ta.value='';
}

/* ============ 视图骨架 ============ */
var app, NAV=[];
function show(html){ app.innerHTML=html; try{ window.scrollTo(0,0); }catch(e){} }
function topbar(title,right,noBack){
  return '<div class="topbar">'
    +(noBack?'':'<button class="tb-back" data-act="back">‹</button>')
    +'<div class="tb-title">'+title+'</div><div class="tb-right">'+(right||'')+'</div></div>'; }
function nav(k,arg){
  if(STAGEMOD[k]&&!stageUnlocked(STAGEMOD[k])){
    alert(STAGEMOD[k]===2?'先通过「写话流水线」的毕业考——完成一篇看图写话，升入高手阶后开放！':'先在「修改工作台」把一篇短文改出三稿，升入专家阶后开放！');
    return; }
  killTransient();
  NAV.push(viewNow); stopAudio(); renderMain(k,arg); }
var viewNow={k:'home'};
function renderMain(k,arg){
  viewNow={k:k};
  if(k==='home') renderHome();
  else if(k==='pinyin') renderPinyinMenu();
  else if(k==='punct') renderPunctIntro();
  else if(k==='daily') renderDaily();
  else if(k==='pipe') WP.scene?renderPipeStep():renderPipeHome();
  else if(k==='vault') renderVault();
  else if(k==='dict') renderDictHome();
  else if(k==='copybook') renderCopybook();
  else if(k==='dice') renderDiceHome();
  else if(k==='contrast') renderContrast();
  else if(k==='o2w') renderOW();
  else if(k==='craft-title') renderCraft('title');
  else if(k==='craft-open') renderCraft('open');
  else if(k==='craft-end') renderCraft('end');
  else if(k==='craft-cond') renderCraft('cond');
  else if(k==='craft-imagine') renderCraft('imagine');
  else if(k==='diary'){ DIA.e=DIA.e||''; renderDiary(); }
  else if(k==='plan'){ if(!PLAN.i&&!PLAN.vals[0]) renderPlan(); else renderPlan(); }
  else if(k==='frame') renderFrameHome();
  else if(k==='detail'){ DT.i=0; DT.ans=false; DT.right=0; renderDetail(); }
  else if(k==='check') renderCheck();
  else if(k==='senses') renderSensesHome();
  else if(k==='buddy') renderBuddy();
  else if(k==='works') renderWorks();
  else if(k==='syn') renderSynMenu();
  else if(k==='rhet') startRh();
  else if(k==='rev') renderRevHome();
  else if(k==='steal') renderStealHome();
  else if(k==='moment') renderMomentHome();
  else if(k==='letter'){ LT.wk=null; renderLetter(); }
  else if(k==='review') renderReview();
  else if(k==='opinion') renderOpinion(); }
function back(){ killTransient(); stopAudio(); var p=NAV.pop(); viewNow=p||{k:'home'};
  if(p) renderMain(p.k); else renderHome(); }
function home(){ killTransient(); stopAudio(); NAV=[]; viewNow={k:'home'}; renderHome(); }

/* ============ 36计工坊 A/B/C：标题 · 开头 · 结尾 ============ */
var CRAFT={
 title:{nm:'标题工坊',ico:'🏷️',ds:'7 招拟题：让人第一眼就想点开',items:[
  {id:'t1',nm:'① 比喻拟题',why:'把题目变成比喻，画面感立刻出来。',before:'《我的妈妈》',after:'《我的妈妈——家的守护神》',
   ex:['《我的爸爸——沉默的大山》','《我的老师——人生的路灯》','《我的同桌——转角处的阳光》'],
   q:{ask:'下面哪个是比喻拟题？',opts:['《我的妈妈》','《我的妈妈——家里的太阳》'],right:1}},
  {id:'t2',nm:'② 拟人拟题',why:'把东西当成人来写，亲切又鲜活。',before:'《春天》',after:'《春姑娘来做客了》',
   ex:['《小闹钟的早晨》','《老槐树的心事》','《书包里的悄悄话》'],
   q:{ask:'下面哪个是拟人拟题？',opts:['《春天来了》','《春姑娘来做客了》'],right:1}},
  {id:'t3',nm:'③ 夸张拟题',why:'把人物的特点放大到好笑，一眼就记住。',before:'《我的同桌》',after:'《全班最会笑的人》',
   ex:['《我家的"十万个为什么"》','《一分钟能改三次主意的人》','《三步就摔一跤的弟弟》'],
   q:{ask:'下面哪个是夸张拟题？',opts:['《我的弟弟》','《我家的"十万个为什么"》'],right:1}},
  {id:'t4',nm:'④ 谐音拟题',why:'借一个同音字，既好记又好玩。',before:'《我的爸爸》',after:'《我有"爸"气》',
   ex:['《"绳"采飞扬》','《一"网"情深》','《"食"在必得》'],
   q:{ask:'下面哪个是谐音拟题？',opts:['《我的爸爸》','《我有"爸"气》'],right:1}},
  {id:'t5',nm:'⑤ 借名句拟题',why:'借一句大家熟的话，读起来有味道。',before:'《我的老师》',after:'《一支粉笔，四季春风》',
   ex:['《慢慢来，比较快》','《小小的身体，大大的能量》','《一屋不扫，扫好一屋》'],
   q:{ask:'下面哪个是借名句拟题？',opts:['《我的老师》','《一支粉笔，四季春风》'],right:1}},
  {id:'t6',nm:'⑥ 一反常态',why:'把平常事写出反转，读者就想往下看。',before:'《快乐的一天》',after:'《那一天，我哭了》',
   ex:['《我最怕的那个人，教会了我勇敢》','《一次失败的考试，救了我》','《我不想要的礼物》'],
   q:{ask:'下面哪个是"一反常态"的题目？',opts:['《快乐的一天》','《那一天，我哭了》'],right:1}},
  {id:'t7',nm:'⑦ 巧用符号',why:'问号感叹号，让题目像在跟人说话。',before:'《我的爸爸》',after:'《爸爸？爸爸！》',
   ex:['《我真的不行吗？》','《谁说我不可以！》','《明天，还在吗……》'],
   q:{ask:'下面哪个是巧用符号？',opts:['《我的爸爸》','《爸爸？爸爸！》'],right:1}}
 ]},
 open:{nm:'开头工坊',ico:'🚪',ds:'6 招开头：第一句话就把人拽进来',items:[
  {id:'o1',nm:'① 五加法',why:'天气 + 植物 + 动物 + 人 + 事，五样凑成一句开头。',
   before:'今天我去了公园。',after:'清晨的风有点凉，路边的小草挂着露珠，几只麻雀在树梢上跳，奶奶牵着我的手，我们慢慢走进公园。',
   ex:['初冬的太阳暖暖的，墙角几枝腊梅开了，一只猫蹲在花坛边，妈妈提着菜篮，我们一起去早市。','下雨了，屋檐的水滴答滴答，一只麻雀缩在窗台下，爸爸撑着伞，我们在校门口等姐姐。'],
   q:{ask:'"五加法"要凑齐哪五样？',opts:['天气、植物、动物、人、事','时间、地点、人物、起因、结果'],right:0}},
  {id:'o2',nm:'② 堆物法',why:'连着摆几样东西，最后把人请出来。',
   before:'我的奶奶很爱我。',after:'一双磨薄的布鞋，一把旧蒲扇，一罐腌好的咸菜，一个总站在路口等我的老人——那是我的奶奶。',
   ex:['一张卷了边的地图，一个水壶，一顶草帽，一双走破的运动鞋——那是爷爷的旅行包。','半截粉笔，一副老花镜，一摞改到半夜的本子——那是我们的班主任。'],
   q:{ask:'堆物法的顺序一般是？',opts:['先摆几样东西，最后引出人','先写人的名字，再摆东西'],right:0}},
  {id:'o3',nm:'③ 阳光三照法',why:'让阳光照三次，句子就有节奏了。',
   before:'早上我起床了。',after:'阳光照在窗台上，照在书桌上，照在我还没睁开的眼睛上——新的一天开始了。',
   ex:['阳光照在院子里，照在晾衣绳上，照在妈妈刚洗好的被单上，被子有一点香。','风走过操场，走过旗杆，走过我们刚写完的黑板报。'],
   q:{ask:'"阳光三照法"的诀窍是？',opts:['同一个东西重复三遍','同一个动作或景物写三次，最后落到主角'],right:1}},
  {id:'o4',nm:'④ 3+1 对比法',why:'先说三个同类，第四个才是主角，一下就突出了。',
   before:'我家的猫很特别。',after:'姐姐喜欢画画，弟弟喜欢搭积木，爸爸喜欢看球赛，而我家那只猫，喜欢趴在作业本上。',
   ex:['妈妈爱种花，爸爸爱钓鱼，我爱吃零食，只有奶奶，爱把好吃的都留给我们。','同学都在比谁跑得快，只有小宇，在终点等最后一个人。'],
   q:{ask:'"3+1 对比法"里的"1"指？',opts:['四样东西里最特别的那个主角','第四个出现的路人'],right:0}},
  {id:'o5',nm:'⑤ 并列排比法',why:'同一开头连说三句，气势就出来了。',
   before:'妈妈每天都很忙。',after:'每当我生病，妈妈守在床边；每当我考砸，妈妈陪我一起哭；每当我得奖，妈妈比我还先笑出声。',
   ex:['每当春风吹过，我想起那棵树；每当雨落下来，我想起那把伞；每当夜里亮起灯，我想起那个人。','她说，别怕；她说，慢慢来；她说，你已经很好了。'],
   q:{ask:'并列排比的句子，开头一般？',opts:['每一句都用同一个词或句式起头','每句都不一样，越乱越好'],right:0}},
  {id:'o6',nm:'⑥ 首句重复法',why:'每段都用同一句话开头，像一首歌的副歌。',
   before:'爷爷很爱我。',after:'爷爷的爱，藏在那碗面里。爷爷的爱，藏在那把伞里。爷爷的爱，藏在他每次说"路上慢点"里。',
   ex:['夏天的风，吹过院子。夏天的风，吹过晒着的被单。夏天的风，吹过我睡着的脸。','小城很慢。小城慢在早市的吆喝里。小城慢在河边的棋盘上。'],
   q:{ask:'首句重复法适合写什么？',opts:['写一个人的爱、一处地方的感觉','写一件出人意料的怪事'],right:0}}
 ]},
 end:{nm:'结尾工坊',ico:'🌅',ds:'3 招结尾：读完还想回味一下',items:[
  {id:'e1',nm:'① 诗歌画法',why:'把"我有多爱"换成看得见的样子。',
   before:'我爱我的妈妈。',after:'妈妈是清晨那碗热粥，是雨天书包里突然多出来的那把伞，是我考砸时那句"没事，我们再来"。',
   ex:['爱是奶奶塞进书包的那颗糖，溶化在我没注意的下午。','爸爸的爱不响，像家门口那盏总为我亮着的灯。'],
   q:{ask:'"诗歌画法"的结尾要？',opts:['用画面代替"我爱""我很感动"这类话','把"我爱妈妈"写三遍'],right:0}},
  {id:'e2',nm:'② 三消法',why:'写三样东西消失了，最后一个"然而"把味道提起来。',
   before:'爷爷走了以后，我很想他。',after:'院子里的藤椅不见了，墙上的老照片褪了色，厨房里再没有那碗面——然而每到黄昏，我总觉得门口有个人影，在等我放学。',
   ex:['操场翻新了，老槐树砍了，那间教室换了锁——然而每次路过，我还是听见有人在喊我的名字。','雨停了，云散了，彩虹也淡了——然而那天的笑声，一直留在我耳朵里。'],
   q:{ask:'"三消法"里的"三消"指？',opts:['三样看得见的东西消失了','三个朋友离开了'],right:0}},
  {id:'e3',nm:'③ 景物烘托',why:'结尾先写一段景，让心情藏在景里。',
   before:'今天很难过。',after:'走出校门的时候，天正下着小雨，路边的梧桐叶被打落了一地，风一吹，又一地——我把书包带拽紧了一点，慢慢往家走。',
   ex:['我抬头，天边的云被夕阳烧成了橘色，一只鸟从云里穿过去，我忽然不着急回家了。','路灯一盏一盏亮起来，影子被拉得很长，我把那张揉皱的卷子，重新展平了。'],
   q:{ask:'景物烘托结尾，一般不直接写？',opts:['"我很难过""我很开心"这类心情词','当时的天气和景物'],right:0}}
 ]},
 cond:{nm:'语言调味厂',ico:'🧂',ds:'6 招让句子有味道：准、比、像、夸、感、排',items:[
  {id:'c1',nm:'① 换准动词',why:'把"走过去"换成有画面的动词，句子立刻活了。',
   before:'他走过去，把门关上。',after:'他蹭过去，脚尖一勾，把门带上。',
   ex:['她把碗一摞，抹布一擦，桌上的水就没了。','他踮着脚凑近，鼻子几乎贴到玻璃上。'],
   q:{ask:'"换准动词"最关键的是？',opts:['选一个能看见画面的动作词','多加几个形容词'],right:0}},
  {id:'c2',nm:'② 加比喻',why:'用一个"像"，把陌生的东西变熟悉。',
   before:'月亮很亮。',after:'月亮亮得像谁把一只白瓷盘挂在了天上。',
   ex:['雪落在肩上，像有人轻轻拍了我一下。','他笑起来，眼睛弯成两道小桥。'],
   q:{ask:'比喻要写得好的诀窍是？',opts:['两样东西要有一点像，又不能完全一样','越夸张越好'],right:0}},
  {id:'c3',nm:'③ 加拟人',why:'让不会动的东西动起来，句子就有趣了。',
   before:'风把树叶吹得响。',after:'风在树叶间翻书，一页一页，翻得哗哗响。',
   ex:['太阳赖在山头上，迟迟不肯下去。','雨点敲着窗，像在催我快点睡。'],
   q:{ask:'拟人是把？',opts:['别的东西当成人来写','人写成别的东西'],right:0}},
  {id:'c4',nm:'④ 加夸张',why:'把感受放大，读者才会"有感"。',
   before:'我很饿。',after:'我饿得能一口气吃下三碗饭，连汤都不剩。',
   ex:['他跑得快，风都追不上。','教室静得能听见粉笔灰落地的声音。'],
   q:{ask:'夸张写法要注意？',opts:['放大的是"感受"，不是编造不存在的事','越离谱越好'],right:0}},
  {id:'c5',nm:'⑤ 加五感',why:'写声音、气味、触感，句子就有了现场。',
   before:'奶奶在厨房做饭。',after:'厨房里油一响，葱花的香味就窜出来，锅铲碰着锅沿，当当当。',
   ex:['被单晒过太阳，抱起来有一股暖暖的焦味。','他的手掌很粗，像一块磨过很多年的木头。'],
   q:{ask:'"五感"指的是？',opts:['看、听、闻、摸、尝','五种修辞手法'],right:0}},
  {id:'c6',nm:'⑥ 用排比',why:'三句同款式，读起来有节奏、有力量。',
   before:'春天很好看。',after:'春天是柳条上的一点绿，是田埂上的一声蛙叫，是屋檐下新泥的一点点香。',
   ex:['那双手，抱过我，扶过我，也推开过我去让我自己走。','他不说爱，只在下雨天多带一把伞，在冬天多留一碗热汤，在我回头时多站一会儿。'],
   q:{ask:'排比句一般？',opts:['三句以上，句式相近','两句相反的话'],right:0}}
 ]}
};
var CW={kind:'title',id:null,ans:false};
function cwList(){ prog.craft=prog.craft||{}; return prog.craft; }
function cwDone(kind){ return cwList()[kind]||[]; }
function cwItem(kind,id){ var a=CRAFT[kind].items; for(var i=0;i<a.length;i++) if(a[i].id===id) return a[i]; return null; }
function cwMark(kind,id){ var p=cwList(); p[kind]=p[kind]||[]; if(p[kind].indexOf(id)<0){ p[kind].push(id); addStars(2); } save(); }
function renderCraft(kind){
  CW.kind=kind; var C=CRAFT[kind], done=cwDone(kind);
  var h=topbar(C.ico+' '+C.nm,'⭐ '+prog.stars);
  h+='<div class="panel"><div class="gl">'+C.ds+'</div><div class="gl" style="margin-top:6px">已练 '+done.length+' / '+C.items.length+' 招 · 学会一招收 2⭐</div></div><div class="grid">';
  for(var i=0;i<C.items.length;i++){ var it=C.items[i], ok=done.indexOf(it.id)>=0;
    h+='<button class="card" data-act="cw-open" data-kind="'+kind+'" data-id="'+it.id+'">'
      +'<div class="ico">'+(ok?'✅':C.ico)+'</div><div class="nm">'+it.nm+'</div><div class="ds">'+esc(it.why)+'</div></button>'; }
  h+='</div><div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div>';
  show(h);
}
function renderCraftItem(kind,id){
  var it=cwItem(kind,id); if(!it){ renderCraft(kind); return; }
  CW.kind=kind; CW.id=id;
  var h=topbar(it.nm,'');
  h+='<div class="panel"><div class="gl">'+esc(it.why)+'</div></div>';
  h+='<div class="panel"><h3>改前 → 改后</h3><div class="result"><div class="r1">'+esc(it.before)+'</div>'
    +'<div style="text-align:center;color:#b8860b;font-size:15px;margin:6px 0">↓ 这样改</div><div class="r1" style="font-size:19px">'+esc(it.after)+'</div></div></div>';
  h+='<div class="panel"><h3>老师还举了这些例子</h3>';
  for(var i=0;i<it.ex.length;i++) h+='<div style="font-size:16px;line-height:1.9;padding:6px 0;border-bottom:1px dashed #eee">'+esc(it.ex[i])+'</div>';
  h+='</div><div class="btnrow"><button class="btn big" data-act="cw-quiz" data-kind="'+kind+'" data-id="'+id+'">🎯 做一题，练一下</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="cw-back" data-kind="'+kind+'">‹ 回招法列表</button></div>';
  show(h);
}
function renderCraftQuiz(kind,id){
  var it=cwItem(kind,id); if(!it){ renderCraft(kind); return; }
  CW.kind=kind; CW.id=id; CW.ans=false;
  var h=topbar('🎯 练一练','⭐ '+prog.stars);
  h+='<div class="panel"><div class="prompt">'+esc(it.q.ask)+'</div><div class="opts">';
  for(var i=0;i<it.q.opts.length;i++) h+='<button class="opt" data-act="cw-opt" data-oi="'+i+'">'+esc(it.q.opts[i])+'</button>';
  h+='</div><div id="cw-fb"></div></div>';
  h+='<div class="panel"><h3>✍️ 自己写一个</h3><div class="gl">照着「'+esc(it.nm)+'」，写一句你自己的</div>'
    +'<textarea id="cw-text" rows="3" placeholder="在这里写…" style="width:100%;box-sizing:border-box;font-size:17px;line-height:1.8;padding:10px;border-radius:10px;border:1px solid #e6d9c3;margin-top:8px;font-family:inherit"></textarea>'
    +'<div class="btnrow"><button class="btn green big" data-act="cw-save">存进作品集</button></div></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="cw-back" data-kind="'+kind+'">‹ 回招法列表</button></div>';
  show(h);
}
function cwAns(oi){
  var it=cwItem(CW.kind,CW.id); if(!it||CW.ans) return;
  CW.ans=true;
  var btns=document.querySelectorAll('[data-act="cw-opt"]');
  for(var i=0;i<btns.length;i++){ btns[i].disabled=true;
    if(parseInt(btns[i].getAttribute('data-oi'),10)===it.q.right) btns[i].style.background='#d9f2d9'; }
  var fb=document.getElementById('cw-fb');
  if(oi===it.q.right){ if(fb) fb.innerHTML='<div class="panel result"><div class="r1">✅ 对了！</div><div class="gl">'+esc(it.after)+'</div></div>'; cwMark(CW.kind,CW.id); }
  else if(fb) fb.innerHTML='<div class="panel result"><div class="r1">再想想</div><div class="gl">正确答案：'+esc(it.q.opts[it.q.right])+'</div></div>';
}
function cwSave(){
  var ta=document.getElementById('cw-text'), txt=ta&&ta.value.trim();
  if(!txt){ alert('先写一句再存哦'); return; }
  var it=cwItem(CW.kind,CW.id);
  prog.works.unshift({id:'w'+Date.now(),type:'craft',title:'工坊练习：'+it.nm,date:todayStr(),sents:[txt],meta:{kind:CW.kind,craft:it.id}});
  cwMark(CW.kind,CW.id); save();
  show(topbar('✅ 已存进作品集','⭐ '+prog.stars)+'<div class="panel result"><div class="r1">写下来就记住了！</div><div class="gl">'+esc(txt)+'</div></div>'
    +'<div class="btnrow"><button class="btn big" data-act="cw-back" data-kind="'+CW.kind+'">‹ 继续练下一招</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div>');
}

/* ============ 36计工坊 D：文体框架 ============ */
var FRAME={
 person:{nm:'写人框架',ico:'👤',ds:'五指三：外貌·动作·语言·心理·评价，写活一个人',
  mk:'写人提纲',parts:[
   {nm:'外貌',tip:'挑一个最有特点的地方写，别从头写到脚。',ph:'例：圆脸，一笑眼睛就没缝了，头发总带点翘。'},
   {nm:'动作',tip:'他做事时手和脚在干什么？用动词。',ph:'例：抓筷子时拇指和食指一夹，另一只手按住碗沿。'},
   {nm:'语言',tip:'他最常说的那句话是什么？',ph:'例："别急，慢一点，面条要趁热吃。"'},
   {nm:'心理',tip:'你猜他心里在想什么？',ph:'例：他嘴上不说，眼睛里却全是等着我夸奖的样子。'},
   {nm:'别人的评价',tip:'妈妈/同学/邻居是怎么说他的？',ph:'例：邻居说，这人一辈子没跟人红过脸。'}
  ]},
 event:{nm:'写事框架',ico:'🎬',ds:'五指山 + 一波三折：起因·经过（三折）·结果·感受',
  mk:'写事提纲',parts:[
   {nm:'起因',tip:'什么时间、谁、为什么去做这件事。',ph:'例：周六下午，我非要自己去菜市场买鱼。'},
   {nm:'第一次波折',tip:'一开始出了什么小麻烦。',ph:'例：我把鱼拎回家，袋子漏了，水顺着地砖流。'},
   {nm:'第二次波折',tip:'接着又碰上什么，比第一次更麻烦。',ph:'例：进门时袋子破了，鱼蹦到地板上。'},
   {nm:'转折',tip:'谁帮了你，或你怎么想出办法。',ph:'例：奶奶拿来一个盆，扣在地板上一把罩住。'},
   {nm:'结果',tip:'事情最后怎么样了。',ph:'例：鱼进了锅，晚上我们吃了一顿红烧鱼。'},
   {nm:'感受',tip:'这件事让你明白了什么。',ph:'例：原来买菜不难，难的是别慌。'}
  ]},
 scene:{nm:'写景框架',ico:'🏞️',ds:'人走景移：脚下·走近·高处·回望，跟着脚步看',
  mk:'写景提纲',parts:[
   {nm:'脚下',tip:'你站在哪里？先写眼前最近的。',ph:'例：池塘边一块青石，缝里长着几根草。'},
   {nm:'走近',tip:'往前走几步，看到什么。',ph:'例：荷叶一片接一片，叶心里有水珠滚来滚去。'},
   {nm:'高处/远处',tip:'抬头或抬眼，看到更远的。',ph:'例：远处小山包上，几棵树影被晚霞拉得很长。'},
   {nm:'声音或气味',tip:'听到了什么、闻到了什么。',ph:'例：有蛙叫，一声长一声短，混着水草味。'},
   {nm:'回望',tip:'离开时回头看一眼，心情落在景里。',ph:'例：走远了再回头看，池塘像一只安静的眼睛。'}
  ]},
 thing:{nm:'状物框架',ico:'🎁',ds:'四部分：外形·来历·用处·故事',
  mk:'状物提纲',parts:[
   {nm:'外形',tip:'它的大小、颜色、形状，挑最特别的写。',ph:'例：一只搪瓷缸，白底，边上磕掉一块，露出黑铁。'},
   {nm:'来历',tip:'它从哪来的？谁给的？',ph:'例：是爷爷年轻时在厂里评先进发的。'},
   {nm:'用处',tip:'它现在用来干什么。',ph:'例：爷爷每天早上拿它泡茶，茶叶沉在底下。'},
   {nm:'故事',tip:'它和谁有过什么故事。',ph:'例：有一年冬天，爷爷用它给发烧的我喂药。'}
  ]}
};
var FW={kind:'person',step:0,vals:{}};
function renderFrameHome(){
  var h=topbar('🧱 文体框架','⭐ '+prog.stars);
  h+='<div class="panel"><div class="gl">先搭骨架，再填肉。四类文章有各自的架子，填完格子就有一篇提纲。</div></div><div class="grid">';
  for(var k in FRAME) h+='<button class="card" data-act="fw-pick" data-kind="'+k+'"><div class="ico">'+FRAME[k].ico+'</div><div class="nm">'+FRAME[k].nm+'</div><div class="ds">'+esc(FRAME[k].ds)+'</div></button>';
  h+='</div><div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div>';
  show(h);
}
function renderFrameStep(kind,i){
  FW.kind=kind; FW.step=i;
  var F=FRAME[kind], pt=F.parts[i];
  var h=topbar(F.ico+' '+F.nm+' · '+(i+1)+'/'+F.parts.length,'');
  h+='<div class="panel"><div class="prompt">'+esc(pt.nm)+'</div><div class="gl">'+esc(pt.tip)+' <span style="color:#b8860b">（可以先空着）</span></div>'
    +'<textarea id="fw-text" rows="4" placeholder="'+esc(pt.ph)+'" style="width:100%;box-sizing:border-box;font-size:16px;line-height:1.8;padding:10px;border-radius:10px;border:1px solid #e6d9c3;margin-top:8px;font-family:inherit">'+esc(FW.vals[i]||'')+'</textarea>'
    +'<div class="btnrow"><button class="btn big" data-act="fw-ok" data-kind="'+kind+'" data-i="'+i+'">'+(i<F.parts.length-1?'下一格 ›':'看看我的提纲')+'</button></div></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="fw-home">‹ 换一副骨架</button></div>';
  show(h);
}
function fwOk(kind,i){
  var ta=document.getElementById('fw-text'), t=ta&&ta.value.trim();
  FW.vals[i]=t||'';
  var F=FRAME[kind];
  if(i<F.parts.length-1){ renderFrameStep(kind,i+1); return; }
  var h=topbar('📋 我的提纲','⭐ '+prog.stars);
  h+='<div class="panel"><h3>'+F.mk+'</h3>';
  for(var j=0;j<F.parts.length;j++)
    h+='<div style="padding:8px 0;border-bottom:1px dashed #eee;font-size:16px;line-height:1.8"><b style="color:#b8860b">'+esc(F.parts[j].nm)+'</b>　'+esc(FW.vals[j]||'（先空着）')+'</div>';
  h+='</div><div class="btnrow"><button class="btn blue big" data-act="fw-write" data-kind="'+kind+'">▶ 用它写正文</button></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="fw-save" data-kind="'+kind+'">存进作品集</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="fw-pick" data-kind="'+kind+'">‹ 重填</button></div>';
  show(h);
}
function fwSave(kind){
  var F=FRAME[kind], sents=[];
  for(var j=0;j<F.parts.length;j++) sents.push(F.parts[j].nm+'：'+(FW.vals[j]||''));
  prog.works.unshift({id:'w'+Date.now(),type:'craft',title:'提纲：'+F.nm,date:todayStr(),sents:sents,meta:{frame:kind}});
  prog.frame=prog.frame||{}; if(!prog.frame[kind]){ prog.frame[kind]=1; addStars(3); }
  save();
  show(topbar('✅ 提纲已存','⭐ '+prog.stars)+'<div class="panel result"><div class="r1">骨架有了，照着它写就不跑题。</div><div class="gl">'+sents.length+' 个格子已经放进作品集。</div></div>'
    +'<div class="btnrow"><button class="btn big" data-act="fw-home">‹ 再搭一副</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div>');
}

function fwWrite(kind){
  var F=FRAME[kind];
  WP.scene={id:'_frame',name:F.mk,svg:''}; WP.pic=null; WP.step=6; WP.ans={}; WP.read={}; WP.said=false; WP.speak=''; WP.peak=2; WP.cops=[false,false,false,false]; WP.timer=0; WP.timerId=null; WP.focus=0; WP.pick=null; WP.mats=null; WP.frameKind=kind;
  WP.cards=[];
  for(var j=0;j<F.parts.length;j++) WP.cards.push({text:FW.vals[j]||'',k:F.parts[j].nm,hint:F.parts[j].tip});
  renderPipeStep(); }

/* ============ 36计工坊 F：详略游戏 ============ */
var DETAIL={items:[
 {id:'d1',ask:'写"买鱼"这件事，哪一句最该详写？',
  ctx:'周六我跟妈妈去买鱼。我们先穿鞋，下楼，走到菜市场。鱼摊上有很多鱼。我挑了一条。妈妈付钱。我们回家。',
  opts:['我们先穿鞋，下楼。','鱼摊上有很多鱼。','我挑了一条——它在盆里一甩尾，水花溅到我脸上。'],right:2,
  why:'挑鱼那一刻最紧张、最有画面，要详写；穿鞋、下楼是过场，一句带过。'},
 {id:'d2',ask:'写"第一次自己上学"，哪一句该删掉？',
  ctx:'我背好书包，穿上鞋，走出门。妈妈站在阳台上看着我。我走到路口，绿灯亮了。过马路的时候，我一直攥着书包带。',
  opts:['我背好书包，穿上鞋，走出门。','妈妈站在阳台上看着我。','过马路的时候，我一直攥着书包带。'],right:0,
  why:'穿鞋出门是流水账过场，删掉不影响；妈妈的眼神和攥紧的书包带才是要写的。'},
 {id:'d3',ask:'写"奶奶的手"，哪一句最该详写？',
  ctx:'奶奶的手很粗。她做过很多饭。她洗过很多衣服。她流过很多汗。',
  opts:['奶奶的手很粗。','她做过很多饭，洗过很多衣服。','她掌心的纹路像干裂的田，虎口上有一道旧疤——那是剁饺子馅时留下的。'],right:2,
  why:'一道旧疤比十句"她很辛苦"都有力，这就是详写。'},
 {id:'d4',ask:'下面哪一句是"该略写"的？',
  ctx:'（写一次考试）',
  opts:['发卷子时，我的手心全是汗，笔尖在草稿纸上戳出一个小洞。','我把姓名、班级、考号都填好了。','最后一道题，我盯着钟看了三次。'],right:1,
  why:'填姓名考号是必需但不重要的过场，略写；手心出汗、盯钟才是考场的感觉。'},
 {id:'d5',ask:'写"下雨天放学"，哪一句写出了现场？',
  ctx:'（写放学下雨）',
  opts:['下雨了，我打着伞回家。','雨点砸在伞面上，噗噗的，像有人一路跟着我走回家。','我走到家门口，收起伞，进去了。'],right:1,
  why:'第二句把"打伞回家"这个过场写出了声音；但更好的是再写一句——雨里你看见了谁、心里在想什么。'},
 {id:'d6',ask:'哪一句最该详写？',
  ctx:'（写第一次上台）',
  opts:['我走上台。','我看着台下。','我站在台中央，手不知道往哪儿放，嘴张了两次，才发出声音。'],right:2,
  why:'"手不知道往哪儿放、嘴张了两次"——把紧张写成了动作，这才是详写。'}
]};
var DT={i:0,ans:false,right:0,lastOk:false};
function renderDetail(){
  var q=DETAIL.items[DT.i];
  var h=topbar('⚖️ 详略游戏',(DT.i+1)+'/'+DETAIL.items.length);
  h+='<div class="panel"><div class="gl">'+esc(q.ctx)+'</div></div>';
  h+='<div class="panel"><div class="prompt">'+esc(q.ask)+'</div><div class="opts">';
  for(var i=0;i<q.opts.length;i++){ var hi=(DT.ans&&i===q.right)?' style="background:#d9f2d9"':''; h+='<button class="opt" data-act="dt-opt" data-oi="'+i+'"'+hi+'>'+esc(q.opts[i])+'</button>'; }
  h+='</div>';
  if(DT.ans) h+='<div class="panel result"><div class="r1">'+(DT.lastOk?'✅ 对了':'再看看')+'</div><div class="gl">'+esc(q.why)+'</div></div>';
  if(DT.ans) h+='<div class="btnrow"><button class="btn big" data-act="dt-next">'+(DT.i===DETAIL.items.length-1?'看成绩':'下一题')+' ›</button></div>';
  h+='<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div>';
  show(h);
}
function dtAns(oi){
  var q=DETAIL.items[DT.i]; if(DT.ans) return;
  DT.ans=true; DT.lastOk=(oi===q.right);
  if(DT.lastOk){ DT.right++; addStars(1); }
  save(); renderDetail();
}
function dtNext(){
  if(DT.i<DETAIL.items.length-1){ DT.i++; DT.ans=false; renderDetail(); return; }
  var h=topbar('⚖️ 详略游戏 · 成绩','⭐ '+prog.stars);
  h+='<div class="panel result"><div class="r1">'+DT.right+' / '+DETAIL.items.length+' 题</div><div class="gl">记住一句话：<b>过场略写，关键时刻详写。</b></div></div>'
    +'<div class="panel"><h3>什么时候该详写</h3><div class="gl">① 最紧张的那一刻　② 人物做的一个小动作　③ 心里最难受或最高兴的那句话</div>'
    +'<h3 style="margin-top:10px">什么时候该略写</h3><div class="gl">穿鞋、下楼、吃饭、走路、填姓名——这些告诉你"发生了"，一句带过就行。</div></div>'
    +moveBox('detail')
    +'<div class="btnrow"><button class="btn big" data-act="dt-again">🔁 再来一轮</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div>';
  show(h);
}

/* ============ 36计工坊 G：三看自检 ============ */
var CHECK={items:[
 {id:'k1',t:'标题里有一个钩子（比喻 / 拟人 / 夸张 / 反转 / 符号）'},
 {id:'k2',t:'开头第一句就写了画面，不是"今天我……"'},
 {id:'k3',t:'中间至少有一处详写：一个动作、一句对话、一句心里话'},
 {id:'k4',t:'没有流水账：穿鞋、吃饭、走路这类过场都一句带过'},
 {id:'k5',t:'有一处五感：看到了什么、听到了什么、闻到了什么'},
 {id:'k6',t:'结尾没有直接说"我很开心 / 很难过"，而是用画面收住'},
 {id:'k7',t:'全篇有一句话，我自己读着也喜欢'},
 {id:'k8',t:'没有套话：光阴似箭、岁月如梭、高兴极了、美极了'},
 {id:'k9',t:'写完后至少改过一遍（改了一个词也算）'},
 {id:'k10',t:'读给一个人听过，并且他听懂了'}
]};
var CK={sel:{}};
function renderCheck(){
  var h=topbar('🔎 三看自检','⭐ '+prog.stars);
  h+='<div class="panel"><div class="gl">写完先自检：<b>标题、开头、结尾</b>，再看中间有没有流水账。勾完看结论。</div></div><div class="panel">';
  for(var i=0;i<CHECK.items.length;i++){ var it=CHECK.items[i], on=CK.sel[it.id];
    h+='<button data-act="ck-tog" data-id="'+it.id+'" style="display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:10px 6px;border:none;background:none;border-bottom:1px dashed #eee;font-size:15px;line-height:1.7;font-family:inherit;cursor:pointer">'
      +'<span style="font-size:20px">'+(on?'☑️':'⬜')+'</span><span style="flex:1">'+esc(it.t)+'</span></button>'; }
  h+='</div><div class="btnrow"><button class="btn big" data-act="ck-done">看我的自检结论</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div>';
  show(h);
}
function ckToggle(id){ CK.sel[id]=!CK.sel[id]; renderCheck(); }
function ckDone(){
  var n=0, miss=[];
  for(var i=0;i<CHECK.items.length;i++){ if(CK.sel[CHECK.items[i].id]) n++; else miss.push(CHECK.items[i].t); }
  var all=CHECK.items.length, lv= n===all?'🏅 可以给家人读了':(n>=7?'👍 差一点就很好':(n>=4?'🙂 有进步空间':'🌱 再来一遍'));
  var h=topbar('🔎 自检结论','⭐ '+prog.stars);
  h+='<div class="panel result"><div class="r1">'+n+' / '+all+' · '+lv+'</div></div>';
  if(miss.length){ h+='<div class="panel"><h3>还没做到的</h3>'; for(var j=0;j<miss.length;j++) h+='<div class="gl" style="padding:4px 0">· '+esc(miss[j])+'</div>'; h+='</div>'; }
  else h+='<div class="panel"><div class="gl">十项全过。这时候再读一遍，改一个你最不满意的词，就可以交出去了。</div></div>';
  h+='<div class="btnrow"><button class="btn green big" data-act="ck-save">存进作品集</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="ck-again">‹ 重新勾选</button></div>';
  show(h);
  prog._ckLast={n:n,all:all,miss:miss}; save();
}
function ckSave(){
  var d=prog._ckLast||{n:0,all:CHECK.items.length,miss:[]};
  var sents=['自检得分：'+d.n+' / '+d.all];
  for(var i=0;i<d.miss.length;i++) sents.push('待改进：'+d.miss[i]);
  prog.works.unshift({id:'w'+Date.now(),type:'craft',title:'三看自检',date:todayStr(),sents:sents,meta:{check:sents.length}});
  addStars(2); save();
  show(topbar('✅ 已存','⭐ '+prog.stars)+'<div class="panel result"><div class="r1">自检记录已放进作品集</div><div class="gl">下次改稿前，先翻出来看看哪几条还没做到。</div></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div>');
}

/* ============ 36计工坊 H/I：想象 · 日记 · 构思云 ============ */
CRAFT.imagine={nm:'想象工坊',ico:'🚀',ds:'5 招把"没有"写成"有"',items:[
 {id:'i1',nm:'① 假如法',why:'用"假如"开头，把不存在的世界先搭起来。',
  before:'我希望我有一双翅膀。',after:'假如我有一双纸做的翅膀，第一件事是先飞到学校屋顶上看看，我们班的窗子是不是最亮的。',
  ex:['假如我有三颗糖，一颗给奶奶，一颗给同桌，最后一颗留着，等下雨天心情不好的时候再吃。','假如我有一支能画出真东西的笔，我先给自己画一碗面，再给门口那只瘦猫画一条鱼。'],
  q:{ask:'"假如法"最关键的是？',opts:['先写一个具体的小愿望，再写你会怎么做','把"假如"写三遍'],right:0}},
 {id:'i2',nm:'② 变身法',why:'把自己变成别的东西，用它的眼睛看世界。',
  before:'我是一棵树。',after:'我变成了一棵树。我的头发是叶子，风一吹就换个发型；小鸟把我当客厅，从不交房租。',
  ex:['我变成一个路口的红绿灯，看惯了着急的人，也见过一只慢慢过马路的猫。','我变成书包里的橡皮，每天替主人擦掉写错的字，身上越来越小。'],
  q:{ask:'变身法要写成？',opts:['用"它"的眼睛看世界，写出只有它能知道的事','只说一句"我变成了一棵树"就结束'],right:0}},
 {id:'i3',nm:'③ 未来法',why:'把时间推到以后，写一个具体场景。',
  before:'我以后想当老师。',after:'二十年后，我站在讲台上，粉笔灰落在袖子上。台下三十双眼睛看着我，就像当年的我。',
  ex:['二十年后，我回到这间教室，坐在最后一排，听见有人喊我小时候的名字。','十年后我开了一家小面馆，第一碗面端给那个总扶我过马路的老爷爷。'],
  q:{ask:'"未来法"要写？',opts:['一个具体的画面和细节，不是空喊理想','把"我以后要当……"重复一遍'],right:0}},
 {id:'i4',nm:'④ 颠倒法',why:'把大人小孩换个位置，越荒诞越好玩。',
  before:'妈妈每天管我写作业。',after:'从今天起，妈妈只有七岁。我得给她扎辫子、催她写作业，她还会因为一颗糖跟我哭鼻子。',
  ex:['我们家换了规矩：小狗管钱，我负责摇尾巴。','外婆变成小学生，我每天送她上学，她在门口哭着不让我走。'],
  q:{ask:'颠倒法的关键是？',opts:['换位之后，人物的行为要跟着换','只是把"妈妈"写成"我"'],right:0}},
 {id:'i5',nm:'⑤ 万物说话',why:'让身边的东西开口，写它们的抱怨和愿望。',
  before:'我的铅笔盒里有好多笔。',after:'半夜，铅笔先开口："主人今天又咬我。"橡皮叹气："我一天短了一圈。"尺子小声说："别吵，明天还要考试。"',
  ex:['碗柜里的碗开会，最旧的那只说："我身上这道口子，是那年过年磕的。"','垃圾桶叹了一句："你们扔掉的，有一半还能用。"'],
  q:{ask:'"万物说话"要让它们说什么？',opts:['说它们自己的委屈和愿望，像真人一样','说课本上的道理'],right:0}}
]};

var DIA={w:'',e:'',f:''};
var WEATHERS=['☀️ 晴','⛅ 多云','🌧️ 下雨','❄️ 下雪','🌫️ 雾'];
function renderDiary(){
  var h=topbar('📖 我的日记','⭐ '+prog.stars);
  h+='<div class="panel"><div class="gl">'+todayStr()+'　今天想记一件具体的小事，不用写全天。</div>'
    +'<div class="opts" style="margin-top:8px">';
  for(var i=0;i<WEATHERS.length;i++) h+='<button class="opt'+(DIA.w===WEATHERS[i]?' on':'')+'" data-act="dia-w" data-t="'+WEATHERS[i]+'">'+WEATHERS[i]+'</button>';
  h+='</div></div>';
  h+='<div class="panel"><h3>今天最想说的一件事</h3><textarea id="dia-e" rows="4" placeholder="例：体育课上，我的鞋带散了，是同桌把我扶到边上系好的。" style="width:100%;box-sizing:border-box;font-size:16px;line-height:1.8;padding:10px;border-radius:10px;border:1px solid #e6d9c3;font-family:inherit">'+esc(DIA.e)+'</textarea>'
    +'<h3 style="margin-top:10px">一句话说出当时的心情</h3><textarea id="dia-f" rows="2" placeholder="例：我一句话也没说，但心里热热的。" style="width:100%;box-sizing:border-box;font-size:16px;line-height:1.8;padding:10px;border-radius:10px;border:1px solid #e6d9c3;font-family:inherit">'+esc(DIA.f)+'</textarea></div>';
  h+='<div class="btnrow"><button class="btn green big" data-act="dia-save">写进日记本</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div>';
  show(h);
}
function diaSave(){
  DIA.e=($('#dia-e')&&$('#dia-e').value.trim())||'';
  DIA.f=($('#dia-f')&&$('#dia-f').value.trim())||'';
  if(!DIA.e){ alert('先写一件事再存'); return; }
  var sents=[(DIA.w||'')+'　'+todayStr(), DIA.e];
  if(DIA.f) sents.push('心情：'+DIA.f);
  prog.works.unshift({id:'w'+Date.now(),type:'craft',title:'日记：'+todayStr(),date:todayStr(),sents:sents,meta:{diary:1}});
  addStars(2); save();
  show(topbar('✅ 日记已存','⭐ '+prog.stars)+'<div class="panel result"><div class="r1">今天的日记收好了</div><div class="gl">'+esc(sents.join('\n'))+'</div></div>'
    +'<div class="btnrow"><button class="btn big" data-act="dia-again">‹ 再写一页</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div>');
}

var PLAN={i:0,vals:{},topic:''};
var PLAN_Q=[
 {nm:'写谁 / 写什么',tip:'挑一个具体的人或一件具体的事，不要"我的生活"这种大题目。',ph:'例：写我奶奶，或者写我第一次自己坐公交车。'},
 {nm:'什么时候、在哪里',tip:'时间地点写具体，画面才立得住。',ph:'例：上周六早上，菜市场门口。'},
 {nm:'最难忘的那一下',tip:'想一个画面：一个动作、一句话、一个表情。',ph:'例：她把手在围裙上擦了又擦，才接过我的奖状。'},
 {nm:'当时我心里想什么',tip:'写你心里那句没说出口的话。',ph:'例：我忽然发现，她的手比我记忆里糙多了。'},
 {nm:'想让读者感觉到什么',tip:'一句话说清这次想写出来的味道。',ph:'例：想让人知道，她的爱不响。'}
];
function renderPlan(){
  var h=topbar('🕸️ 构思云','⭐ '+prog.stars);
  if(PLAN.i<PLAN_Q.length){
    var q=PLAN_Q[PLAN.i];
    h+='<div class="panel"><div class="prompt">'+(PLAN.i+1)+' / '+PLAN_Q.length+'　'+esc(q.nm)+'</div><div class="gl">'+esc(q.tip)+'</div>'
      +'<textarea id="pl-text" rows="3" placeholder="'+esc(q.ph)+'" style="width:100%;box-sizing:border-box;font-size:16px;line-height:1.8;padding:10px;border-radius:10px;border:1px solid #e6d9c3;margin-top:8px;font-family:inherit">'+esc(PLAN.vals[PLAN.i]||'')+'</textarea>'
      +'<div class="btnrow"><button class="btn big" data-act="pl-ok">'+(PLAN.i<PLAN_Q.length-1?'下一问 ›':'看我的构思云')+'</button></div></div>';
  } else {
    h+='<div class="panel"><h3>我的构思云</h3>';
    for(var j=0;j<PLAN_Q.length;j++) h+='<div style="padding:8px 0;border-bottom:1px dashed #eee;font-size:16px;line-height:1.8"><b style="color:#b8860b">'+esc(PLAN_Q[j].nm)+'</b>　'+esc(PLAN.vals[j]||'')+'</div>';
    h+='</div><div class="btnrow"><button class="btn green big" data-act="pl-save">把构思存进作品集</button></div>';
  }
  h+='<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div>';
  show(h);
}
function plOk(){
  var ta=document.getElementById('pl-text'), t=ta&&ta.value.trim();
  if(!t){ alert('这一问先写一句'); return; }
  PLAN.vals[PLAN.i]=t;
  if(PLAN.i<PLAN_Q.length-1){ PLAN.i++; renderPlan(); return; }
  PLAN.i=PLAN_Q.length; renderPlan();
}
function plSave(){
  var sents=[];
  for(var j=0;j<PLAN_Q.length;j++) sents.push(PLAN_Q[j].nm+'：'+(PLAN.vals[j]||''));
  prog.works.unshift({id:'w'+Date.now(),type:'craft',title:'构思：'+(PLAN.vals[0]||'一篇新文章'),date:todayStr(),sents:sents,meta:{plan:1}});
  addStars(3); save();
  show(topbar('✅ 构思已存','⭐ '+prog.stars)+'<div class="panel result"><div class="r1">骨架搭好了</div><div class="gl">写的时候，先照着这五条走，写完再回来看哪条没做到。</div></div>'
    +'<div class="btnrow"><button class="btn big" data-act="pl-again">‹ 再想一篇</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div>');
}

/* ============ 首页 ============ */
var MODS=[
  {k:'pinyin',ico:'🔧',nm:'拼音修理站',ds:'前后鼻音 · 听辨 · 体检'},
  {k:'punct',ico:'👮',nm:'标点警察',ds:'20 关巡逻抓标点'},
  {k:'daily',ico:'🌱',nm:'今日一句',ds:'先说后写每天一句'},
  {k:'syn',ico:'🎭',nm:'词语变装秀',ds:'近义词换装 · 反义词对对碰'},
  {k:'rhet',ico:'✨',nm:'修辞变身器',ds:'比喻 · 拟人 · 夸张'},
  {k:'senses',ico:'👓',nm:'五感观察',ds:'看听闻摸心 五把钥匙'},
  {k:'contrast',ico:'🪄',nm:'反差魔法',ds:'写人写事写景动植物'},
  {k:'o2w',ico:'🗣️',nm:'口语翻译官',ds:'把说的变成作文句'},
  {k:'craft-title',ico:'🏷️',nm:'标题工坊',ds:'7 招拟题，第一眼抓住人'},
  {k:'craft-open',ico:'🚪',nm:'开头工坊',ds:'6 招开头，第一句就拽住'},
  {k:'dice',ico:'🎲',nm:'灵感抽抽乐',ds:'故事骰子 · 填词变故事'},
  {k:'vault',ico:'📦',nm:'生字保险箱',ds:'不会的字拼一拼'},
  {k:'dict',ico:'🎧',nm:'听写考场',ds:'听音节写汉字 · 字帖'},
  {k:'buddy',ico:'🐣',nm:'我的小伙伴',ds:'起个名字陪你写作'}
];
var MODS2=[
  {k:'rev',ico:'🛠️',nm:'修改工作台',ds:'好文章是改出来的'},
  {k:'steal',ico:'🥷',nm:'偷词行动',ds:'从小侦探宝藏本偷好词'},
  {k:'craft-end',ico:'🌅',nm:'结尾工坊',ds:'3 招结尾，读完有回味'},
  {k:'craft-cond',ico:'🧂',nm:'语言调味厂',ds:'6 招让句子有味道'},
  {k:'craft-imagine',ico:'🚀',nm:'想象工坊',ds:'5 招把没有写成有'},
  {k:'frame',ico:'🧱',nm:'文体框架',ds:'写人/写事/写景/状物 四副骨架'},
  {k:'detail',ico:'⚖️',nm:'详略游戏',ds:'过场略写，关键时刻详写'},
  {k:'diary',ico:'📖',nm:'我的日记',ds:'每天一件小事'}
];
var MODS3=[
  {k:'moment',ico:'🔍',nm:'小事放大镜',ds:'只写一天里的一件小事'},
  {k:'letter',ico:'📮',nm:'为真实读者写',ds:'给奶奶的信 · 邀请卡'},
  {k:'review',ico:'🛋️',nm:'读后感小沙发',ds:'读完书说说话'},
  {k:'opinion',ico:'📣',nm:'观点小喇叭',ds:'我觉得…因为…'},
  {k:'check',ico:'🔎',nm:'三看自检',ds:'标题·开头·结尾 十项检查'},
  {k:'plan',ico:'🕸️',nm:'构思云',ds:'写之前先想五个问题'}
];
var STAGEMOD={rev:2,steal:2,'craft-end':2,moment:3,letter:3,review:3,opinion:3};
var HMO={open:false};
var PIPE_ROT=0;
function powerCount(list,fn){ var n=0; for(var i=0;i<list.length;i++) if(fn(list[i])) n++; return n; }
function powerData(){
  var sb=prog.senseBank||{}, groups=sb.groups||{}, gs=0, k;
  for(k in groups) if(groups.hasOwnProperty(k)) gs++;
  var obs=Math.min(5, gs + ((prog.obsCards&&prog.obsCards.length)||0) + powerCount(prog.works,function(w){return w.type==='senses';}));
  var moves=prog.moveSents?prog.moveSents.length:0;
  var desc=Math.min(5, moves + powerCount(prog.works,function(w){return w.drafts&&w.drafts.length;}));
  var str=Math.min(5, powerCount(prog.works,function(w){return w.type==='picture'||(w.meta&&(w.meta.plan||w.meta.frame))||(w.paras&&w.paras.length);}));
  return [
    {k:'obs',nm:'观察力',v:obs,tip:'素材卡库 / 观察卡 / 五感场景',ds:'找得到生活里的小细节'},
    {k:'desc',nm:'描写力',v:desc,tip:'招式句 / 改稿',ds:'把句子写得有画面、有心情'},
    {k:'str',nm:'结构力',v:str,tip:'提纲 / 框架 / 完整作品',ds:'搭得起开头经过结尾'}
  ];
}
function powerWeakest(){ var ps=powerData(), w=ps[0];
  for(var i=1;i<ps.length;i++) if(ps[i].v<w.v) w=ps[i];
  return w; }
function todayTen(){ var w=powerWeakest();
  var m={obs:{k:'senses',nm:'五感观察',why:'用「看听闻摸心」五把钥匙，把今天看到的一样东西写成五句小话。'},
    desc:{k:'syn',nm:'词语变装秀',why:'换一个更生动的词，句子马上有味道。'},
    str:{k:stageUnlocked(2)?'frame':'pipe',nm:stageUnlocked(2)?'文体框架':'写话流水线',why:stageUnlocked(2)?'选一副骨架，先搭提纲再写正文。':'走一遍八步流水线，把一件事写完整。'}}[w.k];
  return {ability:w.k,nm:w.nm,v:w.v,key:m.k,modName:m.nm,why:m.why}; }
function radarHtml(){ var ps=powerData(), cx=65, cy=64, R=38;
  function pt(i,r){ var a=(-90+i*120)*Math.PI/180; return (cx+Math.cos(a)*r).toFixed(1)+','+(cy+Math.sin(a)*r).toFixed(1); }
  var s='', fs=[1,0.66,0.33], q, i;
  for(q=0;q<fs.length;q++) s+='<polygon points="'+pt(0,R*fs[q])+' '+pt(1,R*fs[q])+' '+pt(2,R*fs[q])+'" fill="'+(q===0?'#fffaf0':'none')+'" stroke="#e6d2b3" stroke-width="1"/>';
  for(i=0;i<3;i++){ var ep=pt(i,R).split(','); s+='<line x1="'+cx+'" y1="'+cy+'" x2="'+ep[0]+'" y2="'+ep[1]+'" stroke="#e6d2b3" stroke-width="1"/>'; }
  var dpts=[]; for(i=0;i<3;i++) dpts.push(pt(i,R*ps[i].v/5));
  s+='<polygon points="'+dpts.join(' ')+'" fill="rgba(184,134,11,0.22)" stroke="#b8860b" stroke-width="2"/>';
  for(i=0;i<3;i++){ var dp=pt(i,R*ps[i].v/5).split(','); s+='<circle cx="'+dp[0]+'" cy="'+dp[1]+'" r="3" fill="#b8860b"/>'; }
  var lab=[[65,13,'middle'],[126,111,'end'],[4,111,'start']];
  for(i=0;i<3;i++) s+='<text x="'+lab[i][0]+'" y="'+lab[i][1]+'" text-anchor="'+lab[i][2]+'" font-size="10" fill="#6b5a3a">'+ps[i].nm+' '+ps[i].v+'/5</text>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 120" style="width:100%;max-width:230px;display:block;margin:0 auto">'+s+'</svg>'; }
function wsPlain(s){ return String(s||'').replace(/\s+/g,''); }
function sentHasEnd(s){ return /[。！？!?]$/.test(String(s||'').trim().replace(/[”’」』]+$/,'')); }
function workPass2(w){
  if(!w||w.type!=='picture') return false;
  if(!String(w.title||'').trim()) return false;
  if(w.meta&&w.meta.named===0) return false;
  var ss=w.sents||[], n=0;
  for(var i=0;i<ss.length;i++){ var t=String(ss[i]||'').trim(); if(!t) continue;
    if(!sentHasEnd(t)) return false; n++; }
  return n>=3; }
function workPass3(w){
  var ds=(w&&w.drafts)||[]; if(ds.length<2) return false;
  var prevTxt=wsPlain((w.sents||[]).join('\n')), prevTarget=null, targetDiff=false;
  for(var i=0;i<ds.length;i++){
    var tx=wsPlain(ds[i]&&ds[i].text);
    if(!tx||tx===prevTxt) return false;
    var tg=String(ds[i]&&ds[i].target||''); if(!tg) return false;
    if(i>0&&tg!==prevTarget) targetDiff=true;
    prevTxt=tx; prevTarget=tg; }
  return targetDiff; }
function stageUnlocked(n){ if(n<=1) return true;
  var seen=prog.stageSeen||{}, i;
  if(n===2){ if(seen.s2||seen.s3||seen.grad) return true;
    for(i=0;i<prog.works.length;i++) if(workPass2(prog.works[i])) return true; }
  if(n===3){ if(seen.s3||seen.grad) return true;
    for(i=0;i<prog.works.length;i++) if(workPass3(prog.works[i])) return true; }
  return false; }
function hasPub(){ for(var i=0;i<prog.works.length;i++) if(prog.works[i].pub) return true; return false; }
function stealCount(){ var n=0; for(var i=0;i<prog.vault.length;i++) if(prog.vault[i].src) n++; return n; }
function checkCeremony(){ var u2=stageUnlocked(2),u3=stageUnlocked(3),g=hasPub();
  var seen=prog.stageSeen=prog.stageSeen||{};
  if(g&&!seen.grad){ seen.grad=1; save(); return 'grad'; }
  if(u3&&!seen.s3){ seen.s3=1; save(); return 's3'; }
  if(u2&&!seen.s2){ seen.s2=1; save(); return 's2'; }
  return null; }
function maybeCeremony(){ var c=checkCeremony(); if(c){ renderCeremony(c); return true; } return false; }
function renderCeremony(kind){
  var h;
  if(kind==='s2') h={t:'初学者代表作达成！',b:'一篇完整的看图写话收进作品集<br>正式升入 <b>第二阶 · 高手：有章法、写得生动</b><br>新装备已解锁：修改工作台 · 偷词行动',go:'去看看新装备',gk:'rev'};
  else if(kind==='s3') h={t:'高手代表作达成！',b:'同一篇短文改出了三稿<br>正式升入 <b>第三阶 · 专家：写出自己</b><br>新装备已解锁：小事放大镜 · 为真实读者写 · 读后感 · 观点小喇叭',go:'去发表作品',gk:'letter'};
  else h={t:'写作专家毕业！',b:'你把一篇作品发表给了真实的读者<br>从写清楚，到有章法，到写出自己<br>三阶路，全部走完',go:'回工坊',gk:'home'};
  show(topbar('🎉 升阶啦','')
    +'<div class="cert"><div class="c1">小 作 家 工 坊 · 荣 誉 证 书</div>'
    +'<div class="c2">'+h.t+'</div><div class="c3">'+h.b+'</div>'
    +'<div class="seal">工坊<br>认证</div></div>'
    +'<div class="panel"><button class="btn big" data-act="cer-go" data-k="'+h.gk+'">'+h.go+'</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div></div>'); }
function modCards(list,stage){
  var s='';
  for(var i=0;i<list.length;i++){ var m=list[i];
    var lk=stage&&STAGEMOD[m.k]&&!stageUnlocked(STAGEMOD[m.k]);
    var ds=m.ds;
    if(m.k==='daily') ds=todayDone()?'今天已写 ✔':(dueReviews()?('有 '+dueReviews()+' 句该复习'):m.ds);
    s+='<button class="card '+(lk?'locked':'')+'" data-act="nav" data-k="'+m.k+'">'
      +'<div class="ico">'+(lk?'🔒':m.ico)+'</div><div class="nm">'+m.nm+'</div>'
      +'<div class="ds">'+esc(lk?'完成上一阶代表作解锁':ds)+'</div></button>'; }
  return s; }
function stageLamp(n){
  if(n===1) return '<div class="stagehead on"><h3>第一阶 · 初学者</h3><span class="st">写清楚</span><span class="lamp">✅ 进行中</span></div>';
  if(n===2) return '<div class="stagehead '+(stageUnlocked(2)?'on':'')+'"><h3>第二阶 · 高手</h3><span class="st">有章法 · 写生动</span><span class="lamp">'+(stageUnlocked(2)?'✅ 已解锁':'🔒 完成一篇看图写话解锁')+'</span></div>';
  return '<div class="stagehead '+(stageUnlocked(3)?'on':'')+'"><h3>第三阶 · 专家</h3><span class="st">写出自己</span><span class="lamp">'+(stageUnlocked(3)?'✅ 已解锁':'🔒 一篇短文改出三稿解锁')+'</span></div>'; }
function dueReviews(){ var n=0,t=todayStr();
  for(var i=0;i<prog.sentences.length;i++){ if(prog.sentences[i].next&&prog.sentences[i].next<=t) n++; }
  return n; }
function renderHome(){
  var u2=stageUnlocked(2),u3=stageUnlocked(3),g=hasPub();
  var stagebar='<div class="stagebar">'
    +'<div class="sb on"><span class="b">✏️</span>写清楚</div><span class="ln on"></span>'
    +'<div class="sb '+(u2?'on':'')+'"><span class="b">'+(u2?'🖋️':'🔒')+'</span>有章法</div><span class="ln '+(u3?'on':'')+'"></span>'
    +'<div class="sb '+(u3?'on':'')+'"><span class="b">'+(u3?'🏅':'🔒')+'</span>写出自己</div></div>';
  var tt=todayTen(), ps=powerData(), bars='';
  for(var pi=0;pi<ps.length;pi++) bars+='<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:3px 4px;border-bottom:1px dashed #f0e6d2"><span><b>'+ps[pi].nm+'</b> '+ps[pi].v+'/5</span><span class="gl" style="text-align:right">'+esc(ps[pi].tip)+'</span></div>';
  var mods='';
  if(HMO.open){
    mods=stageLamp(1)+'<div class="grid">'+modCards(MODS,false)+'</div>'
      +stageLamp(2)+'<div class="grid">'+modCards(MODS2,true)+'</div>'
      +stageLamp(3)+'<div class="grid">'+modCards(MODS3,true)+'</div>'; }
  else mods='<div class="gl" style="padding:6px 2px">三阶共 28 个模块已收起。每天点上面的「今日 10 分钟」就够了；想自己挑，再点开全部模块。</div>';
  show('<div class="hero"><h1>✏️ 小作家工坊</h1>'
    +'<div class="sub">写清楚 → 有章法 → 写出自己'+(g?' · 🏅 已毕业':'')+'</div>'
    +'<div class="stats"><span>⭐ '+prog.stars+'</span><span>🔥 连续 '+streak()+' 天</span><span>📦 保险箱 '+prog.vault.length+' 字</span>'+(prog.buddy?'<span>'+prog.buddy.emoji+' '+esc(prog.buddy.name)+'</span>':'')+'</div></div>'
    +stagebar
    +'<button class="bridge" style="margin-top:12px" data-act="nav" data-k="'+tt.key+'">'
    +'<span class="ico">⏱️</span><div><div class="nm">今日 10 分钟 · '+esc(tt.modName)+'</div>'
    +'<div class="ds">最弱是'+esc(tt.nm)+'（'+tt.v+'/5）：'+esc(tt.why)+'</div></div></button>'
    +'<div class="panel"><h3>📡 三力雷达</h3>'+radarHtml()+bars
    +'<div class="gl" style="text-align:center;margin-top:6px">最弱项：'+esc(tt.nm)+'（'+tt.v+'/5）→ 今天先补这一力</div></div>'
    +'<button class="card c3" style="width:100%;display:block" data-act="nav" data-k="works">'
    +'<div style="display:flex;align-items:center;gap:10px"><span style="font-size:28px">🏆</span>'
    +'<div style="flex:1"><div class="nm" style="margin:0">我的作品集</div>'
    +'<div class="ds">'+prog.works.length+' 部作品 · '+prog.sentences.length+' 句小话</div></div></div></button>'
    +'<button class="bridge" style="margin-top:12px" data-act="nav" data-k="pipe">'
    +'<span class="ico">🖼️</span><div><div class="nm">写话流水线 · 第一阶毕业考</div>'
    +'<div class="ds">完成一篇看图写话 → 升入高手阶</div></div></button>'
    +'<div class="panel"><button class="btn ghost big" data-act="home-mods" style="width:100%">'+(HMO.open?'▲ 收起全部 28 个模块':'🧰 全部 28 个模块（已折叠，点开）')+'</button></div>'
    +mods); }

/* ============ 模块一：拼音修理站 ============ */
var DG=null, LS=null, RP=null, PK=null;
var SECN={ini:'声母',fin:'韵母',ztr:'整体认读',tone:'标调'};
function renderPinyinMenu(){
  var weak='';
  if(prog.diag){
    weak='<div class="panel"><h3>🩺 上次体检报告（'+prog.diag.d+'）</h3>';
    for(var s in SECN){ var sc=prog.diag.secs[s];
      weak+='<div class="gl">'+SECN[s]+'：'+sc+'/8 '+(sc>=6?'✅':'⚠️')+'</div>'; }
    if(prog.diag.weak.length) weak+='<div class="weaklist"><div class="wk">弱项：'+prog.diag.weak.map(function(x){return SECN[x];}).join('、')+' —— 建议多玩「听辨游戏」和「看字选拼音」</div></div>';
    else weak+='<div class="fdb ok">四项全部达标，小耳朵很灵！</div>';
    weak+='</div>'; }
  show(topbar('🔧 拼音修理站','⭐ '+prog.stars)
    +'<div class="tip">一次只攻一对：现在专心练 <b>an / ang</b>（班—帮）。听到尾巴带 g 的，嘴巴要张大！</div>'
    +'<div class="panel">'
    +'<button class="btn big" data-act="pmenu" data-k="listen">👂 听辨游戏（10题）</button>'
    +'<div class="btnrow"><button class="btn green" style="flex:1" data-act="pmenu" data-k="repeat">🗣️ 跟读对比</button>'
    +'<button class="btn blue" style="flex:1" data-act="pmenu" data-k="pick">🔤 看字选拼音</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="pmenu" data-k="diag">🩺 全面体检（声母·韵母·整体认读·标调）</button></div>'
    +'</div>'+weak); }

/* --- 全面体检 --- */
function startDiag(){ DG={i:0,right:0,secs:{ini:0,fin:0,ztr:0,tone:0},ans:false}; renderDiagQ(); }
function renderDiagQ(){
  if(DG.i>=WORDS.diag.length){ return renderDiagEnd(); }
  var q=WORDS.diag[DG.i];
  var opts='';
  for(var i=0;i<q.opts.length;i++){
    var lab=q.opts[i];
    if(q.sec==='tone') lab='①②③④'.charAt(i)+'声';
    opts+='<button class="opt py" data-act="dz-opt" data-oi="'+i+'">'+esc(lab)+'</button>'; }
  show(topbar('🩺 全面体检',SECN[q.sec]+' '+(DG.i+1)+'/'+WORDS.diag.length)
    +'<div class="dots">'+dotsHtml(WORDS.diag.length,DG.i)+'</div>'
    +'<div class="panel"><div class="bigword" style="padding:4px 0 8px">'
    +'<button class="btn ghost" data-act="dz-audio">🔊 再听一遍</button> '
    +'<button class="btn ghost" data-act="dz-slow">🐢 慢</button></div>'
    +'<div class="gl" style="text-align:center">听声音，选出正确的'+SECN[q.sec]+'</div>'
    +'<div class="opts">'+opts+'</div>'
    +'<div id="dz-fdb"></div>'
    +'</div>');
  setTimeout(function(){ playWord(q.w); },350); }
function dotsHtml(n,cur){ var s='';
  for(var i=0;i<n;i++) s+='<i class="'+(i<cur?'ok':(i===cur?'on':''))+'"></i>'; return s; }
function dzAns(oi){
  if(DG.ans) return;
  var q=WORDS.diag[DG.i]; DG.ans=true;
  var ok=(oi===q.a);
  if(ok){ DG.right++; DG.secs[q.sec]++; }
  var x=byWord(q.w);
  var lab=q.opts[q.a];
  if(q.sec==='tone') lab='第'+lab+'声';
  var btns=document.querySelectorAll('[data-act="dz-opt"]');
  for(var i=0;i<btns.length;i++){ var b=btns[i];
    if(!b.classList||!b.classList.add) continue;
    if(i===q.a) b.classList.add('right');
    else if(i===oi&&!ok) b.classList.add('wrong'); }
  var fdb=$('#dz-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'答对啦！':'再听一听：是 <b>'+esc(lab)+'</b>')
    +'（'+esc(q.w)+' '+esc(x?x.py:'')+'）</div>'
    +'<div class="btnrow"><button class="btn big" data-act="dz-next">'+(DG.i===WORDS.diag.length-1?'看报告':'下一题')+' ›</button></div>'; }
function dzNext(){ DG.i++; DG.ans=false; renderDiagQ(); }
function renderDiagEnd(){
  var weak=[]; for(var s in SECN) if(DG.secs[s]<6) weak.push(s);
  prog.diag={d:todayStr(),secs:DG.secs,weak:weak}; markToday(); addStars(Math.floor(DG.right/10)); save();
  var html='',s2;
  for(s2 in SECN){ var sc=DG.secs[s2];
    html+='<div class="gl">'+SECN[s2]+'：'+sc+'/8 '+(sc>=6?'✅':'⚠️')+'</div>'; }
  if(weak.length) html+='<div class="weaklist"><div class="wk">弱项：'+weak.map(function(x){return SECN[x];}).join('、')+'</div>'
    +'<div class="wk">多玩「听辨游戏」（练韵母耳朵）和「看字选拼音」（练标调眼睛）</div></div>';
  else html+='<div class="fdb ok">四项全达标，鼻音小耳朵！⭐</div>';
  show(topbar('🩺 体检报告','')
    +'<div class="panel result"><div class="r1">体检完成！</div>'
    +'<div class="r2">'+DG.right+' / '+WORDS.diag.length+'</div>'+html
    +'<div class="btnrow"><button class="btn big" data-act="pmenu" data-k="listen">👂 去练弱项：听辨游戏</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="pinyin">回修理站</button></div></div>'); }

/* --- 听辨游戏 --- */
var NASALTIP={front:'前鼻音：舌尖顶住上牙床，嘴巴收小',back:'后鼻音：舌根抬高，嘴巴张大'};
function startListen(){ LS={i:0,right:0,q:[],ans:false,w:null};
  var pairs=WORDS.listen_pairs||[1,2,3,4,5,6,7,8,9,10];
  var front=[],back=[];
  for(var i=0;i<WORDS.words.length;i++){ var x=WORDS.words[i];
    if(pairs.indexOf(x.pair)>=0){ if(x.nasal==='front') front.push(x.w); else if(x.nasal==='back') back.push(x.w); } }
  LS.front=shuffle(front); LS.back=shuffle(back);
  nextListenQ(); }
function nextListenQ(){
  if(LS.i>=10){ return renderListenEnd(); }
  var isFront=Math.random()<.5;
  var w=isFront?LS.front[LS.i%LS.front.length]:LS.back[LS.i%LS.back.length];
  var pw=wordPartner(w);
  if(!pw){ LS.i++; return nextListenQ(); }
  LS.w=w; LS.pw=pw; LS.ans=false;
  renderListenQ(); }
function renderListenQ(){
  var two=shuffle([LS.w,LS.pw]);
  var btns='';
  for(var i=0;i<2;i++){ var x=byWord(two[i]);
    btns+='<button class="pairbtn" data-act="ls-opt" data-c="'+esc(two[i])+'">'+esc(two[i])+'<small>'+esc(x?x.gloss:'')+'</small></button>'; }
  show(topbar('👂 听辨游戏',LS.i+1+' / 10 · 对 '+LS.right)
    +'<div class="dots">'+dotsHtml(10,LS.i)+'</div>'
    +'<div class="panel"><div class="bigword" style="padding:0 0 4px">'
    +'<button class="btn ghost" data-act="ls-audio" data-w="'+esc(LS.w)+'">🔊 再听一遍</button> '
    +'<button class="btn ghost" data-act="ls-slow" data-w="'+esc(LS.w)+'">🐢 慢</button></div>'
    +'<div class="gl" style="text-align:center;margin-bottom:4px">听到的是哪个字？点它！</div>'
    +'<div class="pairbtns">'+btns+'</div>'
    +'<div id="ls-fdb"></div>'
    +'<div class="btnrow"><button class="btn ghost" style="flex:1" data-act="ls-again">🎧 两个连着听对比</button></div>'
    +(LS.ans?'<div class="btnrow"><button class="btn big" data-act="ls-next">'+(LS.i===9?'看成绩':'下一题')+' ›</button></div>':'')
    +'</div>');
  setTimeout(function(){ playWord(LS.w); },350); }
function lsAns(c){
  if(LS.ans) return; LS.ans=true;
  var ok=(c===LS.w); if(ok) LS.right++;
  var x=byWord(LS.w), y=byWord(LS.pw);
  var fdb=$('#ls-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'
    +(ok?'耳朵真灵！':'是 <b style="font-size:20px">'+esc(LS.w)+'</b> 哦')+'：'+esc(LS.w)+' '+esc(x?x.py:'')+'（'+NASALTIP[x?x.nasal:'front']+'）<br>'
    +esc(LS.pw)+' '+esc(y?y.py:'')+'（'+NASALTIP[y?y.nasal:'back']+'）</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ls-next">'+(LS.i===9?'看成绩':'下一题')+' ›</button></div>';
  var btns=document.querySelectorAll('[data-act="ls-opt"]');
  for(var i=0;i<btns.length;i++){ var b=btns[i];
    if(b.getAttribute) { if(b.getAttribute('data-c')===LS.w) b.classList.add('right');
      else if(b.getAttribute('data-c')===c&&!ok) b.classList.add('wrong'); } } }
function renderListenEnd(){
  var st=LS.right>=8?3:(LS.right>=6?2:1);
  if(LS.right>prog.listen.best) prog.listen.best=LS.right;
  prog.listen.done++; markToday(); addStars(st); save();
  show(topbar('👂 听辨成绩','')
    +'<div class="panel result"><div class="r1">听辨完成！</div>'
    +'<div class="r2">'+LS.right+' / 10</div>'
    +'<div class="stars">'+new Array(st+1).join('⭐')+'</div>'
    +'<div class="gl">'+(LS.right>=8?'小耳朵已经能分清 an / ang 了！':'多听几轮，耳朵会越来越灵。记住：带 g 的嘴巴张大！')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="pmenu" data-k="listen">🔁 再来一轮</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="pinyin">回修理站</button></div></div>'); }

/* --- 跟读对比 --- */
var REC={ok:false,mr:null,blob:null,active:false,chunks:[]};
try{ REC.ok=!!(window.MediaRecorder&&navigator.mediaDevices&&navigator.mediaDevices.getUserMedia); }catch(e){}
function startRepeat(){
  var list=[];
  for(var i=0;i<WORDS.words.length;i++){ var x=WORDS.words[i];
    if((WORDS.listen_pairs||[]).indexOf(x.pair)>=0&&x.nasal) list.push(x); }
  RP={i:0,list:list,shadowOn:false,shadowDone:false,t1:null,t2:null};
  REC.blob=null; renderRepeat(); }
function renderRepeat(){
  var w=RP.list[RP.i];
  show(topbar('🗣️ 跟读对比','已练 '+(RP.i+1)+'/'+RP.list.length)
    +'<div class="panel"><div class="bigword"><div class="zi">'+esc(w.w)+'</div>'
    +'<div class="py">'+esc(w.py)+'</div><div class="gs">'+esc(w.gloss)+' · '+(w.nasal==='front'?'前鼻音（嘴巴收小）':'后鼻音（嘴巴张大）')+'</div></div>'
    +'<div class="rec-row"><button class="btn ghost" data-act="rp-play">🔊 听</button>'
    +'<button class="btn ghost" data-act="rp-slow">🐢 慢</button>'
    +(recOK()?'<button class="btn blue" data-act="rp-judge">🎤 测耳朵</button>':'')+'</div>'
    +'<div id="rp-judge" style="margin-top:6px"></div>'
    +'<div class="rec-row">'
    +(REC.ok
      ?(REC.active
        ?'<button class="btn-rec recording" data-act="rp-rec">⏹️</button><span class="gl">录音中…说完点一下停止</span>'
        :'<button class="btn-rec" data-act="rp-rec">⏺️</button><span class="gl">点一下录，再点停止</span>')
      :'<div style="width:100%"><button class="btn green" style="width:100%" data-act="rp-shadow">🥷 没有麦克风？影子跟读：听 → 嘴里读 → 再听</button>'
        +(RP.shadowOn?'<div class="shadowring">👄 大声跟读！</div>':'')
        +(RP.shadowDone?'<div class="gl" style="text-align:center">刚才读得像吗？像就下一个 👇</div>':'')+'</div>')
    +'</div>'
    +(REC.ok&&REC.blob?'<div class="rec-row"><button class="btn green" data-act="rp-mine">▶️ 听我的</button>'
      +'<button class="btn blue" data-act="rp-cmp">🎯 比一比</button></div>':'')
    +'<div class="rec-row"><button class="btn ghost" data-act="rp-prev">‹ 上一个</button>'
    +'<button class="btn" data-act="rp-next">会了，下一个 ›</button></div>'
    +'</div>'); }
function rpRec(){
  if(!REC.ok) return;
  if(REC.active){ if(REC.mr&&REC.mr.state!=='inactive') REC.mr.stop(); return; }
  navigator.mediaDevices.getUserMedia({audio:true}).then(function(stream){
    REC.chunks=[]; REC.blob=null;
    REC.mr=new MediaRecorder(stream);
    REC.mr.ondataavailable=function(e){ if(e.data&&e.data.size) REC.chunks.push(e.data); };
    REC.mr.onstop=function(){
      REC.blob=new Blob(REC.chunks,{type:REC.mr.mimeType||'audio/webm'});
      REC.active=false;
      try{ stream.getTracks().forEach(function(t){t.stop();}); }catch(e){}
      if(viewNow.k==='pinyin') renderRepeat(); };
    REC.mr.start(); REC.active=true;
    setTimeout(function(){ if(REC.active&&REC.mr&&REC.mr.state!=='inactive') REC.mr.stop(); },4000);
    renderRepeat();
  }).catch(function(){ REC.ok=false; renderRepeat(); }); }
function playMine(){ if(REC.blob){ try{ var ma=new Audio(URL.createObjectURL(REC.blob));
  var pr=ma.play(); if(pr&&pr.catch) pr.catch(function(){}); }catch(e){} } }
function rpShadow(){
  var w=RP.list[RP.i];
  if(RP.t1){ clearTimeout(RP.t1); RP.t1=null; }
  if(RP.t2){ clearTimeout(RP.t2); RP.t2=null; }
  RP.shadowDone=false; playWord(w.w);
  RP.shadowOn=true; renderRepeat();
  RP.t1=setTimeout(function(){
    RP.shadowOn=false; RP.shadowDone=true; playWord(w.w); renderRepeat();
  },2600); }

/* --- 看字选拼音 --- */
function startPick(){
  var pool=[];
  for(var i=0;i<WORDS.words.length;i++){ var x=WORDS.words[i];
    if((WORDS.listen_pairs||[]).indexOf(x.pair)>=0&&x.nasal) pool.push(x); }
  pool=shuffle(pool).slice(0,10);
  PK={i:0,right:0,list:[],ans:false};
  for(var j=0;j<pool.length;j++){ PK.list.push(mkPick(pool[j])); }
  renderPickQ(); }
function mkPick(x){
  var dt=deTone(x.py);
  var opts=[x.py];
  var ppart=nasalPartner(dt.p);
  if(ppart) opts.push(retone(ppart,dt.t));
  opts.push(retone(dt.p,dt.t%4+1));
  opts.push(retone(dt.p,(dt.t+2)%4+1));
  var uniq=[],h={};
  for(var i=0;i<opts.length;i++){ if(!h[opts[i]]){ h[opts[i]]=1; uniq.push(opts[i]); } }
  uniq=shuffle(uniq);
  return {w:x.w,opts:uniq,a:uniq.indexOf(x.py)}; }
function renderPickQ(){
  if(PK.i>=PK.list.length) return renderPickEnd();
  var q=PK.list[PK.i];
  var opts='';
  for(var i=0;i<q.opts.length;i++)
    opts+='<button class="opt py" data-act="pk-opt" data-oi="'+i+'">'+esc(q.opts[i])+'</button>';
  show(topbar('🔤 看字选拼音',PK.i+1+' / '+PK.list.length)
    +'<div class="dots">'+dotsHtml(PK.list.length,PK.i)+'</div>'
    +'<div class="panel"><div class="bigword"><div class="zi">'+esc(q.w)+'</div>'
    +'<div class="gs">'+esc(wordGloss(q.w))+' · 它的拼音是？</div></div>'
    +'<div class="opts">'+opts+'</div><div id="pk-fdb"></div></div>'); }
function pkAns(oi){
  if(PK.ans) return; PK.ans=true;
  var q=PK.list[PK.i], ok=(oi===q.a);
  if(ok) PK.right++;
  playWord(q.w);
  var fdb=$('#pk-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'对了！':'它是 <b>'+esc(q.opts[q.a])+'</b>')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="pk-next">'+(PK.i===PK.list.length-1?'看成绩':'下一题')+' ›</button></div>';
  var btns=document.querySelectorAll('[data-act="pk-opt"]');
  for(var i=0;i<btns.length;i++){ if(i===q.a) btns[i].classList.add('right');
    else if(i===oi&&!ok) btns[i].classList.add('wrong'); } }
function renderPickEnd(){
  var st=PK.right>=8?3:(PK.right>=6?2:1);
  addStars(st); markToday(); save();
  show(topbar('🔤 成绩','')
    +'<div class="panel result"><div class="r1">看字选拼音</div>'
    +'<div class="r2">'+PK.right+' / '+PK.list.length+'</div>'
    +'<div class="stars">'+new Array(st+1).join('⭐')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="pmenu" data-k="pick">🔁 再来一轮</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="pinyin">回修理站</button></div></div>'); }

/* ============ 模块二：标点警察 ============ */
var PZ={i:0,right:0,sel:null,fill:null};
var TYPEN={judge:'画面切换',fill:'补给标点',choose:'火眼金睛'};
var CHEAT=[['，','话没说完，喘口气'],['。','一件事说完了'],['？','问问题'],['！','感情强烈'],['：“','谁开口说话'],['”','话说完了'],['——','声音拉长 / 解释']];
function renderPunctIntro(){
  PZ.i=0; PZ.right=0;
  var rows='';
  for(var i=0;i<CHEAT.length;i++)
    rows+='<span class="chip" style="font-size:16px"><b>'+CHEAT[i][0]+'</b> '+CHEAT[i][1]+'</span>';
  show(topbar('👮 标点警察','最好成绩 '+prog.punct.best+'/20')
    +'<div class="tip">破案口诀：句号不是“写完了”，是<b>画面换了</b>。用手指读，逗号停一停，问自己：还是同一件事吗？</div>'
    +'<div class="panel"><h3>警官手册</h3><div class="chips">'+rows+'</div></div>'
    +'<div class="panel"><button class="btn big" data-act="pz-start">🚨 开始巡逻（20 关）</button></div>'); }
function renderPunctQ(){
  var q=PUNCT.q[PZ.i];
  var head=topbar('👮 标点警察','第 '+(PZ.i+1)+'/20 关 · '+TYPEN[q.type])
    +'<div class="dots">'+dotsHtml(20,PZ.i)+'</div>';
  if(q.type==='judge'){
    show(head+'<div class="panel">'
      +'<div class="gl" style="text-align:center">读一读：中间停一下，画面换了吗？</div>'
      +'<div class="punct-text" style="margin-top:8px">'+esc(q.pre)+'<span class="slot blank">＿</span>'+esc(q.post)+'</div>'
      +'<div class="judgebtns"><button class="opt" data-act="pz-j" data-k="，">，<small style="display:block;font-size:13px">同一件事</small></button>'
      +'<button class="opt" data-act="pz-j" data-k="。">。<small style="display:block;font-size:13px">画面换了</small></button></div>'
      +'<div id="pz-fdb"></div></div>'); }
  else if(q.type==='fill'){
    PZ.fill={placed:new Array(q.slots.length),done:false};
    show(head+'<div class="panel">'
      +'<div class="gl" style="text-align:center">先点下面的标点，再点空格放进去</div>'
      +'<div class="punct-text" style="margin-top:8px">'+fillHtml(q)+'</div>'
      +'<div class="pal" id="pz-pal">'+palHtml(q)+'</div>'
      +'<div id="pz-fdb"></div>'
      +'<div class="btnrow"><button class="btn big" data-act="pz-done">✔️ 都放好了，交卷</button></div></div>'); }
  else{
    var opts='';
    for(var i=0;i<q.opts.length;i++)
      opts+='<button class="opt" style="grid-column:1/-1;text-align:left;font-size:17px;padding:12px 14px" data-act="pz-c" data-oi="'+i+'">'+String.fromCharCode(65+i)+'．'+esc(q.opts[i])+'</button>';
    show(head+'<div class="panel"><h3>'+esc(q.ask)+'</h3>'
      +'<div class="opts" style="grid-template-columns:1fr">'+opts+'</div><div id="pz-fdb"></div></div>'); } }
function fillHtml(q){
  var s='',i;
  var ns=q.slots.length;
  for(i=0;i<q.parts.length;i++){
    s+=esc(q.parts[i]);
    if(i<q.parts.length-1) s+=slotHtml(q,i);
    else if(q.end) s+=slotHtml(q,i); }
  return s; }
function slotHtml(q,idx){
  var v=PZ.fill&&PZ.fill.placed[idx];
  var cls='slot';
  if(PZ.fill&&PZ.fill.done){
    if(q.slots[idx].accept.indexOf(v)>=0) cls+=' ok'; else cls+=' bad'; }
  if(!v) cls+=' blank';
  return '<button class="'+cls+'" data-act="pz-slot" data-i="'+idx+'">'+(v?esc(v):'＿')+'</button>'; }
function palHtml(q){
  var s='';
  for(var i=0;i<q.pal.length;i++){
    var on=(PZ.sel===q.pal[i])?' on':'';
    s+='<button class="pt'+on+'" data-act="pz-pal" data-t="'+esc(q.pal[i])+'">'+esc(q.pal[i])+'</button>'; }
  return s; }
function pzJudge(k){
  var q=PUNCT.q[PZ.i], ok=(k===q.a);
  if(ok) PZ.right++;
  var fdb=$('#pz-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'破案正确！':'应该用 <b>'+esc(q.a)+'</b>。')+' '+esc(q.why||'')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="pz-next">'+(PZ.i===19?'看报告':'下一关')+' ›</button></div>'; }
function pzChoose(oi){
  var q=PUNCT.q[PZ.i], ok=(oi===q.a);
  if(ok) PZ.right++;
  var fdb=$('#pz-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'答对啦！':'正确答案是 '+String.fromCharCode(65+q.a)+'。')+' '+esc(q.why||'')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="pz-next">'+(PZ.i===19?'看报告':'下一关')+' ›</button></div>';
  var btns=document.querySelectorAll('[data-act="pz-c"]');
  for(var i=0;i<btns.length;i++){ if(i===q.a) btns[i].classList.add('right');
    else if(i===oi&&!ok) btns[i].classList.add('wrong'); } }
function pzDone(){
  var q=PUNCT.q[PZ.i];
  if(q.type!=='fill'||PZ.fill.done) return;
  for(var i=0;i<q.slots.length;i++)
    if(!PZ.fill.placed[i]){ alert('还有空格没放标点哦'); return; }
  PZ.fill.done=true;
  var all=true;
  for(var j=0;j<q.slots.length;j++)
    if(q.slots[j].accept.indexOf(PZ.fill.placed[j])<0) all=false;
  if(all) PZ.right++;
  PZ.fill.right=all;
  /* 重画填空区显示对错 */
  var txt=$('.punct-text');
  if(txt) txt.innerHTML=fillHtml(q);
  var pal=$('#pz-pal');
  if(pal) pal.style.display='none';
  var fdb=$('#pz-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(all?'ok':'no')+'">'+(all?'全部正确！':'红色的不对，正确答案已经亮出来啦（绿的）')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="pz-next">'+(PZ.i===19?'看报告':'下一关')+' ›</button></div>'; }
function renderPunctEnd(){
  if(PZ.right>prog.punct.best) prog.punct.best=PZ.right;
  prog.punct.done++; markToday();
  var st=PZ.right>=18?3:(PZ.right>=14?2:1);
  addStars(st); save();
  show(topbar('👮 巡逻报告','')
    +'<div class="panel result"><div class="r1">巡逻结束！</div>'
    +'<div class="r2">'+PZ.right+' / 20</div>'
    +'<div class="stars">'+new Array(st+1).join('⭐')+'</div>'
    +'<div class="gl">'+(PZ.right>=18?'标点神探！句子的小鞋都穿对了。':'记住口诀：画面换了才用句号。再来一轮冲神探！')+'</div>'
    +moveBox('punct')
    +'<div class="btnrow"><button class="btn big" data-act="pz-start">🔁 再巡逻一轮</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div></div>'); }

/* ============ 模块三：今日一句 ============ */
var DL=null;
function todayDone(){ var t=todayStr();
  for(var i=0;i<prog.sentences.length;i++) if(prog.sentences[i].d===t) return true;
  return false; }
function newDL(){ var t=todayStr();
  var seed=new Date().getDate()+prog.sentences.length;
  DL={p:DAILY.prompts[seed%DAILY.prompts.length],step:0,checks:[false,false,false,false],speak:'',draft:''}; }
function renderDaily(){
  if(!DL) newDL();
  var due=[],t=todayStr(),i;
  for(i=prog.sentences.length-1;i>=0;i--){
    var r=prog.sentences[i];
    if(r.next&&r.next<=t) due.push(r); }
  var dueHtml='';
  if(due.length){
    dueHtml='<div class="panel"><h3>🔁 旧句子复习（'+due.length+' 句到期）</h3>';
    for(i=0;i<Math.min(due.length,3);i++){ (function(r){
      dueHtml+='<div class="hist"><div class="hrow"><div style="font-size:17px">'+esc(r.text)+'</div>'
        +'<div class="meta">'+r.d+' 写的 · 出声读一遍就是复习</div>'
        +'<div class="btnrow"><button class="btn green" data-act="dl-rev" data-i="'+prog.sentences.indexOf(r)+'">✔️ 读过了</button></div>'
        +'</div></div>'; })(due[i]); }
    dueHtml+='</div>'; }
  if(DL.step===0){
    var speak='';
    if(recOK()){
      if(DL.speak==='on')
        speak='<div class="dicta-box rec" id="dl-live">'+(esc(DL.draft)||'<span class="ph">听着呢…大声说吧</span>')+'</div>'
          +'<div class="btnrow"><button class="btn green big" data-act="dl-dict">✔️ 说完了</button></div>';
      else if(DL.speak==='done')
        speak='<div class="dicta-box">🎙️ '+esc(DL.draft)+'</div>'
          +'<div class="btnrow"><button class="btn green big" data-act="dl-said">就用它去写 ›</button>'
          +'<button class="btn ghost" data-act="dl-dict">🔄 重新说</button></div>';
      else
        speak='<div class="btnrow"><button class="btn blue big" data-act="dl-dict">🎙️ 说给工坊听（自动记下来）</button></div>'; }
    show(topbar('🌱 今日一句','先说，后写')
      +'<div class="prompt"><div class="plus">今天的小话</div>'
      +'<div class="who">'+esc(DL.p.who)+'</div><div class="plus">＋</div>'
      +'<div class="what">'+esc(DL.p.what)+'</div></div>'
      +'<div class="tip">先大声把这句话说完整'+(prog.buddy?'——就当讲给 '+esc(prog.buddy.name)+' 听':'（可以说得比题目更长）')+'，说顺了再动笔。</div>'
      +(DL.p.tip?'<div class="tip">✍️ '+esc(DL.p.tip)+'</div>':'')
      +speak
      +'<div class="btnrow"><button class="btn big" data-act="dl-said">'+(DL.speak==='done'?'不用录音稿，直接写':'🗣️ 我说完了，去写')+'</button>'
      +'<button class="btn ghost big" data-act="dl-change" style="margin-top:8px">🔄 换一个题目</button></div>'
      +'<div class="btnrow"><button class="btn blue big" data-act="dl-free" style="margin-top:8px">✍️ 自由写一句（想写什么就写什么）</button></div>'
      +dueHtml); }
  else if(DL.step===1){
    show(topbar('🌱 今日一句','第 2 步 · 写')
      +'<div class="prompt" style="padding:10px"><div class="gl" style="text-align:center">'+esc(DL.p.who)+' ＋ '+esc(DL.p.what)+'</div></div>'
      +(DL.p.tip?'<div class="tip">✍️ '+esc(DL.p.tip)+'</div>':'')
      +'<div class="panel"><textarea class="ta" id="dl-text" placeholder="把刚才说的写下来。不会写的字先用拼音，写完去 📦 生字保险箱查！">'+esc(DL.draft||'')+'</textarea>'
      +'<div class="btnrow"><button class="btn ghost" data-act="dl-vault" style="flex:1">📦 顺手查个字</button></div>'
      +'<div class="btnrow"><button class="btn big" data-act="dl-w">下一步 · 自查 ›</button></div></div>'
      +dueHtml); }
  else if(DL.step===2){
    var txt=(($('#dl-text')&&$('#dl-text').value)||DL.text||'');
    DL.text=txt;
    var endOk=/[。！？]$/.test(txt.trim());
    show(topbar('🌱 今日一句','第 3 步 · 出声自查')
      +'<div class="panel"><div class="punct-text" style="font-size:22px;text-align:center">'+esc(txt)+'</div>'
      +'<div class="checkrow '+(DL.checks[0]?'on':'')+'" data-act="dl-check" data-i="0"><span class="box">✓</span>我用手指着，出声读了一遍</div>'
      +'<div class="checkrow '+(DL.checks[1]?'on':'')+'" data-act="dl-check" data-i="1"><span class="box">✓</span>句末的标点（。！？）写上了</div>'
      +'<div class="checkrow '+(DL.checks[2]?'on':'')+'" data-act="dl-check" data-i="2"><span class="box">✓</span>每句话都完整（有谁＋干什么）</div>'
      +'<div class="checkrow '+(DL.checks[3]?'on':'')+'" data-act="dl-check" data-i="3"><span class="box">✓</span>不会写的字都解决了（拼音/📦查过）</div>'
      +(endOk?'':'<div class="tip">咦，这句还没穿小鞋——句末的 。！？ 呢？</div>')
      +'<div class="btnrow"><button class="btn big" data-act="dl-done">🎉 写好啦</button></div></div>'
      +dueHtml); }
  else{
    var s=DL.stars;
    show(topbar('🌱 今日一句','完成')
      +'<div class="panel result"><div class="stars">'+new Array(s+1).join('⭐')+'</div>'
      +'<div class="r1">'+(s>=3?'满分小作家！':(s===2?'很棒的一句！':'写出来就是胜利！'))+'</div>'
      +'<div class="gl">明天它会出现在「复习」里，出声读一遍就能再得 ⭐</div>'
      +'<div class="btnrow"><button class="btn ghost big" data-act="dl-new">➕ 今天再写一句（选做）</button></div>'
      +'<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div></div>'); }
}
function dlDone(){
  var txt=(DL.text||'').trim();
  var endOk=/[。！？]$/.test(txt);
  var s=1+(endOk?1:0)+(txt.replace(/[，。！？、：；“”…—]/g,'').length>=12?1:0);
  DL.stars=s;
  var rec={d:todayStr(),text:txt,who:DL.free?'自由写':DL.p.who,what:DL.free?(DL.p.what||'自由小话'):DL.p.what,ivl:1,next:dateOff(todayStr(),1),stars:s};
  prog.sentences.push(rec);
  markToday(); addStars(1); save();
  DL.step=3; renderDaily(); }
function dlReview(i){
  var r=prog.sentences[i];
  if(!r||r.next>todayStr()) return;
  r.box=Math.min(4,(r.box||1)+1);
  adaptiveNext(r);
  addStars(1); save();
  renderDaily(); }

/* ============ 模块四：写话流水线 ============ */
var WP={scene:null,pic:null,step:1,ans:{},cards:[],focus:0,said:false,timer:0,timerId:null,read:{},peak:2,cops:[false,false,false,false]};
function renderPipeHome(){
  WP.scene=null; WP.pic=null; WP.step=1; WP.read={}; WP.speak=''; WP.peak=2; WP.cops=[false,false,false,false]; WP.pick=null; WP.mats=null; WP.frameKind=null;
  var pn=PIPE.scenes.length;
  var pd=new Date(), pday=Math.floor((pd.getTime()-pd.getTimezoneOffset()*60000)/86400000);
  var pbase=((pday%pn)+PIPE_ROT)%pn;
  var cards='';
  for(var i=0;i<pn;i++){ var sc=PIPE.scenes[(pbase+i)%pn];
    cards+='<button class="scenebox" style="margin-bottom:12px" data-act="pp-scene" data-id="'+sc.id+'">'
      +sc.svg+'<div style="padding:8px 12px;font-weight:700;font-size:15px">🖼️ '+esc(sc.name)+'<span class="gl" style="float:right">去写话 ›</span></div></button>'; }
  show(topbar('🖼️ 写话流水线','看 · 想 · 说 · 写 · 读')
    +'<div class="tip">八步走，每一步都小到不会失败。这是<b>第二阶</b>的核心装备。共 '+pn+' 张图，每天轮换一批，也可以点「换一批」。</div>'
    +'<div class="btnrow"><button class="btn ghost" style="flex:1" data-act="pp-scenes">🔄 换一批场景</button></div>'
    +cards
    +'<div class="panel"><label class="gl" style="display:block;margin-bottom:6px">📷 也可以用爸爸妈妈手机拍的照片：</label>'
    +'<input type="file" accept="image/*" id="pp-file" style="font-size:13px">'
    +'<div class="gl" style="margin-top:4px">选好照片后自动进入第一步（照片只保存在这台设备上）</div></div>');
  bindPipeFile(); }
function bindPipeFile(){
  var f=$('#pp-file');
  if(!f||!f.addEventListener) return;
  f.addEventListener('change',function(){
    var file=f.files&&f.files[0];
    if(!file) return;
    var fr=new FileReader();
    fr.onload=function(){
      var img=new Image();
      img.onload=function(){
        try{
          var w=Math.min(520,img.width), h=Math.round(img.height*w/img.width);
          var cv=document.createElement('canvas'); cv.width=w; cv.height=h;
          cv.getContext('2d').drawImage(img,0,0,w,h);
          WP.pic=cv.toDataURL('image/jpeg',.72);
        }catch(e){ WP.pic=fr.result; }
        WP.scene={id:'_up',name:'我的照片',svg:''};
        WP.step=1; WP.ans={}; WP.cards=[]; WP.read={}; WP.said=false; WP.pick=null; WP.mats=null; WP.frameKind=null;
        renderPipeStep(); };
      img.onerror=function(){ WP.pic=fr.result; WP.scene={id:'_up',name:'我的照片',svg:''}; WP.step=1; WP.cards=[]; WP.ans={}; WP.pick=null; WP.mats=null; WP.frameKind=null; renderPipeStep(); };
      img.src=fr.result; };
    fr.readAsDataURL(file); }); }
var STEPNAME=['整体看','找要素','想','说','选材','写','读','起标题'];
function materialPool(){
  var out=[], seen={}, i, j;
  function add(t,tag){ t=String(t||'').trim(); if(!t||seen[t]||out.length>=12) return; seen[t]=1; out.push({t:t,tag:tag||''}); }
  if(prog.senseBank&&prog.senseBank.lines) for(i=0;i<prog.senseBank.lines.length&&i<4;i++) add(prog.senseBank.lines[i],'素材卡');
  var dn=0;
  for(i=0;i<prog.works.length&&dn<4;i++){ var w=prog.works[i];
    if(w&&w.type==='craft'&&w.meta&&w.meta.diary&&w.sents){
      for(j=0;j<w.sents.length&&dn<4;j++){ var ds=String(w.sents[j]||'').trim(); if(ds.length<4) continue; add(ds,'日记'); dn++; } } }
  for(i=prog.sentences.length-1,dn=0;i>=0&&dn<2;i--){ add(prog.sentences[i].text,'今日一句'); dn++; }
  if(WP.ans){ add(WP.ans.event,'这件事'); add(WP.ans.think,'这件事'); add(WP.ans.say,'这件事'); add(WP.ans.cause,'这件事'); }
  var presets=['那天早上，我背起书包走出门。','到了地方，人可真不少。','关键时刻，我的心怦怦直跳。','回家的路上，天边的云红红的。','妈妈笑着说："慢点，别急。"'];
  for(i=0;i<presets.length;i++) add(presets[i],'预设句');
  return out; }
function skeletonHtml(){
  var sents=collectSents(), all=sents.join('');
  var cause=!!(WP.ans&&WP.ans.cause)||/因为|由于|原来|正好|为了|所以/.test(all);
  var body=sents.length>=3;
  var end=sents.length>0&&/最后|终于|后来|结果|回家|结束|于是|就这样|晚上|这天/.test(sents[sents.length-1]);
  var twist=/可是|但是|突然|忽然|没想到|却|不料|谁知|这时/.test(all);
  var paras=sents.length>=3;
  var items=[['起因',cause,'用一句“因为……”交代为什么会发生'],['经过',body,'至少写三句：先怎样、再怎样'],['结果',end,'最后一句写清楚事情怎么样了'],['波折',twist,'加一处“可是/突然/没想到”，事情就拐了个弯'],['分段',paras,'开头、经过、结尾分三层写']];
  var miss=0, h='<div class="panel"><h3>🦴 骨架完整度自查</h3>';
  for(var i=0;i<items.length;i++){ var ok=items[i][1];
    if(!ok) miss++;
    h+='<div class="gl" style="padding:4px 0;font-size:14px">'+(ok?'✅':'💡')+' <b>'+items[i][0]+'</b>'+(ok?'':'：'+esc(items[i][2]))+'</div>'; }
  h+='<div class="gl" style="margin-top:6px">'+(miss?'💡 不是非得改，先看看哪一条可以补上。':'💪 骨架完整，读起来一定清楚！')+'</div></div>';
  return h; }
function mountainHtml(){
  var xs=[50,150,230,310,410], ys=[96,58,18,58,96], names=['开头','起因','怎么做','说什么','结尾'];
  var pts='', dots='', i, has, fill;
  for(i=0;i<5;i++){ pts+=(i?' ':'')+xs[i]+','+ys[i]; }
  for(i=0;i<5;i++){
    has=WP.cards[i]&&WP.cards[i].text.trim();
    fill=(WP.peak===i)?'#d0652c':(has?'#ffb367':'#e4dbc8');
    dots+='<circle cx="'+xs[i]+'" cy="'+ys[i]+'" r="'+(WP.peak===i?9:7)+'" fill="'+fill+'" stroke="#fff" stroke-width="2"/>';
    if(WP.peak===i) dots+='<text x="'+xs[i]+'" y="'+(ys[i]-16)+'" text-anchor="middle" font-size="14">🚩</text>';
    dots+='<text x="'+xs[i]+'" y="114" text-anchor="middle" font-size="11" fill="#8a6d3b">'+names[i]+'</text>'; }
  return '<svg viewBox="0 0 460 120" style="width:100%;display:block;margin:4px 0 2px">'
    +'<polyline points="'+pts+',460,116 0,116" fill="#fdf3dd" stroke="none" opacity="0.7"/>'
    +'<polyline points="'+pts+'" fill="none" stroke="#d8c9a8" stroke-width="3"/>'
    +dots+'</svg>'
    +'<div class="gl" style="text-align:center;margin-bottom:4px">⛰️ 点卡片标题旁的按钮，把最精彩的一幕标成山顶</div>'; }
function copsHtml(){
  var items=['每句话都完整（有谁＋干什么）','标点都穿了小鞋（。！？）','没有重复啰嗦的词','不会写的字都解决了（拼音/📦）'];
  var s='';
  for(var i=0;i<items.length;i++)
    s+='<div class="checkrow '+(WP.cops[i]?'on':'')+'" data-act="pp-cops" data-i="'+i+'"><span class="box">✓</span>'+items[i]+'</div>';
  return s; }
function renderPipeStep(){
  var head=topbar('🖼️ 写话流水线','第 '+WP.step+'/'+STEPNAME.length+' 步 · '+STEPNAME[WP.step-1])
    +'<div class="dots">'+dotsHtml(STEPNAME.length,WP.step-1)+'</div>'
    +(WP.step>1?'<div style="text-align:center;margin:-6px 0 6px"><button class="btn ghost" style="padding:4px 14px;font-size:13px" data-act="pp-prev">‹ 回上一步改改</button></div>':'');
  if(WP.step===1) return show(head+pipePic('')+'<div class="panel">'
    +'<div class="gl" style="text-align:center">先别抠细节，整体看一眼：图上有谁？在干什么？</div>'
    +'<div class="field" style="margin-top:10px"><label>🙋 图上有谁？</label><input type="text" id="pp-who" value="'+esc(WP.ans.who||'')+'" placeholder="例如：小红和一只小狗"></div>'
    +'<div class="field"><label>🎯 他们在干什么？</label><input type="text" id="pp-what" value="'+esc(WP.ans.what||'')+'" placeholder="例如：放风筝"></div>'
    +'<div class="btnrow"><button class="btn ghost" style="flex:1" data-act="pp-sense">👓 用五感观察再看一眼</button></div>'
    +'<div class="btnrow"><button class="btn big" data-act="pp-next">想好啦 ›</button></div></div>');
  if(WP.step===2){
    var H=(WP.scene&&WP.scene.hints)||{};
    var a=WP.ans;
    var hTime=H.time||[], hPlace=H.place||[], hPeople=H.people||[], hEvent=H.event||[];
    if(!a.time&&hTime.length) a.time=hTime[0];
    if(!a.place&&hPlace.length) a.place=hPlace[0];
    if(!a.event&&hEvent.length) a.event=hEvent[0];
    var rows=chipRow('⏰ 时间',hTime,a.time,'time',true)+chipRow('📍 地点',hPlace,a.place,'place',true)
      +chipRow('🙋 人物',hPeople,a.who,'who',true)+chipRow('🎯 事情',hEvent,a.event,'event',true);
    return show(head+pipePic('')+'<div class="panel">'+rows
      +'<div class="tip">'+(hTime.length?'找齐四要素，句子就有了骨架。（点一个最合适的，也可以自己说一个让家长帮忙填）':'这张照片没有提示，自己想一想：什么时候、在哪里、有谁、在干什么，填在下面。')+'</div>'
      +'<div class="btnrow"><button class="btn big" data-act="pp-next">要素找齐 ›</button></div></div>'); }
  if(WP.step===3){
    var causes=(WP.scene&&WP.scene.hints&&WP.scene.hints.cause)||[];
    var ch='';
    for(var i=0;i<causes.length;i++)
      ch+='<span class="chip" data-act="pp-cause" data-t="'+esc(causes[i])+'">'+esc(causes[i])+'</span>';
    return show(head+pipePic('')+'<div class="panel">'
      +'<div class="gl" style="text-align:center">画面外的事情，要靠小脑袋想出来</div>'
      +'<div class="field" style="margin-top:10px"><label>❓ 起因：这件事为什么发生？</label>'+ch
      +'<input type="text" id="pp-cause" value="'+esc(WP.ans.cause||'')+'" placeholder="'+(causes.length?'选上面的，或自己写':'自己写一写，例如：想去玩、想帮忙、不小心')+'"></div>'
      +'<div class="field"><label>💭 他心里在想什么？</label><input type="text" id="pp-think" value="'+esc(WP.ans.think||'')+'" placeholder="例如：风筝飞得再高点吧！"></div>'
      +'<div class="field"><label>💬 有人说了什么话？</label><input type="text" id="pp-say" value="'+esc(WP.ans.say||'')+'" placeholder="例如：妹妹喊：飞高点！"></div>'
      +'<div class="btnrow"><button class="btn big" data-act="pp-next">都想好了 ›</button></div></div>'); }
  if(WP.step===4){
    var spk='';
    if(recOK()){
      if(WP.speak==='on')
        spk='<div class="dicta-box rec">'+(esc(WP.ans.spoken)||'<span class="ph">听着呢…从头说到尾吧</span>')+'</div>'
          +'<div class="btnrow"><button class="btn green big" data-act="pp-dict">✔️ 说完了</button></div>';
      else if(WP.speak==='done')
        spk='<div class="dicta-box">🎙️ '+esc(WP.ans.spoken)+'</div>'
          +'<div class="btnrow"><button class="btn green big" data-act="pp-said">说的都在，去写 ›</button>'
          +'<button class="btn ghost" data-act="pp-dict">🔄 重新说</button></div>'; }
    return show(head+'<div class="panel"><div class="saytimer">'
      +'<div class="clock" id="pp-clock">60</div>'
      +'<div class="gl">把整件事<b>口头</b>说一遍：时间 → 地点 → 谁 → 干什么 → 结果</div>'
      +'<div class="btnrow"><button class="btn" data-act="pp-timer" id="pp-timerbtn">⏱️ 开始计时</button>'
      +'<button class="btn green" data-act="pp-said">🗣️ 我说完了</button></div></div>'+spk
      +'<div class="tip">家长须知：孩子卡住时只提醒顺序（“然后呢？”），不代说、不催快。</div></div>'); }
  if(WP.step===5){
    if(!WP.mats||!WP.mats.length) WP.mats=materialPool();
    if(!WP.pick) WP.pick={detail:'',brief:'',drop:''};
    var defs=[['detail','✍️ 详写','最精彩、最想让人看见的一幕——多写动作、对话、心里话'],['brief','➡️ 略写','必须交代、但一两句就带过的过场'],['drop','🗑 删掉','和这件事关系不大、删了也不影响']];
    var phtml='';
    for(var di=0;di<defs.length;di++){ var dk=defs[di][0], dsel=WP.pick[dk];
      phtml+='<div class="field"><label>'+defs[di][1]+' <span class="gl">'+defs[di][2]+'</span></label><div class="chips">';
      for(var mi=0;mi<WP.mats.length;mi++){ var mt=WP.mats[mi];
        phtml+='<span class="chip '+(dsel===mt.t?'on':'')+'" data-act="pp-pick" data-k="'+dk+'" data-m="'+esc(mt.t)+'">'+(mt.tag?'<small>'+esc(mt.tag)+'</small> ':'')+esc(mt.t)+'</span>'; }
      phtml+='</div></div>'; }
    return show(head+'<div class="panel"><div class="gl" style="text-align:center">写之前先挑一挑：<b>哪一句详写、哪一句略写、哪一句删掉？</b>同一句只能挑一个角色。</div></div>'
      +'<div class="panel">'+phtml+'</div>'
      +'<div class="btnrow"><button class="btn big" data-act="pp-next">选好啦，开始写 ›</button></div>'); }
  if(WP.step===6){
    if(!WP.cards.length){
      WP.cards=[];
      for(var c=0;c<PIPE.cards.length;c++) WP.cards.push({text:''});
      WP.cards[0].text=card0Prefill(); }
    var els='';
    for(var c2=0;c2<WP.cards.length;c2++){ var cd=WP.cards[c2];
      var cdK=cd.k||((PIPE.cards[c2]&&PIPE.cards[c2].k)||('第'+(c2+1)+'段'));
      var cdH=cd.hint||((PIPE.cards[c2]&&PIPE.cards[c2].hint)||'');
      els+='<div class="scard"><h4>'+esc(cdK)+' <button class="btn ghost" style="padding:1px 8px;font-size:12px;margin-left:6px" data-act="pp-peak" data-i="'+c2+'">⛰️'+(WP.peak===c2?'🚩':'')+'</button></h4><div class="hint">'+esc(cdH)+'</div>'
        +'<textarea id="pp-c'+c2+'">'+esc(cd.text)+'</textarea></div>'; }
    var ins=factChips()+vaultChips()+senseChips();
    var n=0; for(var c3=0;c3<WP.cards.length;c3++) if(WP.cards[c3].text.trim()) n++;
    var pickLine='';
    if(WP.pick&&(WP.pick.detail||WP.pick.brief||WP.pick.drop))
      pickLine='<div class="panel"><div class="gl" style="text-align:center"><b>📝 选材：</b>详写「'+esc(WP.pick.detail||'—')+'」 · 略写「'+esc(WP.pick.brief||'—')+'」 · 删掉「'+esc(WP.pick.drop||'—')+'」</div></div>';
    return show(head+pickLine+'<div class="panel" style="padding:10px"><div class="gl" style="text-align:center">按说的顺序写下来。不会写的字用拼音，写完点 📦 查！至少写 3 张卡片。</div>'
      +mountainHtml()
      +'<div style="margin:6px 0 8px" class="chips">'+ins+'</div></div>'
      +els
      +'<div class="panel"><div class="btnrow"><button class="btn big" data-act="pp-next">写完，去读一遍 ›</button></div>'
      +'<div class="gl" style="text-align:center;margin-top:6px">已写 '+n+' / '+WP.cards.length+' 张</div></div>'); }
  if(WP.step===7){
    var sents=collectSents();
    var els2='';
    for(var i2=0;i2<sents.length;i2++){
      var noend=!/[。！？]$/.test(sents[i2].trim());
      els2+='<div class="readsent '+(WP.read[i2]?'done':'')+'"><div class="txt '+(noend?'nop':'')+'">'+esc(sents[i2])+'</div>'
        +'<button class="rd" data-act="pp-read" data-i="'+i2+'"><span class="b">'+(WP.read[i2]?'✅':'📖')+'</span>出声读</button></div>'; }
    var allread=true;
    for(var i3=0;i3<sents.length;i3++) if(!WP.read[i3]) allread=false;
    return show(head+'<div class="tip">出声读一遍：手指着，一句一句。红线的句子——句末标点还没穿小鞋哦。</div>'
      +els2
      +skeletonHtml()
      +'<div class="panel"><h4 style="margin-bottom:6px">👮 小警察自查（选做，全勾加 1 ⭐）</h4>'+copsHtml()+'</div>'
      +'<div class="panel"><button class="btn green big" data-act="pp-next">🏷️ 读完啦，去起个标题 ›</button>'
      +'<div class="btnrow"><button class="btn ghost big" data-act="pp-readall">✅ 我全都读过了，直接起标题</button></div>'
      +'</div>'); }
  if(WP.step===8){
    return show(head+'<div class="panel"><div class="gl">好标题是第一眼。七招任选：比喻、拟人、夸张、谐音、借名句、一反常态、巧用符号。</div>'
      +'<div class="field" style="margin-top:10px"><label>🏷️ 给这篇文章起个标题</label><input type="text" id="pp-title" value="'+esc(WP.ans.title||'')+'" placeholder="例：《第一次自己买鱼》"></div>'
      +'<div class="tip">起不出来，就先套一招：写成《我的……——……》。</div>'
      +'<div class="btnrow"><button class="btn green big" data-act="pp-fin">🏆 收进作品集</button></div></div>'); } }
function pipePic(style){ var s='style="margin-bottom:12px;'+(style||'')+'"';
  if(WP.pic) return '<div class="scenebox" '+s+'><img src="'+WP.pic+'" alt="写话图片"></div>';
  if(WP.scene&&WP.scene.svg) return '<div class="scenebox" '+s+'>'+WP.scene.svg+'</div>';
  return ''; }
function chipRow(label,arr,sel,rk,free){
  var s='<div class="field"><label>'+label+'</label><div class="chips">';
  for(var i=0;i<arr.length;i++)
    s+='<span class="chip '+(arr[i]===sel?'on':'')+'" data-act="pp-chip" data-r="'+rk+'" data-t="'+esc(arr[i])+'">'+esc(arr[i])+'</span>';
  s+='</div>';
  if(free) s+='<input type="text" id="pp-free-'+rk+'" value="'+esc(sel||'')+'" placeholder="或者自己填一个">';
  s+='</div>';
  return s; }
function factChips(){
  var a=WP.ans, out='', seen={};
  var items=[a.time,a.place,a.who,a.event,a.cause].filter(function(x){return x;});
  var plain=items.length;
  if(a.spoken){
    var ss=(a.spoken.match(/[^。！？]+[。！？]?/g)||[]);
    for(var si=0;si<ss.length;si++){ var s2=ss[si].trim();
      if(s2&&s2.length>1) items.push(s2); } }
  for(var i=0;i<items.length;i++){ if(seen[items[i]]) continue; seen[items[i]]=1;
    out+='<span class="chip ins" data-act="pp-ins" data-t="'+esc(items[i])+'">'+(i<plain?'＋':'💬')+' '+esc(items[i])+'</span>'; }
  return out; }
function vaultChips(){
  var out='';
  for(var i=0;i<prog.vault.length&&i<8;i++){ var v=prog.vault[i];
    out+='<span class="chip ins" data-act="pp-ins" data-t="'+esc(v.c)+'" data-vu="1">＋'+esc(v.c)+' <small>'+esc(v.w||'')+'</small></span>'; }
  return out?'<div class="gl" style="flex-basis:100%;font-size:11px">📦 保险箱的字用掉一个少一个：</div>'+out:''; }
function senseChips(){
  if(!prog.senseBank||!prog.senseBank.lines||!prog.senseBank.lines.length) return '';
  var out='<div class="gl" style="flex-basis:100%;font-size:11px">👓 五感素材句（点一下插进正文的卡）：</div>';
  var cards=prog.senseBank.cards||prog.obsCards||[];
  for(var c=0;c<cards.length;c++){ var cd=cards[c];
    if(!cd||!cd.items) continue;
    for(var i=0;i<cd.items.length;i++){ var it=cd.items[i];
      if(!it||!it.txt) continue;
      out+='<span class="chip ins" data-act="pp-ins" data-t="'+esc(it.txt)+'">📷'+esc(it.s)+'·'+esc(String(cd.scene||'').slice(0,8))+' '+esc(it.txt.slice(0,10))+'…</span>'; } }
  var groups=senseBankGroups();
  for(var g in groups){ if(!Object.prototype.hasOwnProperty.call(groups,g)) continue;
    if(g.indexOf('📷 ')==0) continue;
    var gl=groups[g];
    for(var j=0;j<gl.length;j++){ var l=gl[j];
      out+='<span class="chip ins" data-act="pp-ins" data-t="'+esc(l)+'">👓 '+esc(l.slice(0,12))+'…</span>'; } }
  return out; }
function card0Prefill(){
  var a=WP.ans;
  var s=(a.time?a.time:'')+(a.time?'，':'')+(a.place?a.place:'')+(a.place?'，':'')+(a.who?a.who:'');
  return s; }
function collectSents(){
  var out=[];
  for(var i=0;i<WP.cards.length;i++){ var t=WP.cards[i].text.trim();
    if(t) out.push(t); }
  return out; }
function pipeNext(){
  if(WP.step===1){
    var w=$('#pp-who'), m=$('#pp-what');
    WP.ans.who=(w&&w.value||'').trim(); WP.ans.what=(m&&m.value||'').trim();
    if(!WP.ans.who||!WP.ans.what){ alert('先告诉工坊：图上有谁？在干什么？'); return; } }
  else if(WP.step===2){
    var ks=['time','place','who','event'];
    for(var fi=0;fi<ks.length;fi++){ var fe=$('#pp-free-'+ks[fi]);
      if(fe&&fe.value.trim()) WP.ans[ks[fi]]=fe.value.trim(); } }
  else if(WP.step===3){
    var c=$('#pp-cause'),t2=$('#pp-think'),s2=$('#pp-say');
    WP.ans.cause=(c&&c.value||'').trim(); WP.ans.think=(t2&&t2.value||'').trim(); WP.ans.say=(s2&&s2.value||'').trim(); }
  else if(WP.step===5){
    var pk=WP.pick||{};
    if(!pk.detail||!pk.brief||!pk.drop){ alert('先挑好「详写」「略写」「删掉」各一句呀'); return; }
    if(pk.detail===pk.brief||pk.detail===pk.drop||pk.brief===pk.drop){ alert('同一句不能演两个角色，换一句吧'); return; } }
  else if(WP.step===6){
    for(var i=0;i<WP.cards.length;i++){ var el=$('#pp-c'+i);
      if(el) WP.cards[i].text=el.value; }
    var n=0; for(var j=0;j<WP.cards.length;j++) if(WP.cards[j].text.trim()) n++;
    if(n===0){ alert('至少写一张卡片哦'); return; }
    if(n<3&&!confirm('再写一两张卡片会更像一篇文章。确定现在就去读一遍吗？')) return;
    /* 用掉保险箱的字 */
    for(var k=0;k<WP.cards.length;k++){ var tx=WP.cards[k].text;
      for(var v=0;v<prog.vault.length;v++){ if(tx.indexOf(prog.vault[v].c)>=0) prog.vaultUsed[prog.vault[v].c]=1; } }
    save();
    WP.read={}; }
  WP.step++; if(WP.step>8) WP.step=8;
  renderPipeStep(); }
function pipeTimer(){
  if(WP.timerId) return;
  WP.timer=60;
  var tick=function(){
    var c=$('#pp-clock');
    if(c) c.textContent=WP.timer;
    if(WP.timer<=0){ clearInterval(WP.timerId); WP.timerId=null;
      var b=$('#pp-timerbtn'); if(b) b.textContent='⏰ 时间到，说完了吗？';
      return; }
    WP.timer--; };
  WP.timerId=setInterval(tick,1000); tick(); }
function pipeFin(){
  var sents=collectSents();
  if(!sents.length) return;
  var first=!(hasWork('picture'));
  var ttlEl=$('#pp-title');
  var given=(ttlEl&&ttlEl.value||'').trim();
  var ttl=given||WP.ans.title||WP.scene.name;
  WP.ans.title=ttl;
  var wkMeta={peak:WP.peak,named:given?1:0};
  if(WP.frameKind) wkMeta.frame=WP.frameKind;
  var wk={id:'w'+Date.now(),type:'picture',title:ttl,date:todayStr(),sents:sents,sceneId:WP.scene.id,meta:wkMeta};
  if(WP.scene.id==='_up'&&WP.pic) wk.pic=WP.pic;
  prog.works.unshift(wk);
  try{ save(); }
  catch(e){ /* localStorage 放不下照片就去掉照片再存 */
    if(wk.pic){ wk.pic=null; try{ save(); }catch(e2){} } }
  var copsAll=true;
  for(var ci=0;ci<4;ci++) if(!WP.cops[ci]) copsAll=false;
  markToday(); addStars(3+(copsAll?1:0)); save();
  stopAudio();
  if(!maybeCeremony())
  show(topbar('🏆 收进作品集','')
    +'<div class="panel result"><div class="stars">🎉</div>'
    +'<div class="r1">'+(first?'第一阶代表作达成！':'又一部作品诞生！')+'</div>'
    +'<div class="gl">'+sents.length+' 句话，从看到图到写成文章，全是你自己完成的。</div>'
    +'<div class="btnrow"><button class="btn big" data-act="nav" data-k="works">👀 去作品集看看</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="pp-again">🖼️ 再写一幅</button></div></div>'); }
function hasWork(t){ for(var i=0;i<prog.works.length;i++) if(prog.works[i].type===t) return true; return false; }

/* ============ 模块五：生字保险箱 ============ */
var VT={q:'',mode:'',browse:0};
var STKB=null;
function strokeIndex(){ if(STKB) return STKB; STKB={};
  var seen={};
  for(var i=0;i<CHARS.chars.length;i++){ var e=CHARS.chars[i];
    if(seen[e.c]||!e.stc) continue; seen[e.c]=1;
    (STKB[e.stc]=STKB[e.stc]||[]).push(e); }
  return STKB; }
function renderVault(){
  var q=VT.q.trim().toLowerCase();
  var main='';
  if(q){
    var exact=matchChars(q);
    var part=nasalPartner(q);
    var pchars=part?matchChars(part):[];
    if(pchars.length&&exact.length){
      main='<div class="askpair">🤔 前后鼻音最容易混！你要找的是 <b>'+esc(q)+'</b>（'+charList(exact)+'）还是 <b>'+esc(part)+'</b>（'+charList(pchars)+'）？</div>'
        +'<div class="gl" style="margin-top:4px">点下面的卡片查看：</div>'
        +'<h4 style="margin-top:10px;color:#2d5f96">📖 '+esc(q)+' 的字</h4>'+charGrid(exact)
        +'<h4 style="margin-top:12px;color:#8a5a2b">📖 '+esc(part)+' 的字（嘴巴张大的后鼻音）</h4>'+charGrid(pchars); }
    else if(exact.length) main=charGrid(exact);
    else if(pchars.length)
      main='<div class="askpair">没查到 <b>'+esc(q)+'</b> 的字，但它的前后鼻音亲戚 <b>'+esc(part)+'</b> 有：</div>'+charGrid(pchars);
    else main='<div class="gl" style="text-align:center;margin-top:12px">保险箱里暂时没有 <b>'+esc(q)+'</b> 的字。换个拼法试试？（只输字母，不用声调）</div>'; }
  var shelf='';
  if(prog.vault.length){
    shelf='<div class="panel"><h3>📦 我的保险箱（'+prog.vault.length+' 字）</h3><div class="vaultrow">';
    for(var i=0;i<prog.vault.length;i++){ var v=prog.vault[i];
      shelf+='<span class="vchar '+(prog.vaultUsed[v.c]?'used':'')+'" data-act="v-del" data-c="'+esc(v.c)+'">'+esc(v.c)+'<small> '+(prog.vaultUsed[v.c]?'已用掉':(v.py?esc(v.py):'📖 偷来的'))+' </small></span>'; }
    shelf+='</div><div class="gl" style="margin-top:8px">在「写话流水线」里把字用掉，就会亮起来 ✨ 点字可移出</div></div>'; }
  show(topbar('📦 生字保险箱','存了 '+prog.vault.length+' 字')
    +'<div class="tip">不会写的字：拼出它的读音（不用声调），点查找。前后鼻音记不清也没关系，保险箱会帮你两个都找！</div>'
    +'<div class="panel"><div class="vqrow">'
    +'<input type="text" id="vq" placeholder="输入拼音，如 heng / hen / ban" value="'+esc(VT.q)+'" autocomplete="off">'
    +'<button class="btn" data-act="v-find">🔍 查</button></div>'+main
    +'<div class="gl" style="margin-top:10px">或按笔画数翻字库（2 万字都在）：</div>'
    +browseChips()+browseGrid()
    +'<div class="btnrow"><button class="btn blue" data-act="nav" data-k="copybook">🖨️ 字帖工坊 · 打印练习纸</button></div></div>'
    +shelf
    +'<div class="panel"><div class="gl">🔗 查到的字存进保险箱，写话时直接用掉——这就是「从拼音到写字」的闭环。</div></div>');
  var inp=$('#vq');
  if(inp&&inp.addEventListener){ inp.addEventListener('input',function(){ VT.q=inp.value; });
    inp.addEventListener('keydown',function(e){ if(e&&e.keyCode===13){ VT.q=inp.value; renderVault(); } }); } }
function matchChars(plain){
  var out=[];
  for(var i=0;i<CHARS.chars.length;i++){ var c=CHARS.chars[i];
    if(deTone(c.py).p===plain) out.push(c); }
  return out; }
function charList(arr){ var s=[];
  for(var i=0;i<arr.length&&i<6;i++) s.push(arr[i].c);
  return s.join('、'); }
function charGrid(arr){
  var cap=60, more='';
  if(arr.length>cap){ more='<div class="gl" style="grid-column:1/-1;text-align:center">太长啦，先显示前 '+cap+' 个（共 '+arr.length+' 个）。把拼音加上声调再查会更准哦</div>'; }
  var s='<div class="chargrid">';
  for(var i=0;i<arr.length&&i<cap;i++){ var c=arr[i];
    var saved=inVault(c.c);
    s+='<div class="charcard" data-act="v-card" data-c="'+esc(c.c)+'">'
      +'<div class="c">'+esc(c.c)+'</div><div class="p">'+esc(c.py)+'</div>'
      +'<div class="w">'+(c.rd?esc(c.rd)+'部·':'')+(c.stc?c.stc+'画':'')+'</div>'
      +'<div class="w">'+esc((c.wr||[]).slice(0,3).join(' ')||c.w||'')+'</div>'
      +(strokeOK()?'<span class="add" data-act="v-stroke" data-c="'+esc(c.c)+'">✍️ 笔顺</span>':'')
      +(saved?'<span class="add">已入箱 ✔</span>':'<span class="add" data-act="v-add" data-c="'+esc(c.c)+'">➕ 入箱</span>')
      +'</div>'; }
  return s+more+'</div>'; }
function inVault(c){ for(var i=0;i<prog.vault.length;i++) if(prog.vault[i].c===c) return true; return false; }
function browseChips(){
  var bc=strokeIndex(), s='<div class="chips">';
  for(var n=1;n<=25;n++){ if(!bc[n]) continue;
    s+='<span class="chip '+(VT.browse===n?'on':'')+'" data-act="vb-count" data-t="'+n+'">'+n+'画</span>'; }
  return s+'</div>'; }
function browseGrid(){
  if(!VT.browse) return '<div class="gl" style="margin-top:6px">点一个笔画数，翻一翻整个字库</div>';
  var arr=strokeIndex()[VT.browse]||[];
  return '<div class="gl" style="margin-top:8px">'+VT.browse+'画共 '+arr.length+' 字，显示前 60：</div>'+charGrid(arr); }
function vaultAdd(c){
  if(inVault(c)) return;
  var e=charEntry(c); if(!e) return;
  prog.vault.push({c:e.c,py:e.py,w:e.w,d:todayStr()});
  save(); renderVault(); }
function charEntry(c){ for(var i=0;i<CHARS.chars.length;i++) if(CHARS.chars[i].c===c) return CHARS.chars[i];
  return null; }
function vaultDel(c){
  for(var i=0;i<prog.vault.length;i++) if(prog.vault[i].c===c){ prog.vault.splice(i,1); break; }
  save(); renderVault(); }

/* ============ 模块六：作品集 ============ */
var WKO={};
var WKC={};
var WTYP={picture:'🖼️ 看图写话',essay:'🔍 小事',letter:'✉️ 信',invitation:'🎉 邀请卡',review:'📚 读后感',opinion:'📣 观点',steal:'🥷 偷词',dice:'🎲 灵感',contrast:'🪄 反差',o2w:'🗣️ 翻译',senses:'👓 五感'};
function badgeList(){
  var g=prog.games||{}, tri=false, p2=false;
  for(var i=0;i<prog.works.length;i++){ if(workPass2(prog.works[i])) p2=true; if(workPass3(prog.works[i])) tri=true; }
  return [
    {on:prog.listen.best>=8,ico:'👂',nm:'鼻音小耳朵',tip:'听辨≥8/10'},
    {on:prog.punct.best>=18,ico:'👮',nm:'标点神探',tip:'标点≥18/20'},
    {on:prog.sentences.length>=10,ico:'🌱',nm:'坚持小笔头',tip:'今日一句×10（'+prog.sentences.length+'/10）'},
    {on:(g.syn||0)>=8&&(g.ant||0)>=6&&(g.rh||0)>=9,ico:'🎭',nm:'词语魔法师',tip:'变装·对碰·变身全达标'},
    {on:p2,ico:'🖼️',nm:'初学者代表作',tip:'一篇看图写话 → 升高手阶'},
    {on:tri,ico:'✏️',nm:'高手代表作',tip:'一篇短文改出三稿 → 升专家阶'},
    {on:stealCount()>=5,ico:'🥷',nm:'偷词大盗',tip:'偷词×5（'+stealCount()+'/5）'},
    {on:hasPub(),ico:'🏅',nm:'发表小作家',tip:'发表一篇 → 毕业'}
  ]; }
function workParas(w){
  if(w&&w.paras&&w.paras.length) return w.paras;
  if(w&&w.sents&&w.sents.length) return w.sents;
  return []; }
function workCountText(w){ return (w&&w.paras&&w.paras.length)?(w.paras.length+' 段'):((w&&w.sents?w.sents.length:0)+' 句'); }
function renderWorks(){
  var bs=badgeList(), bh='';
  for(var i=0;i<bs.length;i++)
    bh+='<div class="badge '+(bs[i].on?'on':'')+'"><span class="b">'+bs[i].ico+'</span>'+bs[i].nm+'<br><small>'+bs[i].tip+'</small></div>';
  var ws='';
  for(var j=0;j<prog.works.length;j++){ var w=prog.works[j];
    var open=WKO[w.id];
    var svg='';
    if(w.sceneId&&w.sceneId!=='_up'){ for(var k=0;k<PIPE.scenes.length;k++) if(PIPE.scenes[k].id===w.sceneId) svg=PIPE.scenes[k].svg; }
    var body='';
    if(open){
      var wps=workParas(w); for(var m=0;m<wps.length;m++) body+='<div style="font-size:17px;line-height:1.9'+(w.paras&&w.paras.length?';margin-bottom:8px':'')+'">'+esc(wps[m])+'</div>';
      body+='<div class="btnrow"><button class="btn ghost" data-act="wk-read" data-i="'+j+'">📢 读给家人听</button>'
        +'<button class="btn ghost" data-act="wk-del" data-i="'+j+'">🗑 删除</button></div>';
      if((w.type==='letter'||w.type==='invitation')&&!w.pub)
        body+='<div class="btnrow"><button class="btn green" data-act="wk-sent" data-i="'+j+'">✅ 家长确认：已经送出</button></div>';
      if(w.drafts&&w.drafts.length){
        body+='<div class="btnrow"><button class="btn ghost" data-act="wk-cmp" data-i="'+j+'">'+(WKC[w.id]?'▲ 收起对照':((w.drafts.length>=2?'📑 三稿对照':'📑 前后稿对照')))+'</button></div>';
        if(WKC[w.id]){
          var vs=[{nm:'原稿',text:workParas(w).join('\n')}];
          for(var di=0;di<w.drafts.length;di++) vs.push({nm:'稿'+(di+2)+' · '+(w.drafts[di].target||'修改'),text:w.drafts[di].text||''});
          var cols='';
          for(var vi=0;vi<vs.length;vi++) cols+='<div style="flex:1;min-width:120px;border:1px solid #eee;border-radius:8px;padding:6px;background:#fff"><div style="font-size:12px;color:#b8860b;font-weight:700;margin-bottom:4px">'+esc(vs[vi].nm)+'</div><div style="font-size:14px;line-height:1.8;white-space:pre-wrap">'+esc(vs[vi].text)+'</div></div>';
          body+='<div style="display:flex;gap:6px;overflow-x:auto;margin-top:6px">'+cols+'</div>';
        }
      } }
    else body='<div class="s">'+esc(workParas(w)[0]||'')+'……</div>';
    ws+='<div class="work">'+(svg||(('pic' in w)&&w.pic?'<img src="'+w.pic+'" style="width:70px;border-radius:8px;float:right;margin-left:8px">':''))
      +'<div class="t">'+esc(w.title)+'</div><div class="m">'+w.date+' · '+workCountText(w)+'</div>'
      +'<div class="tagrow"><span class="tag">'+(WTYP[w.type]||'✍️ 作品')+'</span>'
      +((w.drafts&&w.drafts.length)?('<span class="tag draft">✏️ '+(w.drafts.length+1)+' 稿</span>'):'')
      +(w.pub?'<span class="tag pub">📮 已发表</span>':((w.type==='letter'||w.type==='invitation')?'<span class="tag">📮 待家长确认</span>':''))+'</div>'+body
      +'<button style="width:100%;text-align:center;color:#b8860b;font-size:13px;padding:6px" data-act="wk-open" data-i="'+j+'">'+(open?'▲ 收起':'▼ 展开')+'</button></div>'; }
  var ss='';
  for(var n=prog.sentences.length-1;n>=0&&n>prog.sentences.length-11;n--){ var r=prog.sentences[n];
    ss+='<div class="hrow"><div style="font-size:16px">'+esc(r.text)+'</div><div class="meta">'+r.d+' · '+esc(r.who)+'＋'+esc(r.what)+'</div></div>'; }
  prog.moveSents=prog.moveSents||[];
  var mvh='';
  for(var q=prog.moveSents.length-1;q>=0&&q>prog.moveSents.length-21;q--){ var mv=prog.moveSents[q];
    mvh+='<div class="hrow"><div style="font-size:16px">'+esc(mv.text)+'</div><div class="meta">'+esc(mv.nm||'招式')+' · '+esc(mv.d||'')+'</div></div>'; }
  show(topbar('🏆 我的作品集','⭐ '+prog.stars)
    +'<div class="panel"><h3>🎖 徽章墙</h3><div class="badges">'+bh+'</div>'
    +'<div class="gl" style="margin-top:8px">「初学者代表作」升高手阶 →「高手代表作」升专家阶 →「发表小作家」= 写作专家毕业！</div></div>'
    +'<div class="btnrow"><button class="btn blue big" data-act="wk-book">📖 印成我的书（打印 / 存 PDF）</button>'
    +'<button class="btn ghost big" data-act="sh-open" style="margin-top:8px">🛍️ 星星商店（余额 '+prog.stars+'⭐）</button></div>'
    +(ws?'<h3 style="margin:6px 0 8px">✍️ 我的作品</h3>'+ws:'<div class="panel"><div class="gl" style="text-align:center">还没有作品。去「写话流水线」写下第一篇吧！</div></div>')
    +'<div class="panel"><h3>✂️ 招式句（'+prog.moveSents.length+' 句）</h3><div class="hist">'+(mvh||'<div class="gl">空空的，去五感、修辞、词语变装、详略、标点闯关后写一句。</div>')+'</div></div>'
    +'<div class="panel"><h3>🌱 今日一句小花园（最近 10 句）</h3><div class="hist">'+(ss||'<div class="gl">空空的，等第一颗种子。</div>')+'</div></div>'); }

/* ============ 词语变装秀（近义词 + 反义词） ============ */
var SY=null, AT=null;
function renderSynMenu(){
  show(topbar('🎭 词语变装秀','换个词，句子就换个味道')
    +'<div class="panel">'
    +'<button class="btn big" data-act="gm-syn">👑 近义词换装（10 题）</button>'
    +'<div class="btnrow"><button class="btn green" style="flex:1" data-act="gm-ant">🔁 反义词对对碰</button></div>'
    +'</div>'
    +'<div class="tip">同一个意思，换一个词，感觉完全不一样：“说”可以变成喊、嘀咕、商量……挑最合适的那个！</div>'); }
function startSyn(){ SY={i:0,right:0,ans:false}; renderSynQ(); }
function renderSynQ(){
  if(SY.i>=STG.syn.length) return renderSynEnd();
  var q=STG.syn[SY.i];
  var opts='';
  for(var i=0;i<q.opts.length;i++)
    opts+='<button class="opt" data-act="syn-opt" data-oi="'+i+'">'+esc(q.opts[i].w)+'<span class="note">'+esc(q.opts[i].n)+'</span></button>';
  show(topbar('👑 近义词换装',SY.i+1+' / '+STG.syn.length)
    +'<div class="dots">'+dotsHtml(STG.syn.length,SY.i)+'</div>'
    +'<div class="panel"><div class="plaincard" style="font-size:20px">'+esc(q.s)+'</div>'
    +'<div class="gl" style="text-align:center;margin-top:8px">哪个词放进空里最合适？</div>'
    +'<div class="opts">'+opts+'</div><div id="syn-fdb"></div></div>'); }
function synAns(oi){
  if(SY.ans) return; SY.ans=true;
  var q=STG.syn[SY.i], ok=(oi===q.a);
  if(ok) SY.right++;
  var btns=document.querySelectorAll('[data-act="syn-opt"]');
  for(var i=0;i<btns.length;i++){ if(!btns[i].classList||!btns[i].classList.add) continue;
    if(i===q.a) btns[i].classList.add('right');
    else if(i===oi&&!ok) btns[i].classList.add('wrong'); }
  var fdb=$('#syn-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'好眼光！':'用 <b>'+esc(q.opts[q.a].w)+'</b> 更合适。')+' '+esc(q.why)+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="syn-next">'+(SY.i===STG.syn.length-1?'看成绩':'下一题')+' ›</button></div>'; }
function renderSynEnd(){
  prog.games=prog.games||{};
  if(SY.right>(prog.games.syn||0)) prog.games.syn=SY.right;
  var st=SY.right>=8?3:(SY.right>=6?2:1);
  markToday(); addStars(st); save();
  show(topbar('👑 换装成绩','')
    +'<div class="panel result"><div class="r1">近义词换装</div>'
    +'<div class="r2">'+SY.right+' / '+STG.syn.length+'</div>'
    +'<div class="stars">'+new Array(st+1).join('⭐')+'</div>'
    +moveBox('words')
    +'<div class="btnrow"><button class="btn big" data-act="gm-syn">🔁 再来一轮</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="syn">回变装秀</button></div></div>'); }
function startAnt(){ AT={mode:'match',sel:null,matched:{},qi:0,qright:0,ans:false}; renderAnt(); }
function isPair(a,b){
  for(var i=0;i<STG.ant.pairs.length;i++){
    var p=STG.ant.pairs[i];
    if((p[0]===a&&p[1]===b)||(p[1]===a&&p[0]===b)) return true; }
  return false; }
function renderAnt(){
  var head=topbar('🔁 反义词对对碰','')
    +'<div class="chips" style="justify-content:center">'
    +'<span class="chip '+(AT.mode==='match'?'on':'')+'" data-act="ant-tab" data-t="match">连连看</span>'
    +'<span class="chip '+(AT.mode==='quiz'?'on':'')+'" data-act="ant-tab" data-t="quiz">反着说</span></div>';
  if(AT.mode==='match'){
    var all=[];
    for(var i=0;i<STG.ant.pairs.length;i++){ all.push(STG.ant.pairs[i][0]); all.push(STG.ant.pairs[i][1]); }
    var n=0;
    for(var j=0;j<all.length;j++) if(AT.matched[all[j]]) n++;
    if(n>=all.length){
      markToday(); addStars(2); save();
      return show(head+'<div class="panel result"><div class="stars">🎉</div><div class="r1">全部配对成功！</div>'
        +moveBox('words')
        +'<div class="btnrow"><button class="btn big" data-act="ant-tab" data-t="quiz">去「反着说」 ›</button></div>'
        +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="syn">回变装秀</button></div></div>'); }
    var chips='';
    var shuf=shuffle(all);
    for(var k=0;k<shuf.length;k++){ var w=shuf[k];
      chips+='<button class="mchip '+(AT.matched[w]?'ok':(AT.sel===w?'sel':''))+'" data-act="ant-pick" data-c="'+esc(w)+'">'+esc(w)+'</button>'; }
    return show(head+'<div class="panel"><div class="gl" style="text-align:center">点一个词，再点它的反义词搭档</div>'
      +'<div class="matchwrap">'+chips+'</div></div>'); }
  if(AT.qi>=STG.ant.quiz.length){
    prog.games=prog.games||{};
    if(AT.qright>(prog.games.ant||0)) prog.games.ant=AT.qright;
    var st2=AT.qright>=6?3:(AT.qright>=4?2:1);
    markToday(); addStars(st2); save();
    return show(head+'<div class="panel result"><div class="r1">反着说</div>'
      +'<div class="r2">'+AT.qright+' / '+STG.ant.quiz.length+'</div>'
      +'<div class="stars">'+new Array(st2+1).join('⭐')+'</div>'
      +moveBox('words')
      +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="syn">回变装秀</button></div></div>'); }
  var q=STG.ant.quiz[AT.qi];
  var opts='';
  for(var m=0;m<q.opts.length;m++)
    opts+='<button class="opt" data-act="ant-opt" data-oi="'+m+'">'+esc(q.opts[m])+'</button>';
  show(head+'<div class="dots">'+dotsHtml(STG.ant.quiz.length,AT.qi)+'</div>'
    +'<div class="panel"><div class="plaincard" style="font-size:20px">'+esc(q.s)+'</div>'
    +'<div class="opts">'+opts+'</div><div id="ant-fdb"></div></div>'); }
function antPick(c){
  if(AT.matched[c]) return;
  if(!AT.sel){ AT.sel=c; return renderAnt(); }
  if(isPair(AT.sel,c)){
    AT.matched[AT.sel]=1; AT.matched[c]=1; AT.sel=null;
    addStars(0); save(); }
  else AT.sel=c;
  renderAnt(); }
function antAns(oi){
  if(AT.ans) return; AT.ans=true;
  var q=STG.ant.quiz[AT.qi], ok=(oi===q.a);
  if(ok) AT.qright++;
  var btns=document.querySelectorAll('[data-act="ant-opt"]');
  for(var i=0;i<btns.length;i++){ if(!btns[i].classList||!btns[i].classList.add) continue;
    if(i===q.a) btns[i].classList.add('right');
    else if(i===oi&&!ok) btns[i].classList.add('wrong'); }
  var fdb=$('#ant-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'对啦！':'是 <b>'+esc(q.opts[q.a])+'</b>。反义词就是意思相反的词。')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ant-next">'+(AT.qi===STG.ant.quiz.length-1?'看成绩':'下一题')+' ›</button></div>'; }

/* ============ 修辞变身器 ============ */
var RH=null;
var RHNAME=['比喻','拟人','夸张'];
var RHWHY=['比喻：把一个东西比作另一个东西，常有"像"字','拟人：让东西像人一样动作、说话','夸张：往大里夸，夸到不像真的，但更带劲'];
function startRh(){
  var list=[];
  for(var i=0;i<STG.rhet.identify.length;i++) list.push({kind:'i',d:STG.rhet.identify[i]});
  for(var j=0;j<STG.rhet.complete.length;j++) list.push({kind:'c',d:STG.rhet.complete[j]});
  RH={list:shuffle(list),i:0,right:0,shown:false,ans:false};
  renderRhQ(); }
function renderRhQ(){
  if(RH.i>=RH.list.length) return renderRhEnd();
  var q=RH.list[RH.i];
  var head=topbar('✨ 修辞变身器',RH.i+1+' / '+RH.list.length)
    +'<div class="dots">'+dotsHtml(RH.list.length,RH.i)+'</div>';
  if(q.kind==='i'){
    var opts='';
    for(var i=0;i<3;i++)
      opts+='<button class="opt" data-act="rh-opt" data-oi="'+i+'">'+RHNAME[i]+'</button>';
    return show(head+'<div class="panel">'
      +(RH.shown?'<div class="gl" style="text-align:center">平淡句已经变身！它用了什么招？</div>'
        +'<div class="plaincard" style="opacity:.5;margin-bottom:8px">'+esc(q.d.plain)+'</div>'
        +'<div class="vividcard">'+esc(q.d.vivid)+'</div>'
        +'<div class="opts" style="grid-template-columns:1fr 1fr 1fr;margin-top:12px">'+opts+'</div><div id="rh-fdb"></div>'
        :'<div class="gl" style="text-align:center">先看看这个平淡的句子：</div>'
        +'<div class="plaincard" style="font-size:20px;margin-bottom:6px">'+esc(q.d.plain)+'</div>'
        +'<div class="btnrow"><button class="btn big" data-act="rh-magic">✨ 变身！</button></div>')
      +'</div>'); }
  var opts2='';
  for(var j=0;j<q.d.opts.length;j++)
    opts2+='<button class="opt" style="grid-column:1/-1;font-size:17px" data-act="rh-opt" data-oi="'+j+'">'+esc(q.d.opts[j])+'</button>';
  show(head+'<div class="panel"><div class="gl" style="text-align:center">帮句子变身：选一个最像的</div>'
    +'<div class="vividcard" style="font-size:20px">'+esc(q.d.s)+'</div>'
    +'<div class="opts" style="grid-template-columns:1fr">'+opts2+'</div><div id="rh-fdb"></div></div>'); }
function rhAns(oi){
  if(RH.ans) return; RH.ans=true;
  var q=RH.list[RH.i], a=q.d.a, ok=(oi===a);
  if(ok) RH.right++;
  var btns=document.querySelectorAll('[data-act="rh-opt"]');
  for(var i=0;i<btns.length;i++){ if(!btns[i].classList||!btns[i].classList.add) continue;
    if(i===a) btns[i].classList.add('right');
    else if(i===oi&&!ok) btns[i].classList.add('wrong'); }
  var wtxt=q.kind==='i'?RHWHY[a]:'选这个才像，画面一下子亮了。';
  var fdb=$('#rh-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'火眼金睛！':(q.kind==='i'?'是 <b>'+RHNAME[a]+'</b> 哦。':'是 <b>'+esc(q.d.opts[a])+'</b>。'))+' '+wtxt+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="rh-next">'+(RH.i===RH.list.length-1?'看成绩':'下一题')+' ›</button></div>'; }
function renderRhEnd(){
  prog.games=prog.games||{};
  if(RH.right>(prog.games.rh||0)) prog.games.rh=RH.right;
  var st=RH.right>=9?3:(RH.right>=6?2:1);
  markToday(); addStars(st); save();
  show(topbar('✨ 变身成绩','')
    +'<div class="panel result"><div class="r1">修辞变身器</div>'
    +'<div class="r2">'+RH.right+' / '+RH.list.length+'</div>'
    +'<div class="stars">'+new Array(st+1).join('⭐')+'</div>'
    +'<div class="gl">比喻拟人夸张，写作文的三件法宝，收进宝袋！</div>'
    +moveBox('rhetoric')
    +'<div class="btnrow"><button class="btn big" data-act="pmenu2-rh">🔁 再来一轮</button></div></div>'); }

/* ============ 修改工作台（第二阶核心） ============ */
var RV={w:null,t:null,view:null};
function revEligible(){ var out=[];
  for(var i=0;i<prog.works.length;i++){ var w=prog.works[i];
    if(w.type==='picture'||w.type==='essay') out.push(w); }
  return out; }
function curText(w){ return w.drafts&&w.drafts.length?w.drafts[w.drafts.length-1].text:w.sents.join('\n'); }
function renderRevHome(){
  var list=revEligible();
  var s='';
  if(!list.length) s='<div class="panel"><div class="gl" style="text-align:center">还没有能修改的作品。先去「写话流水线」写一篇吧！</div>'
    +'<div class="btnrow"><button class="btn big" data-act="nav" data-k="pipe">🖼️ 去写一篇</button></div></div>';
  else{ s='<div class="panel"><h3>选一篇来修改</h3>';
    for(var i=0;i<list.length;i++){ var w=list[i];
      s+='<button class="workpick" data-act="rev-work" data-i="'+i+'">'
        +'<span style="font-size:22px">'+(w.type==='picture'?'🖼️':'🔍')+'</span>'
        +'<div style="flex:1"><div class="t">'+esc(w.title)+'</div>'
        +'<div class="m">'+w.date+' · '+(w.drafts?w.drafts.length:0)+' 次修改'+((w.drafts&&w.drafts.length>=2)?' ✅ 已成三稿':'')+'</div></div>'
        +'<span style="color:#b8860b">›</span></button>'; }
    s+='</div>'; }
  show(topbar('🛠️ 修改工作台','每次只改一个点')
    +'<div class="tip">好文章不是写出来的，是<b>改</b>出来的。每次只挑一个目标改——改满两轮，这篇就是三稿，高手代表作达成！</div>'+s); }
function renderRevWork(){
  RV.t=null;
  var w=RV.w;
  var versions='<div class="verlist"><span class="ver on">原稿</span>';
  for(var i=0;i<(w.drafts?w.drafts.length:0);i++)
    versions+='<span class="ver">稿'+(i+2)+' · '+esc(w.drafts[i].target)+'</span>';
  versions+='</div>';
  var tg='';
  for(var j=0;j<STG.revTargets.length;j++){ var t=STG.revTargets[j];
    tg+='<button class="tgt" data-act="rev-target" data-k="'+t.k+'">'+esc(t.nm)+'<small>'+esc(t.tip)+'</small></button>'; }
  show(topbar('🛠️ 修改工作台',esc(w.title))
    +'<div class="panel"><h3>当前版本（第 '+(1+(w.drafts?w.drafts.length:0))+' 稿）</h3>'+versions
    +'<div class="punct-text" style="font-size:16px">'+esc(curText(w)).replace(/\n/g,'<br>')+'</div></div>'
    +'<div class="panel"><h3>这一轮只改一个目标</h3>'+tg+'</div>'); }
function renderRevEdit(){
  var t=RV.t, w=RV.w;
  show(topbar('🛠️ 修改 · '+esc(t.nm),esc(w.title))
    +'<div class="tip">'+esc(t.tip)+'</div>'
    +'<div class="panel"><textarea class="ta" id="rv-text">'+esc(curText(w))+'</textarea>'
    +'<div class="btnrow"><button class="btn green big" data-act="rev-save">💾 存这一稿</button></div></div>'
    +'<div class="panel"><button class="btn blue big" data-act="rev-ai">🤖 AI 小老师看本轮目标（夸一句＋提一条）</button>'
    +'<div id="rev-ai" style="margin-top:8px"></div></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="rev-back">‹ 换个目标</button></div>'); }
function revWords(k){
  for(var i=0;i<STG.revTargets.length;i++) if(STG.revTargets[i].k===k) return STG.revTargets[i].words||[];
  return []; }
function revWordNewList(ws,oldT,newT){
  for(var i=0;i<ws.length;i++) if(newT.indexOf(ws[i])>=0&&oldT.indexOf(ws[i])<0) return ws[i];
  return ''; }
function revWordNew(k,oldT,newT){ return revWordNewList(revWords(k),oldT,newT); }
function revBigrams(s){
  var t=String(s||'').replace(/[\s，。！？、；：“”‘’（）《》【】…—,.!?;:()"'\n\r]/g,'');
  var out=[];
  for(var i=0;i<t.length-1;i++) out.push(t.substr(i,2));
  return out; }
function revWordSwap(oldT,newT){
  var a=revBigrams(oldT), b=revBigrams(newT), i, oldSet={}, newSet={}, added=false, removed=false;
  for(i=0;i<a.length;i++) oldSet[a[i]]=1;
  for(i=0;i<b.length;i++){ newSet[b[i]]=1; if(!oldSet[b[i]]) added=true; }
  for(i=0;i<a.length;i++) if(!newSet[a[i]]) removed=true;
  return added&&removed; }
function revSents(s){
  var out=[], parts=String(s||'').split(/[。！？!?；;\n\r]+/), i;
  for(i=0;i<parts.length;i++){ var p=wsPlain(parts[i]); if(p) out.push(p); }
  return out; }
function feelInnerSent(oldT,newT){
  var old=revSents(oldT), ns=revSents(newT), i, j;
  var re=/心里|心想|暗暗|嘀咕|琢磨|盼着|盼|担心|害怕|紧张|舍不得|后悔|委屈|羞愧|以为|觉得|希望|我想|心怦|心跳|心花|乐开|急得|吓得/;
  for(i=0;i<ns.length;i++){
    if(!re.test(ns[i])) continue;
    var same=false;
    for(j=0;j<old.length;j++) if(old[j]===ns[i]){ same=true; break; }
    if(!same) return ns[i]; }
  return ''; }
function checkRevPraise(k,oldT,newT){
  function endCount(s){ return (s.match(/[。！？]/g)||[]).length; }
  var hit;
  if(k==='act'){ hit=revWordNew('act',oldT,newT);
    return hit?'动作写具体了，「'+hit+'」让画面动起来了！':'把“走”“拿”换成一个更具体的动作：跑、跳、抓、冲……'; }
  if(k==='word') return revWordSwap(oldT,newT)?'换上了更生动的好词，句子有味道了！':'把平平的词换一个更生动的：去“词语变装秀”和“生字保险箱”里挑一个。';
  if(k==='say') return (/：“|”/.test(newT)&&!/：“|”/.test(oldT))?'对话加上了，人物开口说话了！':'再看看提示：把 ：“ ” 用起来试试。';
  if(k==='split') return endCount(newT)>endCount(oldT)?'句子分好了，喘气均匀了！':'手指读一读，画面换了就断句。';
  if(k==='feel'){ var fs=feelInnerSent(oldT,newT);
    return fs?'心里话写进去了，心情看得见了！':'别只写“我很高兴”。新增一句写「心里怎么想」的句子：心想……、心里像……、暗暗盼着……'; }
  if(k==='contrast'){ hit=revWordNew('contrast',oldT,newT);
    return hit?'反差让文章有了惊喜弯！':'用上：平时…可是…却…，或 一开始…没想到…'; }
  if(k==='formal'){ hit=revWordNew('formal',oldT,newT)||revWordNewList(['像小刀子','火辣辣'],oldT,newT);
    return hit?'书面句子让读者看见画面了！':'把“好开心、好香”换成看得见的句子：嘴角往上翘、香味飘出来…'; }
  if(k==='face'){ hit=revWordNew('face',oldT,newT);
    return hit?'脸上的表情写出来了，人物站起来了！':'加一句神态：眼睛睁得圆圆的、嘴角往上翘、眉毛拧成一条线…'; }
  if(k==='end'){ hit=revWordNew('end',oldT,newT);
    return hit?'结尾有新花样了，读者会记得最后一句！':'试试三消法：……不见了，……没了，只剩下……；或者用一段景收住。'; }
  if(k==='trim') return wsPlain(newT).length<wsPlain(oldT).length?'删得好，句子更干脆了！':'找找重复啰嗦的地方删掉：非常非常、然后然后……';
  if(k==='move') return wsPlain(newT)!==wsPlain(oldT)?'顺序调整了！出声读一读顺不顺。':'把最重要的一句话挪到开头试试。';
  if(wsPlain(newT)!==wsPlain(oldT)) return '改过了！出声读一读，是不是更生动？';
  return '这一稿和上一稿一样，再动动笔。'; }
function revSave(){
  var ta=$('#rv-text'), w=RV.w;
  if(!ta||!ta.value.trim()){ alert('改一改再存呀'); return; }
  var oldT=curText(w);
  if(wsPlain(ta.value)===wsPlain(oldT)){ alert('这一稿和上一稿一样，先改一改再存呀'); return; }
  w.drafts=w.drafts||[];
  w.drafts.push({d:todayStr(),target:RV.t.nm,text:ta.value});
  markToday(); addStars(1); save();
  var praise=checkRevPraise(RV.t.k,oldT,ta.value);
  var tri=workPass3(w);
  if(!maybeCeremony()){
    show(topbar('🛠️ 存好啦','')
      +'<div class="panel result"><div class="stars">✅</div>'
      +'<div class="r1">'+esc(praise)+'</div>'
      +'<div class="gl">这篇现在是第 '+(w.drafts.length+1)+' 稿。'+(tri?'三稿达成，高手代表作！':'再改一轮（换一个目标）就是三稿。')+'</div>'
      +'<div class="btnrow"><button class="btn big" data-act="rev-continue">🔁 再改一轮（换目标）</button></div>'
      +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div></div>'); } }

/* ============ 偷词行动（联动小侦探宝藏本） ============ */
var ST={t:null};
function detectiveTreasures(){
  try{ var d=JSON.parse(localStorage.getItem('detective_v1'));
    if(d&&d.treasures&&d.treasures.length) return d.treasures; }catch(e){}
  return []; }
function renderStealHome(){
  var ts=detectiveTreasures();
  var s='';
  if(ts.length){
    s='<div class="panel"><h3>小侦探宝藏本里的好句子</h3>';
    for(var i=0;i<Math.min(ts.length,20);i++){ var t=ts[i];
      s+='<button class="workpick" data-act="st-pick" data-i="'+i+'">'
        +'<div style="flex:1"><div style="font-size:14px;line-height:1.6">'+esc(t.text)+'</div>'
        +'<div class="m">'+esc(t.why||'')+' · '+esc(t.book||'')+'</div></div><span style="color:#b8860b">›</span></button>'; }
    s+='</div>'; }
  s+='<div class="panel"><h3>'+(ts.length?'或者，粘贴一个别的句子：':'宝藏本还是空的')+'</h3>'
    +(ts.length?'':'<div class="gl" style="margin-bottom:8px">去「精读小侦探」摘两条宝藏再来，或让家长把书里的好句粘贴进来：</div>')
    +'<textarea class="ta" id="st-manual" placeholder="把书里最喜欢的一句话粘到这里…"></textarea>'
    +'<div class="btnrow"><button class="btn big" data-act="st-use">用这句 ✂️</button></div></div>'
    +'<div class="tip">偷词三步：挑一个最亮的词 → 换个词试试 → 用它写自己的话。偷来的词存进保险箱，写话时用掉！</div>';
  show(topbar('🥷 偷词行动','已偷 '+stealCount()+' 词')+s); }
function renderStealWork(){
  var t=ST.t;
  show(topbar('🥷 偷词行动','三步带走')
    +'<div class="panel"><h3>原句</h3><div class="vividcard" style="text-align:left">'+esc(t.text)+'</div>'
    +(t.why?'<div class="gl" style="margin-top:6px">它好在：'+esc(t.why)+'</div>':'')+'</div>'
    +'<div class="panel">'
    +'<div class="field"><label>① 挑出最亮的那个词</label><input type="text" id="st-word" placeholder="例如：蹑手蹑脚、闪闪发光"></div>'
    +'<div class="field"><label>② 把这个词换掉，句子还通吗？</label><input type="text" id="st-swap" placeholder="换成别的词，读一读"></div>'
    +'<div class="field"><label>③ 用这个词写你自己的话</label><textarea class="ta" id="st-own" style="min-height:70px"></textarea></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="st-save">🎒 收进保险箱</button></div></div>'); }
function vaultAddSrc(word,src){
  for(var i=0;i<prog.vault.length;i++) if(prog.vault[i].c===word){
    if(!prog.vault[i].src){ prog.vault[i].src=src; save(); }
    return; }
  prog.vault.push({c:word,py:'',w:'',d:todayStr(),src:src});
  save(); }
function stSave(){
  var wv=$('#st-word'), sv=$('#st-swap'), ov=$('#st-own');
  var word=(wv&&wv.value||'').trim();
  if(!word){ alert('先挑出最亮的词呀'); return; }
  var swap=(sv&&sv.value||'').trim(), own=(ov&&ov.value||'').trim();
  vaultAddSrc(word,ST.t.text);
  prog.works.unshift({id:'w'+Date.now(),type:'steal',title:'偷词：'+word,date:todayStr(),
    sents:[own||('原句：'+ST.t.text)],meta:{src:ST.t.text,book:ST.t.book||''}});
  markToday(); addStars(1); save();
  show(topbar('🥷 偷到了！','')
    +'<div class="panel result"><div class="stars">🎒</div>'
    +'<div class="r1">「'+esc(word)+'」已入保险箱！</div>'
    +'<div class="gl">写话流水线里把它用掉，就会亮起来 ✨</div>'
    +'<div class="btnrow"><button class="btn big" data-act="nav" data-k="steal">🥷 再偷一个</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="home">回主页</button></div></div>'); }

/* ============ 小事放大镜（第三阶） ============ */
var MN={p:null};
function renderMomentHome(){
  var chips='';
  for(var i=0;i<STG.moments.length;i++)
    chips+='<button class="tgt" data-act="mn-pick" data-i="'+i+'">'+esc(STG.moments[i].t)+'<small>'+esc(STG.moments[i].tip)+'</small></button>';
  show(topbar('🔍 小事放大镜','small moments')
    +'<div class="tip">大作家的秘密：不写一整天，只写<b>一天里的一件小事</b>，像慢镜头一样放大它。</div>'
    +'<div class="panel"><h3>挑一件你的小事</h3>'+chips+'</div>'); }
function renderMomentWrite(){
  show(topbar('🔍 小事：'+esc(MN.p.t),'第一段 → 第二段 → 第三段')
    +'<div class="tip">三个框就是三段：<b>第一段</b>开头，<b>第二段</b>慢镜头，<b>第三段</b>结尾。每一框写一段，保存后作品集和成书都会分段显示。</div>'
    +'<div class="panel">'
    +'<div class="field"><label>第一段 · 开头：什么时候，发生了什么小事</label><textarea class="ta" id="mn-1" style="min-height:60px">那天，</textarea></div>'
    +'<div class="field"><label>第二段 · 中间：慢镜头！把事情拆成三小步</label><textarea class="ta" id="mn-2" style="min-height:110px" placeholder="先…接着…然后…一步一步写，别跳"></textarea></div>'
    +'<div class="field"><label>第三段 · 结尾：结果怎样，心情怎样</label><textarea class="ta" id="mn-3" style="min-height:60px">最后，</textarea></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="mn-save">💾 收进作品集</button></div></div>'); }
function mnSave(){
  var a=$('#mn-1'),b=$('#mn-2'),c=$('#mn-3');
  var v1=(a&&a.value||'').trim(),v2=(b&&b.value||'').trim(),v3=(c&&c.value||'').trim();
  if(!v1||!v2){ alert('开头和中间至少要写哦（结尾可以先空着）'); return; }
  var paras=[]; if(v1) paras.push(v1); if(v2) paras.push(v2); if(v3) paras.push(v3);
  prog.works.unshift({id:'w'+Date.now(),type:'essay',title:'小事：'+MN.p.t,date:todayStr(),sents:paras.slice(),paras:paras,meta:{prompt:MN.p.t}});
  markToday(); addStars(2); save();
  if(!maybeCeremony())
    show(topbar('🔍 小事写成啦','')
      +'<div class="panel result"><div class="stars">✨</div>'
      +'<div class="r1">一件小事，被你放大成了一篇文章！</div>'
      +'<div class="btnrow"><button class="btn big" data-act="nav" data-k="works">去作品集看看</button></div>'
      +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="rev">🛠️ 送去修改工作台</button></div></div>'); }

/* ============ 为真实读者写（第三阶） ============ */
var LT={tab:'letter',to:'',greet:'',bless:'',wk:null,body:'',sig:'',iv:null};
function captureLT(){
  var b=$('#lt-body'); if(b) LT.body=b.value;
  var g=$('#lt-sig'); if(g) LT.sig=g.value;
  var wv=$('#iv-when');
  if(wv){ LT.iv={when:wv.value,where:($('#iv-where')||{value:''}).value,what:($('#iv-what')||{value:''}).value,bring:($('#iv-bring')||{value:''}).value}; } }
function renderLetter(){
  if(LT.wk) return renderPaper(LT.wk);
  var head=topbar('📮 为真实读者写','发表 = 毕业')
    +'<div class="chips" style="justify-content:center">'
    +'<span class="chip '+(LT.tab==='letter'?'on':'')+'" data-act="lt-tab" data-t="letter">✉️ 写信</span>'
    +'<span class="chip '+(LT.tab==='invite'?'on':'')+'" data-act="lt-tab" data-t="invite">🎉 做邀请卡</span></div>';
  if(LT.tab==='invite'){
    return show(head+'<div class="tip">邀请卡写清楚五件事：谁、什么时候、在哪里、干什么、带什么。写完打印（或截图）发出去——发出去才算发表！</div>'
      +'<div class="panel">'
      +'<div class="field"><label>什么时候</label><input type="text" id="iv-when" placeholder="例如：星期六下午三点" value="'+esc(LT.iv?LT.iv.when:'')+'"></div>'
      +'<div class="field"><label>在哪里</label><input type="text" id="iv-where" placeholder="例如：我家 / 小区花园" value="'+esc(LT.iv?LT.iv.where:'')+'"></div>'
      +'<div class="field"><label>我们一起干什么</label><input type="text" id="iv-what" placeholder="例如：搭积木城堡 + 吃蛋糕" value="'+esc(LT.iv?LT.iv.what:'')+'"></div>'
      +'<div class="field"><label>记得带什么（可不填）</label><input type="text" id="iv-bring" placeholder="例如：你的恐龙玩具" value="'+esc(LT.iv?LT.iv.bring:'')+'"></div>'
      +'<div class="btnrow"><button class="btn green big" data-act="iv-save">🎉 做好了，发表！</button></div></div>'); }
  var tochips='',grchips='',blchips='';
  for(var i=0;i<STG.letter.to.length;i++)
    tochips+='<span class="chip '+(STG.letter.to[i]===LT.to?'on':'')+'" data-act="lt-to" data-t="'+esc(STG.letter.to[i])+'">'+esc(STG.letter.to[i])+'</span>';
  for(var j=0;j<STG.letter.greet.length;j++)
    grchips+='<span class="chip '+(STG.letter.greet[j]===LT.greet?'on':'')+'" data-act="lt-greet" data-t="'+esc(STG.letter.greet[j])+'">'+esc(STG.letter.greet[j])+'</span>';
  for(var k=0;k<STG.letter.bless.length;k++)
    blchips+='<span class="chip '+(STG.letter.bless[k]===LT.bless?'on':'')+'" data-act="lt-bless" data-t="'+esc(STG.letter.bless[k])+'">'+esc(STG.letter.bless[k])+'</span>';
  show(head+'<div class="tip">写给一个真正会读这封信的人。写完打印（或截图）寄出去/发出去——<b>发出去才算发表，发表 = 写作专家毕业！</b></div>'
    +'<div class="panel">'
    +'<div class="field"><label>✉️ 写给谁</label><div class="chips">'+tochips+'</div></div>'
    +'<div class="field"><label>问候一句</label><div class="chips">'+grchips+'</div></div>'
    +'<div class="field"><label>正文 · 告诉他一件你的小事</label><textarea class="ta" id="lt-body" placeholder="我想告诉你一件小事：">'+esc(LT.body||'')+'</textarea></div>'
    +'<div class="field"><label>祝他什么</label><div class="chips">'+blchips+'</div></div>'
    +'<div class="field"><label>署名（可不填）</label><input type="text" id="lt-sig" placeholder="例如：想念你的孙女" value="'+esc(LT.sig||'')+'"></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="lt-save">📮 存好并发表！</button></div></div>'); }
function renderPaper(wk){
  var isInv=(wk.type==='invitation');
  var pubd=!!wk.pub;
  var body='';
  if(isInv){ body='<div class="invite"><div class="h">🎉 邀 请 卡 🎉</div>'
    +wk.sents.map(function(s){ return '<div class="row">'+esc(s)+'</div>'; }).join('')+'</div>'; }
  else{ body='<div class="paper">'
    +wk.sents.map(function(s,i2){
      if(i2===0) return '<div class="l1">'+esc(s)+'</div>';
      if(i2===wk.sents.length-1) return '<div class="gl" style="text-align:right">'+esc(s)+'</div>';
      if(wk.meta&&wk.meta.sig&&i2===wk.sents.length-2) return '<div class="body" style="text-align:right">'+esc(s)+'</div>';
      return '<div class="body">'+esc(s)+'</div>'; }).join('')+'</div>'; }
  var foot;
  if(pubd) foot='<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集</button></div>'
    +'<div class="gl" style="text-align:center;margin-top:8px">真的寄出去/发出去，才算发表哦</div>';
  else foot='<div class="gl" style="text-align:center;margin-top:8px">信/邀请卡真的寄出或送给对方后，请家长确认——确认后才会点亮「已发表」和毕业证书。</div>'
    +'<div class="btnrow"><button class="btn green big" data-act="lt-sent">✅ 家长确认：已经送出</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集</button></div>';
  show(topbar(isInv?'🎉 我的邀请卡':'✉️ 我的信',pubd?'📮 已发表':'📮 待家长确认')
    +body
    +'<div class="panel"><button class="btn big" data-act="lt-print">🖨️ 打印 / 分享（长按可存图）</button>'+foot+'</div>'); }
function ltSave(){
  if(!LT.to){ alert('先选写给谁'); return; }
  var b=$('#lt-body'),g=$('#lt-sig');
  var body=(b&&b.value||'').trim();
  if(!body){ alert('正文写一句呀'); return; }
  var sig=(g&&g.value||'').trim();
  var sents=['亲爱的'+LT.to+'：',LT.greet||'你好！',body,'祝'+(LT.bless||'天天开心')+'！'];
  if(sig) sents.push(sig);
  sents.push(todayStr());
  var wk={id:'w'+Date.now(),type:'letter',title:'给'+LT.to+'的信',date:todayStr(),sents:sents,pub:0,meta:{to:LT.to,sig:sig?1:0}};
  prog.works.unshift(wk); markToday(); addStars(3); save();
  LT.wk=wk;
  if(!maybeCeremony()) renderPaper(wk); }
function ivSave(){
  var wv=$('#iv-when'),pv=$('#iv-where'),av=$('#iv-what'),bv=$('#iv-bring');
  var when=(wv&&wv.value||'').trim(),where=(pv&&pv.value||'').trim(),what=(av&&av.value||'').trim();
  if(!when||!where||!what){ alert('时间、地点、干什么要写全哦'); return; }
  var bring=(bv&&bv.value||'').trim();
  var sents=['时间：'+when,'地点：'+where,'我们一起：'+what];
  if(bring) sents.push('记得带：'+bring);
  sents.push('期待你来！');
  var wk={id:'w'+Date.now(),type:'invitation',title:'我的邀请卡',date:todayStr(),sents:sents,pub:0};
  prog.works.unshift(wk); markToday(); addStars(3); save();
  LT.wk=wk;
  if(!maybeCeremony()) renderPaper(wk); }

/* ============ 读后感小沙发（第三阶） ============ */
var BK={star:0,book:'',state:{role:'',part:'',say:''}};
function captureBK(){
  var r=$('#bk-role'); if(r) BK.state.role=r.value;
  var p=$('#bk-part'); if(p) BK.state.part=p.value;
  var s=$('#bk-say'); if(s) BK.state.say=s.value; }
function renderReview(){
  var ts=detectiveTreasures(), books=[], seen={};
  for(var i=0;i<ts.length;i++){ var b=ts[i].book;
    if(b&&!seen[b]){ seen[b]=1; books.push(b); } }
  var bch='';
  for(var j=0;j<Math.min(books.length,8);j++)
    bch+='<span class="chip ins" data-act="bk-book" data-t="'+esc(books[j])+'">📖 '+esc(books[j])+'</span>';
  var stars='';
  for(var k=1;k<=5;k++)
    stars+='<span class="s '+(BK.star>=k?'on':'')+'" data-act="bk-star" data-i="'+k+'">★</span>';
  show(topbar('🛋️ 读后感小沙发','读完书说说话')
    +'<div class="panel">'
    +'<div class="field"><label>📖 书名</label>'+(bch?'<div class="chips">'+bch+'</div>':'')+'<input type="text" id="bk-book" placeholder="书名" value="'+esc(BK.book||'')+'"></div>'
    +'<div class="field"><label>我最喜欢的角色</label><input type="text" id="bk-role" placeholder="例如：小猪唏哩呼噜" value="'+esc(BK.state.role)+'"></div>'
    +'<div class="field"><label>最有趣（或最感动）的一幕</label><textarea class="ta" id="bk-part" style="min-height:70px" placeholder="当…的时候，我…">'+esc(BK.state.part)+'</textarea></div>'
    +'<div class="field"><label>我想对主角说</label><input type="text" id="bk-say" placeholder="一句话就好" value="'+esc(BK.state.say)+'"></div>'
    +'<div class="field"><label>我给它几颗星</label><div class="starrow">'+stars+'</div></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="bk-save">💾 收进作品集</button></div></div>'); }
function bkSave(){
  var bv=$('#bk-book'),rv=$('#bk-role'),pv=$('#bk-part'),sv=$('#bk-say');
  var book=(bv&&bv.value||'').trim();
  if(!book){ alert('书名要写哦'); return; }
  var role=(rv&&rv.value||'').trim(),part=(pv&&pv.value||'').trim(),say=(sv&&sv.value||'').trim();
  var sents=['我读了《'+book+'》。'];
  if(role) sents.push('我最喜欢的角色是'+role+'。');
  if(part) sents.push('最有趣的是：'+part+'。');
  if(say) sents.push('我想对主角说：“'+say+'”');
  sents.push('我给它 '+Math.max(BK.star,1)+' 颗星！');
  prog.works.unshift({id:'w'+Date.now(),type:'review',title:'读后感：'+book,date:todayStr(),sents:sents});
  markToday(); addStars(2); save();
  show(topbar('🛋️ 读后感写成啦','')
    +'<div class="panel result"><div class="stars">📚</div>'
    +'<div class="r1">读完还能说出来，书就真正变成你的了</div>'
    +'<div class="btnrow"><button class="btn big" data-act="nav" data-k="works">去作品集看看</button></div></div>'); }

/* ============ 观点小喇叭（第三阶） ============ */
var OP={t:null};
function renderOpinion(){
  var chips='';
  for(var i=0;i<STG.opTopics.length;i++)
    chips+='<button class="tgt" data-act="op-pick" data-i="'+i+'">'+esc(STG.opTopics[i])+'<small>说说你的看法</small></button>';
  show(topbar('📣 观点小喇叭','我觉得…因为…')
    +'<div class="tip">有自己的想法，还能说出理由，就是小小的思想家。</div>'
    +'<div class="panel"><h3>挑一个话题</h3>'+chips+'</div>'); }
function renderOpWrite(){
  show(topbar('📣 '+esc(OP.t),'观点 + 理由 + 理由')
    +'<div class="panel">'
    +'<div class="field"><label>我的观点</label><textarea class="ta" id="op-v" style="min-height:56px">我觉得</textarea></div>'
    +'<div class="field"><label>理由一（因为…）</label><textarea class="ta" id="op-r1" style="min-height:56px">因为</textarea></div>'
    +'<div class="field"><label>理由二（还有一个理由…）</label><textarea class="ta" id="op-r2" style="min-height:56px" placeholder="还有一个理由："></textarea></div>'
    +'<div class="field"><label>有人不这么想，你怎么说？（可不填）</label><input type="text" id="op-con" placeholder="有人说…但是我认为…"></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="op-save">💾 收进作品集</button></div></div>'); }
function opSave(){
  var v=$('#op-v'),r1=$('#op-r1'),r2=$('#op-r2'),cn=$('#op-con');
  var sv=(v&&v.value||'').trim(),sr1=(r1&&r1.value||'').trim();
  if(!sv||!sr1){ alert('观点和第一个理由要写哦'); return; }
  var sr2=(r2&&r2.value||'').trim(),scn=(cn&&cn.value||'').trim();
  var sents=[sv,sr1];
  if(sr2) sents.push(sr2);
  if(scn) sents.push(scn);
  prog.works.unshift({id:'w'+Date.now(),type:'opinion',title:'观点：'+OP.t.slice(0,12),date:todayStr(),sents:sents,meta:{topic:OP.t}});
  markToday(); addStars(2); save();
  show(topbar('📣 说出来啦','')
    +'<div class="panel result"><div class="stars">📢</div>'
    +'<div class="r1">观点 + 理由，说得有鼻子有眼！</div>'
    +'<div class="btnrow"><button class="btn big" data-act="nav" data-k="works">去作品集看看</button></div></div>'); }


function init(){ app=$('#app'); renderHome();
  /* v1 老数据升版结算：已达成但没看过的升阶证书，打开时补一张 */
  maybeCeremony(); }
/* ============ 笔顺画板（hanzi-writer，内联库；5000 字笔顺懒加载） ============ */
var HW={writer:null,c:''};
var STROKEALL={loading:false,ok:false,fail:false};
function strokeOK(){ return typeof HanziWriter!=='undefined'; }
function ensureStrokes(c,cb){
  if(DATA.strokes&&DATA.strokes[c]) return cb(true);
  if(STROKEALL.ok) return cb(!!(DATA.strokes&&DATA.strokes[c]));
  if(STROKEALL.fail) return cb(false);
  if(STROKEALL.loading) return cb(null); /* 正在加载 */
  STROKEALL.loading=true;
  try{
    fetch('strokes_all.json').then(function(r){ if(!r.ok) throw new Error('http'+r.status); return r.json(); })
      .then(function(all){
        DATA.strokes=DATA.strokes||{};
        for(var k in all) if(all.hasOwnProperty(k)) DATA.strokes[k]=all[k];
        STROKEALL.ok=true; STROKEALL.loading=false; cb(true); })
      .catch(function(){ STROKEALL.fail=true; STROKEALL.loading=false; cb(false); });
  }catch(e){ STROKEALL.fail=true; STROKEALL.loading=false; cb(false); } }
function showStrokes(c,quiz){
  if(!strokeOK()){ alert('笔顺组件没有加载出来'); return; }
  if(DATA.strokes&&DATA.strokes[c]) return drawStrokes(c,quiz);
  ensureStrokes(c,function(ok){
    if(ok===null){ alert('正在加载笔顺数据，稍等一秒再点一次'); return; }
    if(ok) drawStrokes(c,quiz);
    else if(STROKEALL.ok) alert('这个字暂时没有笔顺动画（罕见字），但拼音和听写照常可用');
    else alert('这个字的笔顺需要从家庭服务器加载——请用家庭局域网地址打开（手机/平板连家里 WiFi）'); });
}
function drawStrokes(c,quiz){
  HW.c=c;
  var ov=document.createElement('div');
  ov.className='overlay';
  ov.innerHTML='<div class="strockbox"><div class="sb-t">✍️ 「'+esc(c)+'」的笔顺</div>'
    +'<div id="hw-mount"></div>'
    +'<div class="rec-row"><button class="btn" data-act="hw-play">▶️ 播放笔顺</button>'
    +'<button class="btn blue" data-act="hw-quiz">✍️ 描红挑战</button>'
    +'<button class="btn ghost" data-act="hw-close">✕ 关闭</button></div>'
    +'<div class="gl" style="text-align:center;margin-top:4px">描红：按笔顺在字上划，划对了会变绿</div></div>';
  app.appendChild(ov);
  try{
    HW.writer=HanziWriter.create($('#hw-mount'),c,{
      width:200,height:200,padding:6,showOutline:true,
      strokeAnimationSpeed:1.2,strokeColor:'#e07b39',outlineColor:'#ddd',
      charDataLoader:function(chr,onLoad){
        onLoad({strokes:DATA.strokes[chr].st,medians:DATA.strokes[chr].md}); }
    });
    if(quiz) HW.writer.quiz({});
  }catch(e){ HW.writer=null; } }
function closeOverlay(){ stopAudio(); var o=$('.overlay'); if(o&&o.remove) o.remove(); }

/* ============ 音节播放（听写用） ============ */
function sylOf(c){ var e=charEntry(c); if(!e) return null;
  var d=deTone(e.py); return d.p+String(d.t||0); }
function playSyl(c,slow){
  stopAudio();
  var src=AUDIO['s:'+sylOf(c)]||AUDIO['w:'+c];
  if(src&&typeof Audio!=='undefined'){
    curAudio=new Audio(src);
    if(slow){ try{ curAudio.playbackRate=.72; }catch(e){} }
    try{ var pr=curAudio.play(); if(pr&&pr.catch) pr.catch(function(){ speakCN(c); }); }catch(e){ speakCN(c); }
  } else speakCN(c); }

/* ============ 听写考场 ============ */
var DC={list:[],i:0,state:'q',right:0,src:'word',ans:false,wrong:null};
function dictPool(src){
  if(src==='vault'){
    var out=[];
    for(var i=0;i<prog.vault.length;i++) if(!prog.vault[i].src) out.push(prog.vault[i].c);
    return out; }
  var w=[];
  for(var j=0;j<WORDS.words.length;j++) w.push(WORDS.words[j].w);
  return w; }
function renderDictHome(){
  var vn=dictPool('vault').length;
  show(topbar('🎧 听写考场','听音节 → 写汉字')
    +'<div class="tip">工坊读一个音，你在<b>纸上</b>写出来，再翻答案对照。写错的字收进保险箱多练。</div>'
    +'<div class="panel">'
    +'<button class="btn big" data-act="dc-start" data-src="word">👂 鼻音字听写（8 个）</button>'
    +'<div class="btnrow"><button class="btn green" style="flex:1" data-act="dc-start" data-src="vault" '+(vn>=4?'':'disabled')+'>📦 我的保险箱听写（'+vn+' 字'+(vn<4?'，先存 4 个以上':'')+'）</button></div>'
    +'</div>'
    +'<div class="panel"><h3>🖨️ 听写纸</h3><div class="gl">打印空白听写纸，让家长照着答案栏再报一遍</div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="dt-blank">🖨️ 打印空白听写纸（10 格）</button></div></div>'); }
function startDict(src){
  var pool=dictPool(src);
  DC={list:shuffle(pool).slice(0,8),i:0,state:'q',right:0,src:src,ans:false,wrong:{}};
  renderDictQ(); }
function renderDictQ(){
  if(DC.i>=DC.list.length) return renderDictEnd();
  var c=DC.list[DC.i], e=charEntry(c);
  var head=topbar('🎧 听写考场',DC.i+1+' / '+DC.list.length+' · 对 '+DC.right)
    +'<div class="dots">'+dotsHtml(DC.list.length,DC.i)+'</div>';
  if(DC.state==='q'){
    show(head+'<div class="panel dictstage">'
      +'<div class="gl" style="text-align:center">第 '+(DC.i+1)+' 个音，写在本子上</div>'
      +'<div class="tz big" style="margin:14px auto 6px"></div>'
      +'<div class="rec-row"><button class="btn" data-act="dt-audio">🔊 再听一遍</button>'
      +'<button class="btn ghost" data-act="dt-slow">🐢 慢</button></div>'
      +'<div class="btnrow"><button class="btn green big" data-act="dt-answer">写好了，看答案 ›</button></div></div>');
    setTimeout(function(){ playSyl(c); },350); }
  else{
    show(head+'<div class="panel dictstage">'
      +'<div class="tz big" style="margin:0 auto 6px"><span class="ch">'+esc(c)+'</span></div>'
      +'<div class="py">'+esc(e?e.py:'')+'</div>'
      +'<div class="gs">'+esc(e&&e.w?e.w:'')+(e&&e.rd?(' · '+esc(e.rd)+'部'+(e.stc?e.stc+'画':'')):'')+'</div>'
      +(strokeOK()?'<div class="rec-row"><button class="btn ghost" data-act="dt-stroke" data-c="'+esc(c)+'">✍️ 看笔顺动画</button></div>':'')
      +'<div class="rec-row"><button class="btn" data-act="dt-audio">🔊 再听</button></div>'
      +'<div class="btnrow"><button class="btn green" style="flex:1" data-act="dt-mark" data-k="ok">✔️ 写对了</button>'
      +'<button class="btn ghost" style="flex:1" data-act="dt-mark" data-k="no">✘ 再练练</button></div></div>'); } }
function renderDictEnd(){
  var st=DC.right>=7?3:(DC.right>=5?2:1);
  markToday(); addStars(st); save();
  var wrong=[];
  for(var i=0;i<DC.list.length;i++) if(DC.wrong&&DC.wrong[DC.list[i]]) wrong.push(DC.list[i]);
  var wb='';
  if(wrong.length){
    wb='<div class="panel"><h3>这几个字收进保险箱多练：</h3><div class="btnrow">';
    for(var j=0;j<wrong.length;j++)
      wb+='<button class="btn ghost" data-act="dt-addvault" data-c="'+esc(wrong[j])+'">＋ '+esc(wrong[j])+'</button>';
    wb+='</div></div>'; }
  show(topbar('🎧 听写完成','')
    +'<div class="panel result"><div class="r1">听写考场</div>'
    +'<div class="r2">'+DC.right+' / '+DC.list.length+'</div>'
    +'<div class="stars">'+new Array(st+1).join('⭐')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="dt-print">🖨️ 打印这轮听写纸</button></div>'
    +'<div class="btnrow"><button class="btn ghost" style="flex:1" data-act="dc-start" data-src="'+DC.src+'">🔁 再来一轮</button>'
    +'<button class="btn ghost" style="flex:1" data-act="nav" data-k="dict">回考场</button></div></div>'+wb); }
function blankRows(n){
  var s='';
  for(var i=0;i<n;i++)
    s+='<div class="dtrow"><div class="dt-n">'+(i+1)+'</div><div class="tz"></div><div class="tz"></div><div class="tz"></div><div class="tz"></div></div>';
  return s; }
function dictPaper(chars){
  var rows='';
  for(var i=0;i<chars.length;i++){ var e=charEntry(chars[i]);
    rows+='<div class="dtrow"><div class="dt-n">'+(i+1)+'</div>'
      +'<div class="tz"></div><div class="tz"></div><div class="tz"></div>'
      +'<div class="pyline">'+esc(e?e.py:'')+'</div>'
      +'<div class="tz" style="border:none;background:none;text-align:center;font-size:40px;font-family:Kaiti SC,KaiTi,serif">'+esc(chars[i])+'</div>'
      +'</div>'; }
  printView('<div class="printtitle">汉 字 听 写 纸</div>'
    +'<div class="printsub">姓名：＿＿＿＿＿　日期：＿＿＿＿＿</div>'+rows,'听写纸'); }
function printView(html,title){
  show(topbar('🖨️ '+title,'')
    +'<div class="no-print"><div class="tip">打印或另存 PDF：分享菜单 → 打印 → 双指放大预览 →「存储为 PDF」。</div>'
    +'<div class="btnrow"><button class="btn big" data-act="pt-print">🖨️ 打印 / 存 PDF</button>'
    +'<button class="btn ghost big" data-act="back">‹ 返回</button></div></div>'
    +html); }

/* ============ 字帖工坊（可从 2 万字库挑字） ============ */
var CB={sel:{},mode:'trace',count:5,q:'',init:false};
function renderCopybook(){
  if(!CB.init){ CB.init=true;
    for(var vi=0;vi<prog.vault.length;vi++) if(!prog.vault[vi].src) CB.sel[prog.vault[vi].c]=1; }
  var sels='',nsel=0;
  for(var k in CB.sel){ nsel++;
    sels+='<span class="chip on" data-act="cb-tog" data-c="'+esc(k)+'">'+esc(k)+' ×</span>'; }
  if(!sels) sels='<span class="gl">还没选字——下面拼音查字、或选鼻音字</span>';
  var res='';
  if(CB.q){
    var arr=matchChars(CB.q);
    if(arr.length){
      res='<div class="chargrid">';
      for(var i=0;i<arr.length&&i<60;i++){ var c=arr[i];
        res+='<button class="charcard" data-act="cb-add" data-c="'+esc(c.c)+'">'
          +'<div class="c">'+esc(c.c)+'</div><div class="p">'+esc(c.py)+'</div></button>'; }
      res+='</div>'+(arr.length>60?'<div class="gl">共 '+arr.length+' 个，先显示前 60——加上声调或换更准的拼法</div>':''); }
    else res='<div class="gl">没找到「'+esc(CB.q)+'」的字，换个拼法试试（只输字母）</div>'; }
  var nao='';
  for(var j=0;j<WORDS.words.length;j++){ var w=WORDS.words[j].w;
    nao+='<span class="chip '+(CB.sel[w]?'on':'')+'" data-act="cb-tog" data-c="'+esc(w)+'">'+esc(w)+'</span>'; }
  show(topbar('🖨️ 字帖工坊','已选 '+nsel+' 字')
    +'<div class="tip">从 2 万字库里挑要练的字（拼音查字），勾好样式，一键打印田字格。保险箱的字会自动带上。</div>'
    +'<div class="panel"><h3>① 已选的字（点一下移除）</h3><div class="chips">'+sels+'</div>'
    +'<div class="btnrow"><button class="btn ghost" data-act="cb-vault">📦 加保险箱全部的字</button></div></div>'
    +'<div class="panel"><h3>② 拼音查字加进来</h3><div class="vqrow">'
    +'<input type="text" id="cb-q" placeholder="例如 heng / zhe / hou" value="'+esc(CB.q)+'" autocomplete="off">'
    +'<button class="btn" data-act="cb-find">🔍 查</button></div>'+res+'</div>'
    +'<div class="panel"><h3>③ 鼻音字快捷</h3><div class="chips">'+nao+'</div></div>'
    +'<div class="panel"><h3>④ 样式</h3><div class="chips">'
    +'<span class="chip '+(CB.mode==='trace'?'on':'')+'" data-act="cb-mode" data-t="trace">描红</span>'
    +'<span class="chip '+(CB.mode==='pinyin'?'on':'')+'" data-act="cb-mode" data-t="pinyin">看拼音写汉字</span></div>'
    +'<h3 style="margin-top:10px">每字几格</h3><div class="chips">'
    +'<span class="chip '+(CB.count===3?'on':'')+'" data-act="cb-count" data-t="3">3 格</span>'
    +'<span class="chip '+(CB.count===5?'on':'')+'" data-act="cb-count" data-t="5">5 格</span>'
    +'<span class="chip '+(CB.count===8?'on':'')+'" data-act="cb-count" data-t="8">8 格</span></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="cb-gen">🖨️ 生成字帖</button></div></div>'); }
function renderCopybookView(){
  var list=[];
  for(var c in CB.sel) list.push(c);
  if(!list.length){ alert('先勾几个字'); return; }
  var rows='';
  for(var j=0;j<list.length;j++){ var c2=list[j], e=charEntry(c2);
    var cells='';
    for(var k=0;k<CB.count;k++){
      var ch='';
      if(CB.mode==='trace'&&k<2) ch='<span class="ch">'+esc(c2)+'</span>';
      cells+='<span class="tz">'+ch+'</span>'; }
    rows+='<div class="cbrow"><div class="pyline">'+esc(e?e.py:'')+'</div>'+cells+'</div>'; }
  printView('<div class="printtitle">田 字 格 练 习</div>'
    +'<div class="printsub">姓名：＿＿＿＿＿　'+todayStr()+'　　'+(CB.mode==='trace'?'描红':'看拼音写汉字')+'</div>'
    +rows,'字帖'); }

/* ============ 说→草稿（语音转文字） ============ */
function recOK(){ return !!(window.SpeechRecognition||window.webkitSpeechRecognition); }
var SPK={r:null,on:false,text:'',live:null,done:null};
function spkStart(live,done){
  if(!recOK()||SPK.on) return;
  var SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  SPK.on=true; SPK.text=''; SPK.live=live||null; SPK.done=done||null;
  try{
    SPK.r=new SR();
    SPK.r.lang='zh-CN'; SPK.r.continuous=true; SPK.r.interimResults=true;
    SPK.r.onresult=function(e){ var t='';
      for(var i=0;i<e.results.length;i++) t+=e.results[i][0].transcript;
      SPK.text=t; if(SPK.live) SPK.live(t); };
    SPK.r.onerror=function(){ spkStop(); };
    SPK.r.onend=function(){ if(SPK.on) spkStop(); };
    SPK.r.start();
  }catch(e){ SPK.on=false; } }
function spkStop(){
  if(!SPK.on) return;
  SPK.on=false;
  try{ SPK.r.stop(); }catch(e){}
  var t=SPK.text, cb=SPK.done;
  SPK.live=null; SPK.done=null;
  if(cb) cb(t||''); }

/* ============ 灵感抽抽乐（骰子 + Mad Libs） ============ */
var DZ={mode:'home',who:'',where:'',what:'',story:''};
var MB={t:null,words:[],shown:false};
function renderDiceHome(){
  show(topbar('🎲 灵感抽抽乐','没灵感？抽一个')
    +'<div class="panel">'
    +'<button class="btn big" data-act="dz-roll">🎲 掷故事骰子</button>'
    +'<div class="btnrow"><button class="btn green" style="flex:1" data-act="mb-new">📝 填词变故事</button></div>'
    +'</div>'
    +'<div class="tip">骰子摇出「谁＋在哪里＋宝贝」，用这三个编故事；填词游戏先交词、后揭晓——写完都可以存进作品集！</div>'); }
function renderDiceRoll(){
  show(topbar('🎲 故事骰子','摇到的都要用哦')
    +'<div class="panel">'
    +'<div class="plaincard" style="font-size:26px;line-height:2">'+DZ.who+'<br>'+DZ.where+'<br>'+DZ.what+'</div>'
    +'<div class="btnrow"><button class="btn ghost" style="flex:1" data-act="dz-roll">🔄 再摇一次</button></div>'
    +'</div>'
    +'<div class="panel"><h3>用这三个，编一个故事</h3>'
    +'<textarea class="ta" id="dz-story" placeholder="开头可以写：一天，……"></textarea>'
    +'<div class="btnrow"><button class="btn green big" data-act="dz-save">💾 存进作品集</button></div></div>'); }
function dzSave(){
  var t=$('#dz-story');
  var v=(t&&t.value||'').trim();
  if(!v){ alert('先编两句呀'); return; }
  var sents=v.split(/\n+|[。！？]+(?=\S)/).filter(function(x){return x.trim();});
  if(sents.length===1) sents=[v];
  prog.works.unshift({id:'w'+Date.now(),type:'dice',title:'🎲'+DZ.who.slice(2)+DZ.where.slice(2),date:todayStr(),sents:sents});
  markToday(); addStars(2); save();
  show(topbar('🎲 编好啦','')
    +'<div class="panel result"><div class="stars">🎊</div><div class="r1">灵感变成故事了！</div>'
    +'<div class="btnrow"><button class="btn big" data-act="dz-roll">🎲 再来一组</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div></div>'); }
function renderMadlib(){
  if(!MB.t){ MB.t=STG.dice.madlibs[Math.floor(Math.random()*STG.dice.madlibs.length)]; MB.words=[]; MB.shown=false; }
  var t=MB.t;
  if(!MB.shown){
    var fields='';
    for(var i=0;i<t.ask.length;i++)
      fields+='<div class="field"><label>给我'+esc(t.ask[i])+'</label><input type="text" id="mb-'+i+'" placeholder="写一个"></div>';
    return show(topbar('📝 填词变故事','先交词，别偷看结局')
      +'<div class="panel">'+fields
      +'<div class="btnrow"><button class="btn green big" data-act="mb-go">✨ 变！</button></div></div>'); }
  var story=t.story;
  for(var j=0;j<t.ask.length;j++){
    var w=MB.words[j]||'（空空）';
    story=story.split('{'+j+'}').join('<b style="color:#d0652c">'+esc(w)+'</b>'); }
  show(topbar('📝 填词变故事','揭晓！')
    +'<div class="panel"><div class="vividcard" style="font-size:20px;line-height:2.2">'+story+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="mb-new">🔁 再来一个</button>'
    +'<button class="btn green big" data-act="mb-save">💾 存进作品集</button></div></div>'); }
function mbGo(){
  var t=MB.t, ws=[];
  for(var i=0;i<t.ask.length;i++){ var el=$('#mb-'+i); ws.push((el&&el.value||'').trim()); }
  for(var j=0;j<ws.length;j++) if(!ws[j]){ alert('每个空都要填一个词哦'); return; }
  MB.words=ws; MB.shown=true; renderMadlib(); }
function mbSave(){
  var t=MB.t, plain=t.story;
  for(var j=0;j<t.ask.length;j++) plain=plain.split('{'+j+'}').join(MB.words[j]||'');
  prog.works.unshift({id:'w'+Date.now(),type:'dice',title:'📝填词故事',date:todayStr(),sents:[plain]});
  markToday(); addStars(1); save();
  show(topbar('📝 存好啦','')
    +'<div class="panel result"><div class="r1">哈哈，收进作品集！</div>'
    +'<div class="btnrow"><button class="btn big" data-act="mb-new">🔁 再来一个</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div></div>'); }

/* ============ 印成我的书 ============ */
function renderBook(){
  if(!prog.works.length){ alert('还没有作品，先写几篇吧'); return; }
  var pages='';
  for(var i=0;i<prog.works.length;i++){ var w=prog.works[i];
    var body='';
    var wps=workParas(w); for(var m=0;m<wps.length;m++) body+='<div style="font-size:16px;line-height:2.1;margin-bottom:'+((w.paras&&w.paras.length)?12:6)+'px">'+esc(wps[m])+'</div>';
    pages+='<div class="bookpage"><div class="printtitle" style="font-size:16px">'+(WTYP[w.type]||'✍️')+' '+esc(w.title)+'</div>'
      +'<div class="printsub">'+w.date+'</div>'+body+'</div>'; }
  printView('<div class="bookpage" style="text-align:center;padding-top:60mm">'
    +'<div style="font-size:34px;font-weight:800;letter-spacing:6px">我 的 作 品 集</div>'
    +'<div style="font-size:14px;color:#777;margin:10px 0 30px">小作家工坊 · '+todayStr()+'</div>'
    +'<div style="font-size:15px;color:#555">⭐ '+prog.stars+' 颗星 · '+prog.works.length+' 部作品</div>'
    +(prog.buddy?'<div style="font-size:15px;color:#555">'+prog.buddy.emoji+' '+esc(prog.buddy.name)+' 陪你一起写</div>':'')
    +'<div style="font-size:13px;color:#999;margin-top:16mm">作者：＿＿＿＿＿</div></div>'
    +pages,'我的书'); }

/* ============ AI 小老师（同源 /llm 代理 → 本地 llama） ============ */
var AI={busy:false};
function revAI(){
  if(AI.busy||!RV.w) return;
  if(!RV.t){ alert('先选一个修改目标，再让小老师看'); return; }
  AI.busy=true;
  var t=RV.t;
  var box=$('#rev-ai');
  if(box) box.innerHTML='<div class="gl" style="text-align:center;padding:10px">🤖 小老师正在读你的文章…</div>';
  var sys='你是小学二年级的作文教练，语气温暖。学生这一轮只改一个目标：'+t.nm+'（'+t.tip+'）。\n先判断学生正文有没有做到这一轮目标，再给建议。只输出三行，格式严格如下：\n✅最棒的一句：（引用原文里的一句）\n🎯本轮目标（'+t.nm+'）：已做到 或 还没做到（加一句理由）\n✍️示范：如果还没做到，把学生的一句话改写成做到目标的示范（30字以内）；如果已经做到，写「不用示范，继续这样写」。';
  var user='题目：'+RV.w.title+'\n正文：\n'+curText(RV.w);
  try{
    fetch('/llm/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model:'main',messages:[{role:'system',content:sys},{role:'user',content:user}],max_tokens:220,temperature:0.6,reasoning_effort:'none'})})
      .then(function(r){ if(!r.ok) throw new Error('http'+r.status); return r.json(); })
      .then(function(j){
        AI.busy=false;
        var txt=(j&&j.choices&&j.choices[0]&&j.choices[0].message)?(j.choices[0].message.content||''):'';
        var b=$('#rev-ai');
        if(b) b.innerHTML='<div class="fdb ok">'+(txt?esc(txt).replace(/\n/g,'<br>'):'小老师没说话，再试一次')+'</div>'; })
      .catch(function(){ AI.busy=false;
        var b2=$('#rev-ai');
        if(b2) b2.innerHTML='<div class="fdb no">🤖 小老师不在家（需要台式机开着模型服务，且从家庭局域网地址打开本应用）</div>'; });
  }catch(e){ AI.busy=false; } }

/* ============ 星星商店 / 自适应复习 / 小耳朵测谎 ============ */
function renderShop(){
  prog.shop=prog.shop||[]; prog.redeemed=prog.redeemed||[];
  var list='';
  for(var i=0;i<prog.shop.length;i++){ var r=prog.shop[i];
    list+='<div class="checkrow" style="justify-content:space-between"><div><b>'+esc(r.nm)+'</b> <span class="gl">'+r.cost+'⭐</span></div>'
      +'<button class="btn '+(prog.stars>=r.cost?'green':'ghost')+'" data-act="sh-buy" data-i="'+i+'" '+(prog.stars>=r.cost?'':'disabled')+'>兑换</button></div>'; }
  if(!list.length) list='<div class="gl" style="text-align:center;padding:8px">商店空空的，请家长去「奖励设置」里进货</div>';
  var rd='';
  for(var j=0;j<prog.redeemed.length;j++){ var q=prog.redeemed[j];
    rd+='<div class="checkrow '+(q.done?'on':'')+'"><span class="box">'+(q.done?'✓':'⏳')+'</span>'+esc(q.nm)+'（'+q.cost+'⭐ · '+q.d+'）'
      +(q.done?'':'<button class="btn ghost" style="margin-left:auto" data-act="sh-done" data-i="'+j+'">已发放</button>')+'</div>'; }
  show(topbar('🛍️ 星星商店','余额 '+prog.stars+'⭐')
    +'<div class="tip">星星是写出来的！兑换后请家长核销——真实奖励最棒（去公园、下一盘棋、多讲一个故事…）</div>'
    +'<div class="panel"><h3>货架</h3>'+list+'</div>'
    +(rd?'<div class="panel"><h3>我的兑换</h3>'+rd+'</div>':'')
    +'<div class="btnrow"><button class="btn ghost big" data-act="sh-admin">⚙️ 家长 · 奖励设置</button></div>'); }
function renderShopAdmin(){
  var list='';
  for(var i=0;i<prog.shop.length;i++){ var r=prog.shop[i];
    list+='<div class="checkrow">'+esc(r.nm)+' · '+r.cost+'⭐<button class="btn ghost" style="margin-left:auto" data-act="sh-del" data-i="'+i+'">删除</button></div>'; }
  show(topbar('⚙️ 家长 · 奖励设置','共 '+prog.shop.length+' 项')
    +'<div class="panel"><div class="field"><label>奖励名称</label><input type="text" id="sh-nm" placeholder="例如：周末去公园放风筝"></div>'
    +'<div class="field"><label>需要几颗星</label><input type="text" id="sh-cost" placeholder="例如：20"></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="sh-add">＋ 进货</button></div></div>'
    +(list?'<div class="panel"><h3>货架管理</h3>'+list+'</div>':'')
    +'<div class="btnrow"><button class="btn ghost big" data-act="sh-open">‹ 回商店</button></div>'); }
function daysBetween(a,b){ var p1=a.split('-'),p2=b.split('-');
  var d1=new Date(+p1[0],+p1[1]-1,+p1[2]), d2=new Date(+p2[0],+p2[1]-1,+p2[2]);
  return Math.round((d2-d1)/86400000); }
function adaptiveNext(r){
  var t=todayStr();
  var late=r.next?daysBetween(r.next,t):0;
  r.ivl=r.ivl||1;
  if(late>r.ivl*2) r.ivl=2;
  else r.ivl=Math.round(r.ivl*2.2+1);
  r.next=dateOff(t,r.ivl); }
function rpJudge(){
  if(!recOK()){ alert('这台设备暂时不支持语音识别，用 🎯 比一比 也可以'); return; }
  var w=RP.list[RP.i];
  var b=$('#rp-judge');
  if(b) b.innerHTML='<div class="dicta-box rec">🎙️ 请大声读：'+esc(w.w)+' '+esc(w.py)+' …</div>';
  spkStart(function(t){ var bx=$('#rp-judge'); if(bx) bx.innerHTML='<div class="dicta-box">听到了：'+esc(t)+'…</div>'; },
    function(t){
      var bx=$('#rp-judge');
      var pw=wordPartner(w.w)||'';
      var hit=t.indexOf(w.w)>=0, hitP=pw&&t.indexOf(pw)>=0;
      var msg;
      if(hit) msg='🎯 一耳朵准！你读的就是 '+w.w+' '+w.py;
      else if(hitP) msg='🤏 差一点点：读成了 '+pw+'（'+(byWord(pw)?byWord(pw).py:'')+'）。再听一遍对比——后鼻音嘴巴张大！';
      else msg='👂 没太听清（听到：'+(t||'无')+'），离麦克风近一点再读一遍';
      if(bx) bx.innerHTML='<div class="fdb '+(hit?'ok':'no')+'">'+esc(msg)+'</div>'; }); }

/* ============ 反差魔法（写人反差 + 写事转折） ============ */
var CT={view:'menu',tab:'person',i:0,right:0,ans:false,first:false,person:'',p1:'',p2:'',p3:'',s1:'',s2:'',s3:''};
function captureCT(){
  var e1=$('#ct-p1'); if(e1) CT.p1=e1.value;
  var e2=$('#ct-p2'); if(e2) CT.p2=e2.value;
  var e3=$('#ct-p3'); if(e3) CT.p3=e3.value;
  var f1=$('#ct-s1'); if(f1) CT.s1=f1.value;
  var f2=$('#ct-s2'); if(f2) CT.s2=f2.value;
  var f3=$('#ct-s3'); if(f3) CT.s3=f3.value; }
function renderContrast(){
  if(CT.view==='menu') return renderCTMenu();
  if(CT.view==='eye') return renderCTEye();
  if(CT.view==='fill') return renderCTFill();
  if(CT.tab==='person') return renderCTPerson();
  if(CT.tab==='story') return renderCTStory();
  if(CT.tab==='scenery') return renderCTScenery();
  return renderCTNature(); }
function renderCTScenery(){
  var chips=function(arr,field){ var s='';
    for(var i=0;i<arr.length;i++)
      s+='<span class="chip" data-act="ct-chip" data-f="'+field+'" data-t="'+esc(arr[i])+'">'+esc(arr[i])+'</span>';
    return s; };
  var places=['公园','校园','天空','池塘','小河','我家阳台','大山','海边'];
  var norm=['安安静静','绿油油的','亮晶晶的','静得能听见风','慢慢悠悠'];
  var whens=['傍晚','下雨前','春天一到','天黑以后','太阳一出来','一夜大风后'];
  var becs=['热闹起来了','黑沉沉的','开满了花','唱起歌来','换上了新衣裳','安静下来了'];
  show(topbar('🪄 反差魔法','写一处会变脸的景')
    +'<div class="panel">'
    +'<div class="field"><label>① 写哪里</label><div class="chips">'+chips(places,'person')+'</div>'
    +'<input type="text" id="ct-person" value="'+esc(CT.person)+'" placeholder="或自己填"></div>'
    +'<div class="field"><label>② 它平时的样子</label><div class="chips">'+chips(norm,'p1')+'</div>'
    +'<input type="text" id="ct-p1" value="'+esc(CT.p1)+'"></div>'
    +'<div class="field"><label>③ 什么时候变了脸</label><div class="chips">'+chips(whens,'p2')+'</div>'
    +'<input type="text" id="ct-p2" value="'+esc(CT.p2)+'"></div>'
    +'<div class="field"><label>④ 变成了什么样</label><div class="chips">'+chips(becs,'p3')+'</div>'
    +'<input type="text" id="ct-p3" value="'+esc(CT.p3)+'"></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="ct-save">💾 拼好收进作品集</button></div>'
    +'<div class="gl" style="text-align:center">句子会拼成：「'+esc(CT.person||'哪里')+'平时'+esc(CT.p1||'…')+'；'+esc(CT.p2||'…')+'，它'+esc(CT.p3||'…')+'。」</div></div>'
    +'<div class="tip">学个样：池塘平时安安静静；春天一到，它叮叮咚咚唱起歌来。</div>'); }
function renderCTNature(){
  var chips=function(arr,field){ var s='';
    for(var i=0;i<arr.length;i++)
      s+='<span class="chip" data-act="ct-chip" data-f="'+field+'" data-t="'+esc(arr[i])+'">'+esc(arr[i])+'</span>';
    return s; };
  var whos=['乌龟','小猫','蜗牛','蚂蚁','蜜蜂','小狗','仙人掌','小草','梅花','向日葵'];
  var norm=['慢吞吞的','呼呼大睡','不声不响','小小的','胆子小小的'];
  var whens=['可是','一到夜里','遇到危险时','等呀等','冬天一到','有人靠近时'];
  var dids=['抢得飞快','亮起两盏小绿灯','扛起了大面包','挺直了腰','开出最艳的花','瞪圆了眼睛'];
  show(topbar('🪄 反差魔法','写一个有两面的小伙伴')
    +'<div class="panel">'
    +'<div class="field"><label>① 写谁（动物或植物）</label><div class="chips">'+chips(whos,'person')+'</div>'
    +'<input type="text" id="ct-person" value="'+esc(CT.person)+'" placeholder="或自己填"></div>'
    +'<div class="field"><label>② 它平时的样子</label><div class="chips">'+chips(norm,'p1')+'</div>'
    +'<input type="text" id="ct-p1" value="'+esc(CT.p1)+'"></div>'
    +'<div class="field"><label>③ 什么时候（转折开关）</label><div class="chips">'+chips(whens,'p2')+'</div>'
    +'<input type="text" id="ct-p2" value="'+esc(CT.p2)+'"></div>'
    +'<div class="field"><label>④ 它却……（反差越大越精彩）</label><div class="chips">'+chips(dids,'p3')+'</div>'
    +'<input type="text" id="ct-p3" value="'+esc(CT.p3)+'"></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="ct-save">💾 拼好收进作品集</button></div>'
    +'<div class="gl" style="text-align:center">句子会拼成：「'+esc(CT.person||'谁')+'平时'+esc(CT.p1||'…')+'；'+esc(CT.p2||'…')+'，它却'+esc(CT.p3||'…')+'。」</div></div>'
    +'<div class="tip">学个样：蚂蚁平时小小的；可面包屑一掉下来，它扛起的粮食比自己大好几倍。</div>'); }
var CTABNM={person:'写人',story:'写事',scenery:'写景',nature:'动植物'};
var CTWRNM={person:'一个有反差的人',story:'一个有弯的故事',scenery:'一处会变脸的景',nature:'一个有反差的小伙伴'};
function renderCTMenu(){
  var tabs='<div class="chips" style="justify-content:center">';
  for(var tb in CTABNM)
    tabs+='<span class="chip '+(CT.tab===tb?'on':'')+'" data-act="ct-tab" data-t="'+tb+'">'+({person:'🧑',story:'📖',scenery:'🏞️',nature:'🐾'}[tb])+' '+CTABNM[tb]+'</span>';
  tabs+='</div>';
  show(topbar('🪄 反差魔法',esc(CTWRNM[CT.tab]))
    +tabs
    +'<div class="tip">反差就是<b>惊喜弯</b>：平时像只猫，犯错时变成老虎；一开始倒霉，没想到后来…景会变脸，小动物也有两面。</div>'
    +'<div class="panel">'
    +'<button class="btn big" data-act="ct-eye">👀 火眼金睛找反差（'+STG.contrast.eye[CT.tab].length+' 题）</button>'
    +'<div class="btnrow"><button class="btn green" style="flex:1" data-act="ct-fill">✏️ 补全反差句</button></div>'
    +'<div class="btnrow"><button class="btn blue" style="flex:1" data-act="ct-write">🪄 我来写'+CTWRNM[CT.tab]+'</button></div>'
    +'</div>'); }
function renderCTEye(){
  var P=STG.contrast.eye[CT.tab]||[];
  if(CT.i>=P.length) return renderCTEnd('火眼金睛',CT.right,P.length);
  var it=P[CT.i];
  if(!CT.ans) CT.first=Math.random()<.5;
  var card=function(txt,lab){
    return '<button class="opt" style="grid-column:1/-1;text-align:left;font-size:16px;padding:14px" data-act="ct-eye-opt" data-k="'+lab+'">'
      +'<b style="color:#b8860b">'+lab+'．</b>'+esc(txt)+'</button>'; };
  show(topbar('👀 找反差',CT.i+1+' / '+P.length+' · 对 '+CT.right)
    +'<div class="dots">'+dotsHtml(P.length,CT.i)+'</div>'
    +'<div class="panel"><div class="gl" style="text-align:center">哪一句更精彩？</div>'
    +'<div class="opts" style="grid-template-columns:1fr;margin-top:8px">'
    +(CT.first?card(it.a,'A')+card(it.b,'B'):card(it.b,'A')+card(it.a,'B'))+'</div>'
    +'<div id="ct-fdb"></div>'
    +'</div>'); }
function ctEyeAns(k){
  if(CT.ans) return; CT.ans=true;
  var it=STG.contrast.eye[CT.tab][CT.i];
  var contrastLab=CT.first?'B':'A';
  var ok=(k===contrastLab);
  if(ok) CT.right++;
  var btns=document.querySelectorAll('[data-act="ct-eye-opt"]');
  for(var i=0;i<btns.length;i++){ if(!btns[i].classList||!btns[i].classList.add) continue;
    if(btns[i].getAttribute&&btns[i].getAttribute('data-k')===contrastLab) btns[i].classList.add('right'); }
  var fdb=$('#ct-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'好眼光！':'精彩的那个有反差。')+' '+esc(it.why)+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ct-next">'+(CT.i===STG.contrast.eye.length-1?'看成绩':'下一题')+' ›</button></div>'; }
function renderCTFill(){
  var P=STG.contrast.fill[CT.tab]||[];
  if(CT.i>=P.length) return renderCTEnd('补反差句',CT.right,P.length);
  var q=P[CT.i];
  var opts='';
  for(var i=0;i<q.opts.length;i++)
    opts+='<button class="opt" style="grid-column:1/-1;font-size:17px" data-act="ct-fill-opt" data-oi="'+i+'">'+esc(q.opts[i])+'</button>';
  show(topbar('✏️ 补反差句',CT.i+1+' / '+P.length+' · 对 '+CT.right)
    +'<div class="dots">'+dotsHtml(P.length,CT.i)+'</div>'
    +'<div class="panel"><div class="punct-text" style="font-size:18px">'+esc(q.s)+'</div>'
    +'<div class="opts" style="margin-top:12px">'+opts+'</div><div id="ct-fdb"></div></div>'); }
function ctFillAns(oi){
  if(CT.ans) return; CT.ans=true;
  var q=STG.contrast.fill[CT.tab][CT.i], ok=(oi===q.a);
  if(ok) CT.right++;
  var btns=document.querySelectorAll('[data-act="ct-fill-opt"]');
  for(var i=0;i<btns.length;i++){ if(!btns[i].classList||!btns[i].classList.add) continue;
    if(i===q.a) btns[i].classList.add('right');
    else if(i===oi&&!ok) btns[i].classList.add('wrong'); }
  var fdb=$('#ct-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'接得妙！':'更好的是「'+esc(q.opts[q.a])+'」。')+' '+esc(q.why)+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ct-next">'+(CT.i===STG.contrast.fill.length-1?'看成绩':'下一题')+' ›</button></div>'; }
function renderCTEnd(t,r,n){
  var st=r>=Math.ceil(n*.8)?3:(r>=Math.ceil(n*.6)?2:1);
  markToday(); addStars(st); save();
  show(topbar('🪄 '+t+'成绩','')
    +'<div class="panel result"><div class="r1">'+t+'（'+esc(CTABNM[CT.tab])+'反差）</div>'
    +'<div class="r2">'+r+' / '+n+'</div><div class="stars">'+new Array(st+1).join('⭐')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ct-write">🪄 试着自己写一个</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="contrast">回反差魔法</button></div></div>'); }
function renderCTPerson(){
  var chips=function(arr,field){ var s='';
    for(var i=0;i<arr.length;i++)
      s+='<span class="chip" data-act="ct-chip" data-f="'+field+'" data-t="'+esc(arr[i])+'">'+esc(arr[i])+'</span>';
    return s; };
  show(topbar('🪄 反差魔法','写一个有两面的人')
    +'<div class="panel">'
    +'<div class="field"><label>① 写谁</label><div class="chips">'+chips(STG.contrast.persons,'person')+'</div>'
    +'<input type="text" id="ct-person" value="'+esc(CT.person)+'" placeholder="或自己填"></div>'
    +'<div class="field"><label>② 平时的样子（选一个或自己写）</label><div class="chips">'+chips(STG.contrast.pNormal,'p1')+'</div>'
    +'<input type="text" id="ct-p1" value="'+esc(CT.p1)+'"></div>'
    +'<div class="field"><label>③ 什么时候露出另一面</label><div class="chips">'+chips(STG.contrast.pMoment,'p2')+'</div>'
    +'<input type="text" id="ct-p2" value="'+esc(CT.p2)+'"></div>'
    +'<div class="field"><label>④ 那一刻他变成了什么样（反差越大越精彩）</label><div class="chips">'+chips(STG.contrast.pVivid,'p3')+'</div>'
    +'<input type="text" id="ct-p3" value="'+esc(CT.p3)+'"></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="ct-save">💾 拼好收进作品集</button></div>'
    +'<div class="gl" style="text-align:center">句子会拼成：「'+esc(CT.person||'谁')+'平时'+esc(CT.p1||'…')+'，'+esc(CT.p2||'…')+'的时候，却'+esc(CT.p3||'…')+'。」</div></div>'
    +'<div class="tip">学个样：妈妈平时像猫一样温柔，我犯错时却变成老虎，吼完又偷偷给我塞糖吃。</div>'); }
function renderCTStory(){
  var chips=function(arr,field){ var s='';
    for(var i=0;i<arr.length;i++)
      s+='<span class="chip" data-act="ct-chip" data-f="'+field+'" data-t="'+esc(arr[i])+'">'+esc(arr[i])+'</span>';
    return s; };
  var s1=['一开始我以为…','真倒霉，…','一切都特别顺利，…','我天天等啊等，…'];
  var s2=['可是后来，','突然，','没想到，','谁知道，'];
  var s3=['原来…','我心里比吃了蜜还甜','我高兴得跳了起来','那一刻我觉得特别温暖'];
  show(topbar('🪄 反差魔法','给故事一个惊喜弯')
    +'<div class="panel">'
    +'<div class="field"><label>① 一开始（顺利/倒霉/以为）</label><div class="chips">'+chips(s1,'s1')+'</div>'
    +'<input type="text" id="ct-s1" value="'+esc(CT.s1)+'" placeholder="一开始我以为种子坏了"></div>'
    +'<div class="field"><label>② 转折词（选一个放在第二句开头）</label><div class="chips">'+chips(s2,'s2')+'</div>'
    +'<input type="text" id="ct-s2" value="'+esc(CT.s2)+'"></div>'
    +'<div class="field"><label>③ 后来怎么样了？心情如何？</label><div class="chips">'+chips(s3,'s3')+'</div>'
    +'<input type="text" id="ct-s3" value="'+esc(CT.s3)+'" placeholder="它一夜之间冒出了新芽！"></div>'
    +'<div class="btnrow"><button class="btn green big" data-act="ct-save">💾 拼好收进作品集</button></div></div>'
    +'<div class="tip">学个样：一开始我以为种子坏了；没想到，它一夜之间冒出了新芽！</div>'); }
function ctSave(){
  captureCT();
  var sents, wk;
  if(CT.tab==='person'){
    if(!CT.person||!CT.p1||!CT.p3){ alert('「写谁」「平时的样子」「变成什么样」要填哦'); return; }
    var s=CT.person+'平时'+CT.p1+'，';
    if(CT.p2) s+=CT.p2+'的时候，';
    s+='却'+CT.p3+'。';
    wk={id:'w'+Date.now(),type:'contrast',title:'🪄反差：'+CT.person,date:todayStr(),sents:[s]};
  } else if(CT.tab==='story'){
    if(!CT.s1||!CT.s3){ alert('「一开始」和「后来怎么样」要填哦'); return; }
    var mid=CT.s2?CT.s2+CT.s3:CT.s3;
    wk={id:'w'+Date.now(),type:'contrast',title:'🪄反差小故事',date:todayStr(),sents:[CT.s1+'。',mid+'。']};
  } else if(CT.tab==='scenery'){
    if(!CT.person||!CT.p1||!CT.p3){ alert('「写哪里」「平时的样子」「变成了什么样」要填哦'); return; }
    wk={id:'w'+Date.now(),type:'contrast',title:'🪄反差：'+CT.person,date:todayStr(),
      sents:[CT.person+'平时'+CT.p1+'；'+(CT.p2?CT.p2+'，':'')+'它'+CT.p3+'。']};
  } else {
    if(!CT.person||!CT.p1||!CT.p3){ alert('「写谁」「平时的样子」「它却怎样」要填哦'); return; }
    wk={id:'w'+Date.now(),type:'contrast',title:'🪄反差：'+CT.person,date:todayStr(),
      sents:[CT.person+'平时'+CT.p1+'；'+(CT.p2?CT.p2+'，':'')+'它却'+CT.p3+'。']};
  }
  prog.works.unshift(wk);
  markToday(); addStars(2); save();
  CT.p1=CT.p2=CT.p3=CT.s1=CT.s2=CT.s3=CT.person='';
  show(topbar('🪄 写好啦','')
    +'<div class="panel result"><div class="stars">✨</div>'
    +'<div class="r1">反差魔法生效！</div>'
    +wk.sents.map(function(x){ return '<div style="font-size:18px;margin:8px 0">'+esc(x)+'</div>'; }).join('')
    +'<div class="btnrow"><button class="btn big" data-act="ct-write">🪄 再写一个</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div></div>'); }

/* ============ 口语翻译官（口语 → 书面句） ============ */
var OW={view:'menu',i:0,right:0,ans:false,slots:null,cur:null,text:''};
function renderOW(){
  if(OW.view==='menu') return renderOWMenu();
  if(OW.view==='quiz') return renderOWQuiz();
  if(OW.view==='fill') return renderOWFill();
  return renderOWWrite(); }
function renderOWMenu(){
  show(topbar('🗣️ 口语翻译官','说的话 → 作文里的句子')
    +'<div class="tip">嘴巴说的「好开心、好香」，作文里要变成<b>看得见、听得到</b>的句子。这就是翻译官的工作！</div>'
    +'<div class="panel">'
    +'<button class="btn big" data-act="ow-quiz">🎧 翻译挑战（选对作文句，8 题）</button>'
    +'<div class="btnrow"><button class="btn green" style="flex:1" data-act="ow-fill">✏️ 补全魔法（把句子补具体）</button></div>'
    +'<div class="btnrow"><button class="btn blue" style="flex:1" data-act="ow-write">🪄 自己来变身</button></div>'
    +'</div>'); }
function renderOWQuiz(){
  if(OW.i>=STG.o2w.quiz.length) return renderOWEnd('翻译挑战',OW.right,STG.o2w.quiz.length);
  var q=STG.o2w.quiz[OW.i];
  var opts='';
  for(var i=0;i<q.opts.length;i++)
    opts+='<button class="opt" style="grid-column:1/-1;text-align:left;font-size:17px;padding:12px 14px" data-act="ow-quiz-opt" data-oi="'+i+'">'+String.fromCharCode(65+i)+'．'+esc(q.opts[i])+'</button>';
  show(topbar('🎧 翻译挑战',OW.i+1+' / '+STG.o2w.quiz.length+' · 对 '+OW.right)
    +'<div class="dots">'+dotsHtml(STG.o2w.quiz.length,OW.i)+'</div>'
    +'<div class="panel"><div class="gl" style="text-align:center">这句口语，翻译成作文句是？</div>'
    +'<div class="plaincard" style="font-size:22px;margin:8px 0">🗣️ '+esc(q.oral)+'</div>'
    +'<div class="opts" style="grid-template-columns:1fr">'+opts+'</div><div id="ow-fdb"></div></div>'); }
function owQuizAns(oi){
  if(OW.ans) return; OW.ans=true;
  var q=STG.o2w.quiz[OW.i], ok=(oi===q.a);
  if(ok) OW.right++;
  var btns=document.querySelectorAll('[data-act="ow-quiz-opt"]');
  for(var i=0;i<btns.length;i++){ if(!btns[i].classList||!btns[i].classList.add) continue;
    if(i===q.a) btns[i].classList.add('right');
    else if(i===oi&&!ok) btns[i].classList.add('wrong'); }
  var fdb=$('#ow-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(ok?'ok':'no')+'">'+(ok?'翻译得漂亮！':'作文句要让人看见画面：')+'「'+esc(q.opts[q.a])+'」</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ow-quiz-next">'+(OW.i===STG.o2w.quiz.length-1?'看成绩':'下一题')+' ›</button></div>'; }
function renderOWFill(){
  if(OW.i>=STG.o2w.fills.length) return renderOWEnd('补全魔法',OW.right,STG.o2w.fills.length);
  var q=STG.o2w.fills[OW.i];
  if(!OW.slots||OW.cur!==q){ OW.slots=new Array(q.slots.length); OW.cur=q; }
  var body=esc(q.s[0]);
  for(var i=0;i<q.slots.length;i++){
    body+='<button class="slot '+(OW.slots[i]?'ok':'')+'" data-act="ow-slot" data-si="'+i+'">'+(OW.slots[i]?esc(OW.slots[i]):'？')+'</button>';
    if(i+1<q.s.length+1&&q.s[i+1]!=null) body+=esc(q.s[i+1]); }
  var rows='';
  for(var j=0;j<q.slots.length;j++){
    rows+='<div class="field"><label>第 '+(j+1)+' 个空</label><div class="chips">';
    for(var k=0;k<q.slots[j].length;k++)
      rows+='<span class="chip" data-act="ow-fill-opt" data-si="'+j+'" data-t="'+esc(q.slots[j][k])+'">'+esc(q.slots[j][k])+'</span>';
    rows+='</div></div>'; }
  show(topbar('✏️ 补全魔法',OW.i+1+' / '+STG.o2w.fills.length+' · 对 '+OW.right)
    +'<div class="dots">'+dotsHtml(STG.o2w.fills.length,OW.i)+'</div>'
    +'<div class="panel"><div class="punct-text" style="font-size:18px">'+body+'</div>'+rows
    +'<div class="btnrow"><button class="btn big" data-act="ow-fill-check">✔️ 交卷</button></div>'
    +'<div id="ow-fdb"></div></div>'); }
function owFillCheck(){
  var q=STG.o2w.fills[OW.i];
  for(var i=0;i<q.slots.length;i++) if(!OW.slots[i]){ alert('还有空没填哦'); return; }
  var all=true;
  for(var j=0;j<q.slots.length;j++) if(OW.slots[j]!==q.slots[j][0]) all=false;
  if(all) OW.right++;
  var fdb=$('#ow-fdb');
  if(fdb) fdb.innerHTML='<div class="fdb '+(all?'ok':'no')+'">'+(all?'补充得真具体！':'橙色的空再想想——标准答案：'+q.slots.map(function(s){return s[0];}).join(' / '))+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ow-fill-next">'+(OW.i===STG.o2w.fills.length-1?'看成绩':'下一题')+' ›</button></div>';
  renderOWFill(); }
function renderOWWrite(){
  if(!OW.cur||!OW.cur.oral) OW.cur=STG.o2w.pairs[Math.floor(Math.random()*STG.o2w.pairs.length)];
  var tips=['身体有什么感觉？心跳、手心、嘴角、腿……','周围有什么声音？呼呼、噼里啪啦、沙沙……','它像什么？风像小刀子、像热锅上的蚂蚁……'];
  show(topbar('🪄 自己来变身','把口语变成作文句')
    +'<div class="panel"><div class="plaincard" style="font-size:22px">🗣️ '+esc(OW.cur.oral)+'</div>'
    +'<div class="chips" style="justify-content:center;margin-top:8px">'+tips.map(function(t){ return '<span class="chip ins">'+esc(t)+'</span>'; }).join('')+'</div>'
    +'<textarea class="ta" id="ow-text" placeholder="写成一句让人看得见画面的作文句……">'+esc(OW.text)+'</textarea>'
    +'<div class="btnrow"><button class="btn green big" data-act="ow-save">💾 收进作品集</button>'
    +'<button class="btn ghost" data-act="ow-another">🔄 换一句</button></div></div>'); }
function owSave(){
  var t=$('#ow-text');
  OW.text=(t&&t.value||'').trim();
  if(!OW.text){ alert('先写出你的作文句呀'); return; }
  prog.works.unshift({id:'w'+Date.now(),type:'o2w',title:'🗣️'+OW.cur.oral,date:todayStr(),sents:[OW.text]});
  markToday(); addStars(1); save();
  OW.text='';
  show(topbar('🗣️ 翻译完成','')
    +'<div class="panel result"><div class="r1">口语变成了书面句！</div>'
    +'<div style="font-size:18px;margin:8px 0">'+esc(OW.text||'')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ow-another">🪄 再变一句</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div></div>'); }
function renderOWEnd(t,r,n){
  var st=r>=Math.ceil(n*.8)?3:(r>=Math.ceil(n*.6)?2:1);
  markToday(); addStars(st); save();
  show(topbar('🗣️ '+t+'成绩','')
    +'<div class="panel result"><div class="r1">'+t+'</div>'
    +'<div class="r2">'+r+' / '+n+'</div><div class="stars">'+new Array(st+1).join('⭐')+'</div>'
    +'<div class="btnrow"><button class="btn big" data-act="ow-write">🪄 自己来变身</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="o2w">回翻译官</button></div></div>'); }

/* ============ 五感观察（看听闻摸心 五把钥匙） ============ */
var SS={scene:0,row:0,picked:[],wrong:null};
var OB={scene:'',vals:['','','','',''],pic:''};
var OB_Q=[
  {k:'看',ic:'👀',tip:'眼睛看到什么？颜色、形状、样子……'},
  {k:'听',ic:'👂',tip:'耳朵听到什么？声音、响动、安静……'},
  {k:'闻',ic:'👃',tip:'鼻子闻到什么？香味、味道……'},
  {k:'摸',ic:'✋',tip:'手摸上去什么感觉？软硬、冷热、光滑……'},
  {k:'心',ic:'❤️',tip:'心里有什么感觉？想到了什么？'}
];
function obReset(){ OB={scene:'',vals:['','','','',''],pic:''}; }
function obRead(){
  var se=$('#ob-scene'); if(se&&se.id==='ob-scene') OB.scene=String(se.value||'').trim();
  for(var i=0;i<OB_Q.length;i++){ var el=$('#ob-q'+i); if(el&&el.id==='ob-q'+i) OB.vals[i]=String(el.value||'').trim(); } }
function obBuildLines(){
  var out=[];
  for(var i=0;i<OB_Q.length;i++){ var v=String(OB.vals[i]||'').trim(); if(v) out.push({s:OB_Q[i].k,txt:v}); }
  return out; }
function bindObsFile(){
  var f=$('#ob-file');
  if(!f||!f.addEventListener) return;
  f.addEventListener('change',function(){
    var file=f.files&&f.files[0]; if(!file) return;
    var fr=new FileReader();
    fr.onload=function(){ OB.pic=fr.result||''; renderObsCard(); };
    fr.readAsDataURL(file); }); }
function renderObsCard(){
  var qs='';
  for(var i=0;i<OB_Q.length;i++){ var q=OB_Q[i];
    qs+='<div class="field"><label>'+q.ic+' '+q.k+'：'+esc(q.tip)+'</label>'
      +'<div style="display:flex;gap:6px;flex-wrap:wrap">'
      +'<input type="text" id="ob-q'+i+'" value="'+esc(OB.vals[i])+'" placeholder="用自己的话写下来" style="flex:1;min-width:160px">'
      +(recOK()?'<button class="btn ghost" data-act="ob-dict" data-i="'+i+'">🎙️ 说</button>':'')
      +'</div></div>'; }
  show(topbar('📷 今日观察卡','五问自己写')
    +'<div class="tip">选一样你今天看到的东西（或拍张照片），不用选答案——用自己的话回答五个问题。写下的句子会进「五感素材库」。</div>'
    +'<div class="panel"><div class="field"><label>🔎 我观察的是</label><input type="text" id="ob-scene" value="'+esc(OB.scene)+'" placeholder="例如：放学路上的桂花树 / 我的铅笔盒"></div>'
    +'<div class="field"><label>📷 拍一张（可不拍）</label><input type="file" accept="image/*" id="ob-file"><div class="gl">照片只帮你看着观察，不存进手机</div>'
    +(OB.pic?'<div class="scenebox" style="margin-top:8px"><img src="'+esc(OB.pic)+'" alt="观察照片"></div>':'')
    +'</div></div>'
    +'<div class="panel">'+qs+'</div>'
    +'<div class="btnrow"><button class="btn green big" data-act="ob-save">💾 存进五感素材库</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="senses">‹ 回五感观察</button></div>');
  bindObsFile(); }
function obSave(){
  obRead();
  var scene=String(OB.scene||'').trim();
  if(!scene){ alert('先写一写：你观察的是什么？'); return; }
  var items=obBuildLines();
  if(!items.length){ alert('五个问题至少写一句呀'); return; }
  var lines=[], tags=[];
  for(var i=0;i<items.length;i++){ lines.push(items[i].txt); tags.push(items[i].s); }
  var card={id:'ob'+Date.now(),d:todayStr(),scene:scene,tags:tags,items:items,lines:lines};
  prog.obsCards=prog.obsCards||[];
  prog.obsCards.unshift(card);
  senseBankAdd('📷 '+scene, lines);
  prog.senseBank.cards=prog.obsCards.slice();
  markToday(); addStars(1); save();
  OB.pic='';
  show(topbar('💾 观察卡存好啦','')
    +'<div class="panel result"><div class="r1">📷 观察卡收进五感素材库！</div>'
    +'<div class="gl">标签：'+esc(tags.join(' · '))+'　场景：'+esc(scene)+'</div>'
    +'<div class="gl">写话流水线第 5 步会多出带 📷 标签的素材句，点一下就能插进正文。</div>'
    +'<div class="btnrow"><button class="btn blue big" data-act="ob-new">📷 再写一张观察卡</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="senses">‹ 回五感观察</button></div></div>'); }
function renderSensesHome(){
  var cards='';
  for(var i=0;i<STG.senses.length;i++){ var sc=STG.senses[i];
    cards+='<button class="card" data-act="ss-scene" data-i="'+i+'">'
      +'<div class="ico">'+sc.emoji+'</div><div class="nm">'+esc(sc.name)+'</div>'
      +'<div class="ds">五感钥匙打开它</div></button>'; }
  var oc=prog.obsCards||[];
  var mine='';
  for(var m=0;m<oc.length&&m<3;m++){ var cd=oc[m];
    mine+='<div class="hrow"><div style="flex:1"><b>📷 '+esc(cd.scene)+'</b> <span class="gl">'+esc(cd.d||'')+' · 标签 '+esc((cd.tags||[]).join('/'))+'</span>'
      +'<div style="font-size:13px;color:#666">'+esc((cd.lines||[]).slice(0,5).join('；'))+'</div></div></div>'; }
  show(topbar('👓 五感观察','写作的眼睛')
    +'<div class="panel"><button class="btn blue big" data-act="ob-new">📷 今日观察卡'+(oc.length?'（已写 '+oc.length+' 张）':'')+'</button>'
    +'<div class="gl" style="margin-top:6px">拍一张或看一样东西，五问自己写——存进五感素材库，写话第 5 步点一下就能用。</div></div>'
    +'<div class="tip">大作家的秘密：<b>用五把钥匙打开一个地方</b>——眼睛看到、耳朵听到、鼻子闻到、手摸到、心里感到。挑一个地方，五把钥匙全用上！</div>'
    +(mine?'<div class="panel"><h3>📷 我的观察卡</h3>'+mine+'</div>':'')
    +'<div class="gl" style="margin:0 0 8px">🎬 示范场景（先看别人怎么用五把钥匙，再改成你自己的句子）：</div>'
    +'<div class="grid">'+cards+'</div>'); }
function renderSensesQ(){
  var sc=STG.senses[SS.scene];
  if(SS.row>=sc.lines.length) return renderSensesDone();
  var line=sc.lines[SS.row];
  var opts=shuffle(line.opts.slice());
  var chips='';
  for(var i=0;i<opts.length;i++)
    chips+='<button class="opt" style="grid-column:1/-1;text-align:left;font-size:16px" data-act="ss-opt" data-t="'+esc(opts[i])+'">'+esc(opts[i])+'</button>';
  show(topbar(sc.emoji+' '+esc(sc.name),'钥匙 '+(SS.row+1)+'/'+sc.lines.length)
    +'<div class="dots">'+dotsHtml(sc.lines.length,SS.row)+'</div>'
    +'<div class="panel"><div class="plaincard" style="font-size:22px">'+esc(line.s)+'什么？</div>'
    +'<div class="opts" style="grid-template-columns:1fr;margin-top:10px">'+chips+'</div>'
    +(SS.wrong?'<div class="fdb no" style="margin-top:10px">不对哦——这是别的钥匙的答案，再想想 '+esc(line.s)+'的是什么？</div>':'')
    +'</div>'); }
function ssAns(t){
  var sc=STG.senses[SS.scene];
  var line=sc.lines[SS.row];
  if(t===line.opts[0]){ SS.picked.push({sense:line.s,txt:t}); SS.row++; SS.wrong=null; renderSensesQ(); }
  else { SS.wrong=t; renderSensesQ(); } }
function renderSensesDone(){
  var sc=STG.senses[SS.scene];
  markToday(); addStars(2); save();
  var rows='';
  for(var i=0;i<SS.picked.length;i++)
    rows+='<div class="hrow"><div style="font-size:16px">'+esc(SS.picked[i].sense)+'：'+esc(SS.picked[i].txt)+'</div></div>';
  show(topbar(sc.emoji+' '+esc(sc.name),'五感全开！')
    +'<div class="panel result"><div class="r1">五把钥匙都打开了！</div>'
    +'<div class="hist" style="max-height:none">'+rows+'</div>'
    +'<div class="tip">写「'+esc(sc.name)+'」的时候，把这五句里的任意几句搬进作文，画面就活了。选完，加一句「改成你自己的句子」——点下面按钮，把示范句改成你自己的话。</div>'
    +moveBox('senses')
    +'<div class="btnrow"><button class="btn green big" data-act="ss-save">💾 存进作品集</button></div>'
    +'<div class="btnrow"><button class="btn blue big" data-act="ss-mine">✏️ 改成我自己的句子</button></div>'
    +'<div class="btnrow"><button class="btn ghost" style="flex:1" data-act="ss-scene" data-i="'+SS.scene+'">🔁 再来一遍</button>'
    +'<button class="btn ghost" style="flex:1" data-act="nav" data-k="senses">换个地方</button></div></div>'); }
function senseBankGroups(){
  var b=prog.senseBank;
  if(!b||!b.lines||!b.lines.length) return {};
  if(b.groups) return b.groups;
  return {_legacy:b.lines.slice()}; }
function senseBankAdd(groupName, lines){
  var groups=senseBankGroups();
  groups[groupName]=lines.slice();
  var all=[], seen={};
  for(var g in groups){ if(!Object.prototype.hasOwnProperty.call(groups,g)) continue;
    for(var j=0;j<groups[g].length;j++){ var l=groups[g][j]; if(!seen[l]){ seen[l]=1; all.push(l); } } }
  var bank={name:groupName,lines:all,groups:groups};
  if(prog.senseBank&&prog.senseBank.cards&&prog.senseBank.cards.length) bank.cards=prog.senseBank.cards;
  prog.senseBank=bank; }
function ssSave(){
  var sc=STG.senses[SS.scene];
  var sents=[];
  for(var i=0;i<SS.picked.length;i++) sents.push(SS.picked[i].txt);
  ssSaveLines(sents,sc); }
function ssSaveLines(sents,sc){
  prog.works.unshift({id:'w'+Date.now(),type:'senses',title:sc.emoji+sc.name+'·五感',date:todayStr(),sents:sents});
  senseBankAdd(sc.name||('scene'+SS.scene), sents);
  save();
  show(topbar('💾 存好啦','')
    +'<div class="panel result"><div class="r1">五感素材卡收进作品集！</div>'
    +'<div class="gl">写话流水线第 5 步会多出「👓 五感」素材句，点一下就能插进正文。</div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="nav" data-k="works">去作品集看看</button></div></div>'); }
function renderSensesMine(){
  var sc=STG.senses[SS.scene];
  var lines=[];
  for(var i=0;i<SS.picked.length;i++) lines.push(SS.picked[i].txt);
  show(topbar('✏️ 改成我自己的句子',esc(sc.name))
    +'<div class="tip">这五句是示范参考答案——把示范句改成你自己的话，每行一句，可改也可删。</div>'
    +'<div class="panel"><textarea class="ta" id="ss-mine" style="min-height:160px">'+esc(lines.join('\n'))+'</textarea>'
    +'<div class="btnrow"><button class="btn green big" data-act="ss-save-mine">💾 存进作品集</button></div>'
    +'<div class="btnrow"><button class="btn ghost big" data-act="ss-back">‹ 回去看看</button></div></div>'); }
function ssSaveMine(){
  var ta=$('#ss-mine');
  var raw=(ta&&ta.value||'').split(/\n+/);
  var lines=[];
  for(var i=0;i<raw.length;i++){ var t=String(raw[i]||'').trim(); if(t) lines.push(t); }
  if(!lines.length){ alert('至少留一句呀，写一句你自己的话'); return; }
  ssSaveLines(lines,STG.senses[SS.scene]); }

/* ============ 我的小伙伴（写作搭档） ============ */
var BD={emoji:'🐣',pick:false};
function renderBuddy(){
  var b=prog.buddy;
  if(!b||BD.pick){
    var emos=['🐣','🐰','🐱','🦊','🐼','🦄','🐙','🐸'], chips='';
    for(var i=0;i<emos.length;i++) chips+='<span class="chip '+(BD.emoji===emos[i]?'on':'')+'" data-act="bd-pick" data-t="'+emos[i]+'">'+emos[i]+'</span>';
    var form='<div class="panel"><h3>'+(b?'给 '+esc(b.name)+' 换个形象':'创建你的写作小伙伴')+'</h3>'
      +'<div class="chips" style="justify-content:center">'+chips+'</div>'
      +'<div class="field" style="margin-top:10px"><label>它叫什么名字</label><input type="text" id="bd-name" value="'+esc(b?b.name:'')+'" placeholder="例如：小黄豆（最多 6 个字）"></div>'
      +'<div class="btnrow"><button class="btn green big" data-act="bd-save">'+(b?'💾 保存':'🎉 和它成为搭档')+'</button></div></div>';
    if(b) form+='<div class="btnrow"><button class="btn ghost big" data-act="bd-back">‹ 回伙伴页</button></div>';
    show(topbar('🐣 我的小伙伴','写作搭档')
      +'<div class="tip">它是陪你写作的小伙伴：写作提示会说「讲给它听」，它还会出现在你印的书的封面上。</div>'+form);
    return; }
  var days=b.d?Math.max(1,Math.floor((new Date()-new Date(b.d.replace(/-/g,'/')))/86400000)+1):1;
  show(topbar('🐣 '+esc(b.name),'陪伴 '+days+' 天')
    +'<div class="panel" style="text-align:center"><div style="font-size:90px">'+esc(b.emoji)+'</div>'
    +'<div style="font-size:20px;font-weight:800">'+esc(b.name)+'</div>'
    +'<div class="gl" style="margin-top:6px">写作时它会听你讲、看你写的每一篇</div></div>'
    +'<div class="panel"><div class="btnrow"><button class="btn ghost" style="flex:1" data-act="bd-pick-mode">🎨 换形象 / 改名字</button></div>'
    +'<div class="gl" style="text-align:center;margin-top:8px">写作提示、今日一句、书封面都有它</div></div>'); }

document.addEventListener('click',function(e){
  var el=e.target.closest?e.target.closest('[data-act]'):null;
  if(!el) return;
  var act=el.getAttribute('data-act');
  var k=el.getAttribute('data-k'), i=el.getAttribute('data-i'), oi=el.getAttribute('data-oi');
  var c=el.getAttribute('data-c'), t=el.getAttribute('data-t'), id=el.getAttribute('data-id');
  switch(act){
    /* 导航 */
    case 'nav': nav(k); break;
    case 'back': back(); break;
    case 'home': home(); break;
    case 'home-mods': HMO.open=!HMO.open; renderHome(); break;
    /* 拼音 */
    case 'pmenu':
      NAV.push(viewNow);
      if(k==='diag') startDiag();
      else if(k==='listen') startListen();
      else if(k==='repeat') startRepeat();
      else if(k==='pick') startPick();
      break;
    case 'dz-audio': if(DG) playWord(WORDS.diag[DG.i].w); break;
    case 'dz-slow': if(DG) playWord(WORDS.diag[DG.i].w,null,true); break;
    case 'dz-opt': if(DG) dzAns(parseInt(oi,10)); break;
    case 'dz-next': if(DG) dzNext(); break;
    case 'ls-audio': if(LS) playWord(el.getAttribute('data-w')||LS.w); break;
    case 'ls-slow': if(LS) playWord(el.getAttribute('data-w')||LS.w,null,true); break;
    case 'ls-opt': if(LS) lsAns(c); break;
    case 'ls-again': if(LS) playSeq([LS.w,LS.pw],900); break;
    case 'ls-next': if(LS){ LS.i++; nextListenQ(); } break;
    case 'rp-play': if(RP){ stopAudio(); playWord(RP.list[RP.i].w); } break;
    case 'rp-slow': if(RP){ stopAudio(); playWord(RP.list[RP.i].w,null,true); } break;
    case 'rp-rec': rpRec(); break;
    case 'rp-mine': stopAudio(); playMine(); break;
    case 'rp-cmp': if(RP){ var w0=RP.list[RP.i].w; stopAudio(); playWord(w0);
      setTimeout(playMine,1500); } break;
    case 'rp-shadow': if(RP) rpShadow(); break;
    case 'rp-prev': if(RP){ RP.i=(RP.i-1+RP.list.length)%RP.list.length; REC.blob=null; renderRepeat(); } break;
    case 'rp-next': if(RP){ RP.i=(RP.i+1)%RP.list.length; REC.blob=null; renderRepeat(); } break;
    case 'pk-opt': if(PK) pkAns(parseInt(oi,10)); break;
    case 'pk-next': if(PK){ PK.i++; PK.ans=false; renderPickQ(); } break;
    /* 标点 */
    case 'pz-start': PZ.i=0; PZ.right=0; PZ.sel=null; renderPunctQ(); break;
    case 'pz-j': pzJudge(k); break;
    case 'pz-c': pzChoose(parseInt(oi,10)); break;
    case 'pz-pal': PZ.sel=t;
      (function(){
        var pal=$('#pz-pal');
        if(!pal||!pal.children) return;
        var bs=pal.children;
        for(var pi=0;pi<bs.length;pi++) bs[pi].className='pt'+(bs[pi].getAttribute&&bs[pi].getAttribute('data-t')===PZ.sel?' on':''); })();
      break;
    case 'pz-slot': (function(){
      var q=PUNCT.q[PZ.i], idx=parseInt(i,10);
      if(!PZ.fill||PZ.fill.done) return;
      if(PZ.sel){ PZ.fill.placed[idx]=PZ.sel; }
      else { PZ.fill.placed[idx]=undefined; }
      var txt=$('.punct-text'); if(txt) txt.innerHTML=fillHtml(q); })(); break;
    case 'pz-done': pzDone(); break;
    case 'pz-next': PZ.i++; PZ.sel=null;
      if(PZ.i>=PUNCT.q.length) renderPunctEnd(); else renderPunctQ(); break;
    /* 今日一句 */
    case 'dl-said': DL.step=1; renderDaily(); break;
    case 'dl-change': (function(){
      var seed=Math.floor(Math.random()*DAILY.prompts.length);
      DL.free=false; DL.p=DAILY.prompts[seed]; renderDaily(); })(); break;
    case 'dl-vault': (function(){
      var ta=$('#dl-text');
      if(ta) DL.text=(ta.value||'').trim();
      nav('vault'); })(); break;
    case 'dl-w': (function(){
      var ta=$('#dl-text');
      DL.text=(ta&&ta.value||'').trim();
      if(!DL.text){ alert('先写一句呀，不会的字用拼音'); return; }
      DL.step=2; renderDaily(); })(); break;
    case 'dl-check': DL.checks[parseInt(i,10)]=!DL.checks[parseInt(i,10)]; renderDaily(); break;
    case 'dl-done': dlDone(); break;
    case 'dl-new': newDL(); renderDaily(); break;
    case 'dl-free': (function(){ newDL(); DL.free=true; DL.p={who:'我',what:'想写什么就写什么',tip:'自由写：不按题目写，写一句完整的话，句末加上标点。'}; renderDaily(); })(); break;
    case 'dl-rev': dlReview(parseInt(i,10)); break;
    /* 流水线 */
    case 'pp-scenes': PIPE_ROT++; renderPipeHome(); break;
    case 'pp-scene': (function(){
      for(var si=0;si<PIPE.scenes.length;si++) if(PIPE.scenes[si].id===id) WP.scene=PIPE.scenes[si];
      if(!WP.scene) return;
      WP.pic=null; WP.step=1; WP.ans={}; WP.cards=[]; WP.read={}; WP.said=false; WP.speak=''; WP.peak=2; WP.cops=[false,false,false,false]; WP.pick=null; WP.mats=null; WP.frameKind=null;
      renderPipeStep(); })(); break;
    case 'pp-chip': (function(){
      var ks=['time','place','who','event'];
      for(var ci=0;ci<ks.length;ci++){ var ce=$('#pp-free-'+ks[ci]);
        if(ce&&ce.value.trim()) WP.ans[ks[ci]]=ce.value.trim(); }
      WP.ans[el.getAttribute('data-r')]=t;
      renderPipeStep(); })(); break;
    case 'pp-cause': (function(){ var ci=$('#pp-cause'); if(ci) ci.value=t; })(); break;
    case 'pp-next': pipeNext(); break;
    case 'pp-pick': (function(){
      var key=k, mt=el.getAttribute('data-m');
      if(!key||!mt) return;
      if(!WP.pick) WP.pick={detail:'',brief:'',drop:''};
      if(WP.pick[key]===mt){ WP.pick[key]=''; }
      else { var ks2=['detail','brief','drop'];
        for(var pi=0;pi<ks2.length;pi++) if(WP.pick[ks2[pi]]===mt) WP.pick[ks2[pi]]='';
        WP.pick[key]=mt; }
      renderPipeStep(); })(); break;
    case 'pp-prev': if(WP.step>1){ WP.step--; renderPipeStep(); } break;
    case 'pp-timer': pipeTimer(); break;
    case 'pp-sense': nav('senses'); break;
    case 'pp-said': if(WP.timerId){ clearInterval(WP.timerId); WP.timerId=null; } WP.step=5; renderPipeStep(); break;
    case 'pp-ins': (function(){
      var ta=$('#pp-c'+WP.focus);
      if(ta){ ta.value=(ta.value+t); WP.cards[WP.focus].text=ta.value; }
      if(el.getAttribute('data-vu')&&t) prog.vaultUsed[t]=1;
      save(); })(); break;
    case 'pp-read': (function(){
      var idx=parseInt(i,10);
      var sents=collectSents();
      if(sents[idx]) speakCN(sents[idx]);
      WP.read[idx]=1;
      renderPipeStep(); })(); break;
    case 'pp-fin': pipeFin(); break;
    case 'pp-readall': (function(){
      var sents=collectSents();
      for(var ri=0;ri<sents.length;ri++) WP.read[ri]=1;
      renderPipeStep(); })(); break;
    case 'pp-again': WP.scene=null; WP.pic=null; WP.step=1; renderPipeHome(); break;
    /* 保险箱 */
    case 'v-find': (function(){ var v=$('#vq'); if(v) VT.q=v.value; renderVault(); })(); break;
    case 'v-add': vaultAdd(c); break;
    case 'v-card': (function(){ var e2=charEntry(c); if(e2){ playWord(c); vaultAdd(c); } })(); break;
    case 'v-del': vaultDel(c); break;
    /* 作品集 */
    case 'wk-open': (function(){ var w=prog.works[parseInt(i,10)]; if(w){ WKO[w.id]=!WKO[w.id]; renderWorks(); } })(); break;
    case 'wk-cmp': (function(){ var w=prog.works[parseInt(i,10)]; if(w){ WKC[w.id]=!WKC[w.id]; renderWorks(); } })(); break;
    case 'wk-read': (function(){ var w=prog.works[parseInt(i,10)];
      if(w&&w.sents){ stopAudio(); speakCN(w.sents.join('，')); } })(); break;
    case 'wk-del': (function(){ var idx2=parseInt(i,10);
      if(confirm('确定删除这篇作品吗？')){ prog.works.splice(idx2,1); save(); renderWorks(); } })(); break;
    case 'wk-sent': (function(){ var w=prog.works[parseInt(i,10)];
      if(w&&!w.pub&&(w.type==='letter'||w.type==='invitation')){ w.pub=1; save(); if(!maybeCeremony()) renderWorks(); } })(); break;
    /* 二三阶 */
    case 'cer-go': if(k==='home') home(); else nav(k); break;
    case 'gm-syn': NAV.push(viewNow); startSyn(); break;
    case 'gm-ant': NAV.push(viewNow); startAnt(); break;
    case 'syn-opt': if(SY) synAns(parseInt(oi,10)); break;
    case 'syn-next': if(SY){ SY.i++; SY.ans=false; renderSynQ(); } break;
    case 'ant-tab': if(AT){ AT.mode=t; AT.sel=null; } renderAnt(); break;
    case 'ant-pick': if(AT) antPick(c); break;
    case 'ant-opt': if(AT) antAns(parseInt(oi,10)); break;
    case 'ant-next': if(AT){ AT.qi++; AT.ans=false; renderAnt(); } break;
    case 'rh-magic': if(RH){ RH.shown=true; renderRhQ(); } break;
    case 'rh-opt': if(RH) rhAns(parseInt(oi,10)); break;
    case 'rh-next': if(RH){ RH.i++; RH.ans=false; RH.shown=false; renderRhQ(); } break;
    case 'pmenu2-rh': startRh(); break;
    case 'rev-work': (function(){ var list=revEligible(); RV.w=list[parseInt(i,10)]||null; if(RV.w) renderRevWork(); })(); break;
    case 'rev-target': (function(){
      for(var ti=0;ti<STG.revTargets.length;ti++) if(STG.revTargets[ti].k===k){ RV.t=STG.revTargets[ti]; break; }
      if(RV.t&&RV.w) renderRevEdit(); })(); break;
    case 'rev-save': revSave(); break;
    case 'rev-back': renderRevWork(); break;
    case 'rev-continue': renderRevWork(); break;
    case 'st-pick': (function(){ var ts=detectiveTreasures(); ST.t=ts[parseInt(i,10)]; if(ST.t) renderStealWork(); })(); break;
    case 'st-use': (function(){ var m=$('#st-manual'); var v=(m&&m.value||'').trim();
      if(!v){ alert('先把句子粘进来'); return; }
      ST.t={text:v,why:'',book:''}; renderStealWork(); })(); break;
    case 'st-save': stSave(); break;
    case 'mn-pick': MN.p=STG.moments[parseInt(i,10)]; if(MN.p) renderMomentWrite(); break;
    case 'mn-save': mnSave(); break;
    case 'lt-tab': captureLT(); LT.tab=t; LT.wk=null; renderLetter(); break;
    case 'lt-to': captureLT(); LT.to=t; renderLetter(); break;
    case 'lt-greet': captureLT(); LT.greet=t; renderLetter(); break;
    case 'lt-bless': captureLT(); LT.bless=t; renderLetter(); break;
    case 'lt-save': ltSave(); break;
    case 'iv-save': ivSave(); break;
    case 'lt-sent': (function(){ var wk=LT.wk;
      if(!wk||!((wk.type==='letter')||(wk.type==='invitation'))) return;
      if(wk.pub) return;
      wk.pub=1; save();
      if(!maybeCeremony()) renderPaper(wk); })(); break;
    case 'lt-print': try{ window.print(); }catch(e){} break;
    case 'bk-book': captureBK(); BK.book=t; renderReview(); break;
    case 'bk-star': captureBK(); BK.star=parseInt(i,10); renderReview(); break;
    case 'bk-save': bkSave(); break;
    case 'op-pick': OP.t=STG.opTopics[parseInt(i,10)]; if(OP.t) renderOpWrite(); break;
    case 'op-save': opSave(); break;
    /* 写字三部曲 + 语音 */
    case 'v-stroke': showStrokes(c,false); break;
    case 'hw-play': if(HW.writer){ try{ HW.writer.hideCharacter(); HW.writer.showCharacter(); HW.writer.animateCharacter(); }catch(e){} } break;
    case 'hw-quiz': if(HW.writer){ try{ HW.writer.quiz({}); }catch(e){} } break;
    case 'hw-close': closeOverlay(); break;
    case 'dc-start': startDict(el.getAttribute('data-src')); break;
    case 'dt-audio': if(DC&&DC.list.length) playSyl(DC.list[DC.i]); break;
    case 'dt-slow': if(DC&&DC.list.length) playSyl(DC.list[DC.i],true); break;
    case 'dt-answer': DC.state='a'; renderDictQ(); break;
    case 'dt-mark': (function(){
      if(DC.state!=='a') return;
      if(k==='ok') DC.right++; else DC.wrong[DC.list[DC.i]]=1;
      DC.i++; DC.state='q'; renderDictQ(); })(); break;
    case 'dt-stroke': showStrokes(c,true); break;
    case 'dt-print': dictPaper(DC.list); break;
    case 'dt-blank': (function(){
      var pool=shuffle(dictPool('word')).slice(0,10);
      printView('<div class="printtitle">汉 字 听 写 纸</div>'
        +'<div class="printsub">姓名：＿＿＿＿＿　日期：＿＿＿＿＿　　家长照底下答案栏报读</div>'
        +blankRows(10)
        +'<div class="ansbar"><div class="printsub">答案：'+pool.join('　')+'</div></div>','听写纸'); })(); break;
    case 'dt-addvault': (function(){ var e2=charEntry(c); if(e2&&!inVault(c)){ prog.vault.push({c:c,py:e2.py,w:e2.w,d:todayStr()}); save(); } renderDictEnd(); })(); break;
    case 'cb-tog': if(CB.sel[c]) delete CB.sel[c]; else CB.sel[c]=1; renderCopybook(); break;
    case 'cb-find': (function(){ var q=$('#cb-q'); CB.q=(q&&q.value||'').trim().toLowerCase(); renderCopybook(); })(); break;
    case 'cb-add': CB.sel[c]=1; renderCopybook(); break;
    case 'cb-vault': (function(){
      for(var vi=0;vi<prog.vault.length;vi++) if(!prog.vault[vi].src) CB.sel[prog.vault[vi].c]=1;
      renderCopybook(); })(); break;
    case 'vb-count': VT.browse=parseInt(t,10)||0; renderVault(); break;
    case 'cb-mode': CB.mode=t; renderCopybook(); break;
    case 'cb-count': CB.count=parseInt(t,10); renderCopybook(); break;
    case 'cb-gen': renderCopybookView(); break;
    case 'pt-print': try{ window.print(); }catch(e){} break;
    case 'dl-dict': (function(){
      if(!recOK()) return;
      if(DL.speak==='on'){ spkStop(); DL.speak=DL.draft?'done':''; renderDaily(); return; }
      DL.speak='on';
      spkStart(function(txt){ DL.draft=txt; var b=$('#dl-live'); if(b) b.textContent=txt; },
        function(txt){ DL.draft=txt||DL.draft; DL.speak=DL.draft?'done':''; if(viewNow.k==='daily') renderDaily(); });
      renderDaily(); })(); break;
    case 'pp-dict': (function(){
      if(!recOK()) return;
      if(WP.speak==='on'){ spkStop(); WP.speak=WP.ans.spoken?'done':''; renderPipeStep(); return; }
      WP.speak='on';
      spkStart(function(txt){ WP.ans.spoken=txt; },
        function(txt){ WP.ans.spoken=txt||WP.ans.spoken; WP.speak=WP.ans.spoken?'done':''; if(viewNow.k==='pipe') renderPipeStep(); });
      renderPipeStep(); })(); break;
    /* 灵感抽抽乐 + 成书 */
    case 'dz-roll': (function(){
      var D=STG.dice;
      DZ.who=D.who[Math.floor(Math.random()*D.who.length)];
      DZ.where=D.where[Math.floor(Math.random()*D.where.length)];
      DZ.what=D.what[Math.floor(Math.random()*D.what.length)];
      DZ.mode='roll'; renderDiceRoll(); })(); break;
    case 'dz-save': dzSave(); break;
    case 'mb-new': MB={t:null,words:[],shown:false}; renderMadlib(); break;
    case 'mb-go': mbGo(); break;
    case 'mb-save': mbSave(); break;
    case 'wk-book': renderBook(); break;
    case 'rev-ai': revAI(); break;
    case 'ct-tab': CT.tab=t; CT.i=0; CT.right=0; CT.ans=false; renderCTMenu(); break;
    case 'ct-eye': CT.view='eye'; CT.i=0; CT.right=0; CT.ans=false; renderCTEye(); break;
    case 'ct-eye-opt': ctEyeAns(k); break;
    case 'ct-fill': CT.view='fill'; CT.i=0; CT.right=0; CT.ans=false; renderCTFill(); break;
    case 'ct-fill-opt': ctFillAns(parseInt(oi,10)); break;
    case 'ct-next': CT.i++; CT.ans=false;
      if(CT.view==='eye') renderCTEye(); else renderCTFill(); break;
    case 'ct-write': CT.view='write'; renderContrast(); break;
    case 'ct-chip': (function(){
      captureCT();
      var f=el.getAttribute('data-f');
      if(f&&t){ CT[f]=t; if(f==='person') CT.person=t; }
      renderContrast(); })(); break;
    case 'ct-save': ctSave(); break;
    case 'ow-quiz': OW.view='quiz'; OW.i=0; OW.right=0; OW.ans=false; renderOWQuiz(); break;
    case 'ow-quiz-opt': owQuizAns(parseInt(oi,10)); break;
    case 'ow-quiz-next': OW.i++; OW.ans=false; renderOWQuiz(); break;
    case 'ow-fill': OW.view='fill'; OW.i=0; OW.right=0; OW.ans=false; OW.cur=null; renderOWFill(); break;
    case 'ow-slot': (function(){ /* 点空清空该格 */
      var si=parseInt(i,10); if(OW.slots) OW.slots[si]=undefined; renderOWFill(); })(); break;
    case 'ow-fill-opt': (function(){
      var si=parseInt(el.getAttribute('data-si'),10);
      if(OW.slots) OW.slots[si]=t;
      renderOWFill(); })(); break;
    case 'ow-fill-check': owFillCheck(); break;
    case 'ow-fill-next': OW.i++; OW.cur=null; renderOWFill(); break;
    case 'ow-write': OW.view='write'; OW.cur=null; renderOWWrite(); break;
    case 'ow-another': OW.cur=null; OW.text=''; renderOWWrite(); break;
    case 'ow-save': owSave(); break;
    case 'ss-scene': SS.scene=parseInt(i,10)||0; SS.row=0; SS.picked=[]; SS.wrong=null; renderSensesQ(); break;
    case 'ss-opt': if(SS) ssAns(t); break;
    case 'mv-save': moveSave(k); break;
    case 'ss-save': ssSave(); break;
    case 'ss-mine': renderSensesMine(); break;
    case 'ss-back': renderSensesDone(); break;
    case 'ss-save-mine': ssSaveMine(); break;
    case 'ob-new': obReset(); renderObsCard(); break;
    case 'ob-save': obSave(); break;
    case 'ob-dict': (function(){
      if(!recOK()) return;
      var idx=parseInt(i,10); if(!(idx>=0&&idx<OB_Q.length)) return;
      obRead();
      if(SPK.on){ spkStop(); if(viewNow.k==='senses') renderObsCard(); return; }
      spkStart(function(txt){ OB.vals[idx]=txt; var el=$('#ob-q'+idx); if(el) el.value=txt; },
        function(txt){ if(txt) OB.vals[idx]=txt; OB.pic=OB.pic; if(viewNow.k==='senses') renderObsCard(); });
      renderObsCard(); })(); break;
    case 'bd-pick': BD.emoji=t; renderBuddy(); break;
    case 'bd-save': (function(){
      var el=$('#bd-name'); var nm=(el&&el.value||'').trim().slice(0,6);
      if(!nm){ alert('先给它起个名字呀'); return; }
      prog.buddy={name:nm,emoji:BD.emoji,d:prog.buddy?prog.buddy.d:todayStr()};
      BD.pick=false; markToday(); save(); renderBuddy(); })(); break;
    case 'bd-pick-mode': BD.pick=true; renderBuddy(); break;
    case 'bd-back': BD.pick=false; renderBuddy(); break;
    case 'pp-peak': WP.peak=parseInt(i,10)||0; renderPipeStep(); break;
    case 'pp-cops': WP.cops[parseInt(i,10)]=!WP.cops[parseInt(i,10)]; renderPipeStep(); break;
    case 'rp-judge': if(RP) rpJudge(); break;
    case 'sh-open': renderShop(); break;
    case 'sh-admin': renderShopAdmin(); break;
    case 'sh-add': (function(){
      var nm=$('#sh-nm'), co=$('#sh-cost');
      var n=(nm&&nm.value||'').trim();
      var c=parseInt(co&&co.value||'',10);
      if(!n){ alert('奖励名称要填'); return; }
      if(!c||c<1) c=10;
      prog.shop=prog.shop||[];
      prog.shop.push({nm:n,cost:c});
      save(); renderShopAdmin(); })(); break;
    case 'sh-del': prog.shop.splice(parseInt(i,10),1); save(); renderShopAdmin(); break;
    case 'sh-buy': (function(){
      var r=prog.shop[parseInt(i,10)];
      if(!r||prog.stars<r.cost) return;
      prog.stars-=r.cost;
      prog.redeemed=prog.redeemed||[];
      prog.redeemed.unshift({nm:r.nm,cost:r.cost,d:todayStr(),done:0});
      save(); renderShop(); })(); break;
    case 'sh-done': (function(){ var q=prog.redeemed[parseInt(i,10)];
      if(q){ q.done=1; save(); renderShop(); } })(); break;
    /* 36计工坊：标题 / 开头 / 结尾 */
    case 'cw-open': renderCraftItem(el.getAttribute('data-kind'), id); break;
    case 'cw-quiz': renderCraftQuiz(el.getAttribute('data-kind'), id); break;
    case 'cw-opt': cwAns(parseInt(oi,10)); break;
    case 'cw-save': cwSave(); break;
    case 'cw-back': renderCraft(el.getAttribute('data-kind')); break;
    /* 36计工坊 D：文体框架 */
    case 'fw-pick': FW.vals={}; renderFrameStep(el.getAttribute('data-kind'),0); break;
    case 'fw-ok': fwOk(el.getAttribute('data-kind'),parseInt(i,10)); break;
    case 'fw-save': fwSave(el.getAttribute('data-kind')); break;
    case 'fw-write': fwWrite(el.getAttribute('data-kind')); break;
    case 'fw-home': renderFrameHome(); break;
    /* 36计工坊 F/G：详略 · 自检 */
    case 'dt-opt': dtAns(parseInt(oi,10)); break;
    case 'dt-next': dtNext(); break;
    case 'dt-again': DT.i=0; DT.ans=false; DT.right=0; renderDetail(); break;
    case 'ck-tog': ckToggle(id); break;
    case 'ck-done': ckDone(); break;
    case 'ck-save': ckSave(); break;
    case 'ck-again': CK.sel={}; renderCheck(); break;
    /* 36计工坊 H/I：想象 · 日记 · 构思云 */
    case 'dia-w': DIA.w=t||''; DIA.e=($('#dia-e')&&$('#dia-e').value)||''; DIA.f=($('#dia-f')&&$('#dia-f').value)||''; renderDiary(); break;
    case 'dia-save': diaSave(); break;
    case 'dia-again': DIA.w=''; DIA.e=''; DIA.f=''; renderDiary(); break;
    case 'pl-ok': plOk(); break;
    case 'pl-save': plSave(); break;
    case 'pl-again': PLAN.i=0; PLAN.vals={}; renderPlan(); break;
  }});
document.addEventListener('focusin',function(e){
  var t=e.target;
  if(t&&t.id&&/^pp-c\d+$/.test(t.id)){ WP.focus=parseInt(t.id.slice(4),10); }});

/* 测试钩子（不影响线上） */
try{ window.__T={
  get prog(){return prog;}, get DG(){return DG;}, get LS(){return LS;},
  get PK(){return PK;}, get PZ(){return PZ;}, get WP(){return WP;}, get DL(){return DL;},
  get SY(){return SY;}, get AT(){return AT;}, get RH(){return RH;}, get RV(){return RV;},
  get ST(){return ST;}, get MN(){return MN;}, get LT(){return LT;}, get BK(){return BK;}, get OP(){return OP;},
  get DC(){return DC;}, get CT(){return CT;}, get OW(){return OW;}, get SS(){return SS;}, get OB(){return OB;}, get DT(){return DT;}, get DAILY(){return DAILY;}, get STG(){return STG;},
  get HMO(){return HMO;}, get PIPE_ROT(){return PIPE_ROT;}, get PIPE(){return PIPE;}, get WKC(){return WKC;}, get power(){return powerData();}, get todayTen(){return todayTen();} }; }catch(e){}

init();
})();
