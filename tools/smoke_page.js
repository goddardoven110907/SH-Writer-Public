// DOM 垫片冒烟测试：验证构建产物 (1)加载渲染不崩 (2)六模块全链走通
// 覆盖验收标准：听辨10题/体检32题/标点20题判分/流水线成品入作品集/heng反问机制
// 用法: node smoke_page.js <html文件路径>
var fs = require('fs');
var file = process.argv[2];
if (!file) { console.error('用法: node smoke_page.js <html>'); process.exit(2); }
var html = fs.readFileSync(file, 'utf8');

function makeEl(){
  return {
    innerHTML: '', textContent: '', value: '', disabled: false, style: {}, className: '',
    dataset: {}, files: null, children: null,
    classList: { add: function(){}, remove: function(){}, contains: function(){ return false; } },
    addEventListener: function(ev, fn){ if(!this._ev) this._ev={}; (this._ev[ev]=this._ev[ev]||[]).push(fn); }, appendChild: function(){}, remove: function(){}, click: function(){},
    closest: function(){ return null; }, getContext: function(){ return {}; }, toDataURL: function(){ return ''; }
  };
}
var appEl = makeEl();
var elMap = {};
var clickHandlers = [];
global.document = {
  querySelector: function(sel){ if(sel && sel.charAt(0)==='#' && Object.prototype.hasOwnProperty.call(elMap, sel.slice(1))) return elMap[sel.slice(1)]; return appEl; },
  getElementById: function(id){ if(Object.prototype.hasOwnProperty.call(elMap, id)) return elMap[id]; return appEl; },
  querySelectorAll: function(){ return []; },
  createElement: function(){ return makeEl(); },
  addEventListener: function(ev, fn){ if (ev === 'click') clickHandlers.push(fn); },
  body: { appendChild: function(){} }
};
global.window = { scrollTo: function(){}, addEventListener: function(){} };
global.localStorage = { getItem: function(){ return null; }, setItem: function(){}, removeItem: function(){} };
global.alert = function(m){ console.log('[alert]', m); };
global.confirm = function(){ return false; };
global.FileReader = function(){ this.result = null; };
global.FileReader.prototype.readAsDataURL = function(f){ this.result = (f && f.dataUrl) || 'data:image/png;base64,AAAA'; if (this.onload) this.onload(); };
global.Image = function(){ var self = this; self.width = 100; self.height = 100; var src = ''; Object.defineProperty(self, 'src', { set: function(v){ src = v; if (self.onload) self.onload(); }, get: function(){ return src; } }); };
global.Audio = function(){ this.play = function(){ return { catch: function(){} }; }; this.pause = function(){}; };
global.URL = { createObjectURL: function(){ return ''; } };

var scripts = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
if (scripts.length < 2) { console.error('!! 没有找到脚本'); process.exit(1); }
var code = scripts.map(function(s){
  return s.replace(/^<script>/, '').replace(/<\/script>$/, '');
}).join('\n;\n');
code += '\n;globalThis.__DATA=(typeof DATA!=="undefined")?DATA:null;';
try { eval(code); }
catch (e) { console.error('!! 脚本崩溃:', e.constructor.name, e.message); process.exit(1); }

if (appEl.innerHTML.indexOf('小作家工坊') < 0) {
  console.error('!! 首页未渲染'); process.exit(1);
}
var DATA = globalThis.__DATA, T = global.window.__T;
if (!T) { console.error('!! 测试钩子缺失'); process.exit(1); }

function click(dataset){
  var btn = {
    dataset: dataset, style: {}, textContent: '', className: '',
    getAttribute: function(n){
      var k = n.slice(5);
      return dataset[k] != null ? String(dataset[k]) : null;
    },
    classList: { add: function(){}, remove: function(){}, contains: function(){ return false; } }
  };
  clickHandlers.forEach(function(fn){
    fn({ target: { closest: function(sel){ return sel === '[data-act]' ? btn : null; } } });
  });
}
function fireEl(el, ev, payload){
  var ls = (el._ev && el._ev[ev]) || [];
  ls.forEach(function(fn){ fn(payload); });
}
function must(name, cond){
  if (!cond) { console.error('!! 断言失败: ' + name); process.exit(1); }
}
function phase(name, fn){
  try { fn(); } catch (e) { console.error('!! [' + name + ']崩溃:', e.constructor.name, e.message); process.exit(1); }
  console.log('  ✓', name);
}
function pickMats(){
  var ms = T.WP.mats || [];
  must('选材池至少3句', ms.length >= 3);
  click({ act: 'pp-pick', k: 'detail', m: ms[0].t });
  click({ act: 'pp-pick', k: 'brief', m: ms[1].t });
  click({ act: 'pp-pick', k: 'drop', m: ms[2].t });
  must('三句各归其位', T.WP.pick && T.WP.pick.detail === ms[0].t && T.WP.pick.brief === ms[1].t && T.WP.pick.drop === ms[2].t);
  click({ act: 'pp-next' });
}

/* 1. 听辨 10 题（全答对） */
phase('听辨游戏10题', function(){
  click({ act: 'nav', k: 'pinyin' });
  click({ act: 'pmenu', k: 'listen' });
  for (var i = 0; i < 10; i++) {
    var w = T.LS.w;
    must('第' + (i + 1) + '题有词', !!w);
    click({ act: 'ls-opt', c: w });
    click({ act: 'ls-next' });
  }
  must('听辨结算页', appEl.innerHTML.indexOf('听辨完成') >= 0);
  must('听辨满分10/10', T.LS.right === 10);
});

/* 2. 全面体检 32 题 */
phase('全面体检32题', function(){
  click({ act: 'nav', k: 'pinyin' });
  click({ act: 'pmenu', k: 'diag' });
  var n = DATA.words.diag.length;
  for (var i = 0; i < n; i++) {
    var q = DATA.words.diag[T.DG.i];
    click({ act: 'dz-opt', oi: String(q.a) });
    click({ act: 'dz-next' });
  }
  must('体检报告页', appEl.innerHTML.indexOf('体检完成') >= 0);
});

/* 3. 跟读台（无麦克风降级为影子跟读，不崩） */
phase('跟读对比·影子跟读降级', function(){
  click({ act: 'nav', k: 'pinyin' });
  click({ act: 'pmenu', k: 'repeat' });
  must('影子跟读按钮(无麦克风降级)', appEl.innerHTML.indexOf('影子跟读') >= 0);
  click({ act: 'rp-play' });
  click({ act: 'rp-next' });
  click({ act: 'rp-prev' });
});

/* 4. 看字选拼音 10 题 */
phase('看字选拼音10题', function(){
  click({ act: 'nav', k: 'pinyin' });
  click({ act: 'pmenu', k: 'pick' });
  var n = T.PK.list.length;
  must('10题生成', n === 10);
  for (var i = 0; i < n; i++) {
    var q = T.PK.list[T.PK.i];
    click({ act: 'pk-opt', oi: String(q.a) });
    click({ act: 'pk-next' });
  }
  must('选拼音结算页', appEl.innerHTML.indexOf('看字选拼音') >= 0);
  must('选拼音满分', T.PK.right === 10);
});

/* 5. 标点警察 20 题（fill 全按正确答案放，验证判分） */
phase('标点警察20题', function(){
  click({ act: 'nav', k: 'punct' });
  click({ act: 'pz-start' });
  var qs = DATA.punct.q;
  for (var i = 0; i < qs.length; i++) {
    var q = qs[i];
    if (q.type === 'judge') {
      click({ act: 'pz-j', k: q.a });
    } else if (q.type === 'choose') {
      click({ act: 'pz-c', oi: String(q.a) });
    } else {
      for (var s = 0; s < q.slots.length; s++) {
        click({ act: 'pz-pal', t: q.slots[s].accept[0] });
        click({ act: 'pz-slot', i: String(s) });
      }
      click({ act: 'pz-done' });
    }
    click({ act: 'pz-next' });
  }
  must('标点结算页', appEl.innerHTML.indexOf('巡逻结束') >= 0);
  must('标点20/20判分正确', T.PZ.right === 20);
});

/* 6. 今日一句：说→写→自查→星星 */
phase('今日一句全流程', function(){
  click({ act: 'nav', k: 'daily' });
  click({ act: 'dl-said' });
  appEl.value = '今天小猫追着毛线球跑来跑去。';
  click({ act: 'dl-w' });
  click({ act: 'dl-check', i: '0' });
  click({ act: 'dl-check', i: '1' });
  click({ act: 'dl-check', i: '2' });
  click({ act: 'dl-check', i: '3' });
  click({ act: 'dl-done' });
  must('今日一句结算', appEl.innerHTML.indexOf('小作家') >= 0);
  must('句子已入库', T.prog.sentences.length === 1 && T.prog.sentences[0].text.indexOf('毛线球') >= 0);
  must('复习已排期', T.prog.sentences[0].next > T.prog.sentences[0].d);
});

/* 7. 写话流水线六步 → 收进作品集 */
phase('写话流水线六步', function(){
  click({ act: 'nav', k: 'pipe' });
  click({ act: 'pp-scene', id: 'park' });
  click({ act: 'pp-peak', i: '3' });
  must('山顶标记生效', T.WP.peak === 3);
  appEl.value = '小红';
  click({ act: 'pp-next' });            /* 1 整体看 */
  click({ act: 'pp-next' });            /* 2 找要素(默认已选) */
  appEl.value = '';
  click({ act: 'pp-next' });            /* 3 想(选填) */
  click({ act: 'pp-said' });            /* 4 说 → 5 选材 */
  pickMats();
  must('进入写卡片', appEl.innerHTML.indexOf('开头') >= 0);
  appEl.value = '星期天早上，小红在公园的草地上放风筝。';
  click({ act: 'pp-next' });            /* 5 写 → 6 读 */
  must('进入读一遍', appEl.innerHTML.indexOf('出声读') >= 0);
  var ns = 5;
  for (var r = 0; r < ns; r++) click({ act: 'pp-read', i: String(r) });
  for (var c = 0; c < 4; c++) click({ act: 'pp-cops', i: String(c) });
  click({ act: 'pp-next' });
  appEl.value = '公园放风筝';
  click({ act: 'pp-fin' });
  must('一阶升阶证书', appEl.innerHTML.indexOf('初学者代表作达成') >= 0);
  must('作品已保存', T.prog.works.length === 1 && T.prog.works[0].sents.length === 5);
});

/* 8. 生字保险箱：heng 反问机制 + 入箱 */
phase('生字保险箱heng反问', function(){
  click({ act: 'nav', k: 'vault' });
  appEl.value = 'heng';
  click({ act: 'v-find' });
  must('反问横hen/heng', appEl.innerHTML.indexOf('还是') >= 0 && appEl.innerHTML.indexOf('横') >= 0 && appEl.innerHTML.indexOf('很') >= 0);
  click({ act: 'v-card', c: '横' });
  must('横已入箱', T.prog.vault.length === 1 && T.prog.vault[0].c === '横');
});

/* 9. 作品集徽章亮灯 */
phase('作品集与徽章', function(){
  click({ act: 'nav', k: 'works' });
  must('代表作徽章点亮', appEl.innerHTML.indexOf('badge on') >= 0 && appEl.innerHTML.indexOf('初学者代表作') >= 0);
  must('作品卡片展示', appEl.innerHTML.indexOf('公园放风筝') >= 0);
});

/* 10. 词语变装秀（近义词 10 题全对） */
phase('词语变装秀10题', function(){
  click({ act: 'nav', k: 'syn' });
  click({ act: 'gm-syn' });
  for (var i = 0; i < DATA.stages.syn.length; i++) {
    var q = DATA.stages.syn[T.SY.i];
    click({ act: 'syn-opt', oi: String(q.a) });
    click({ act: 'syn-next' });
  }
  must('换装结算页', appEl.innerHTML.indexOf('近义词换装') >= 0);
  must('换装满分', T.SY.right === 10);
});

/* 11. 反义词：连连看全配对 + 反着说 8 题 */
phase('反义词对对碰', function(){
  click({ act: 'nav', k: 'syn' });
  click({ act: 'gm-ant' });
  var pairs = DATA.stages.ant.pairs;
  for (var i = 0; i < pairs.length; i++) {
    click({ act: 'ant-pick', c: pairs[i][0] });
    click({ act: 'ant-pick', c: pairs[i][1] });
  }
  must('连连看全配对', appEl.innerHTML.indexOf('全部配对成功') >= 0);
  click({ act: 'ant-tab', t: 'quiz' });
  for (var j = 0; j < DATA.stages.ant.quiz.length; j++) {
    var q = DATA.stages.ant.quiz[T.AT.qi];
    click({ act: 'ant-opt', oi: String(q.a) });
    click({ act: 'ant-next' });
  }
  must('反着说结算', appEl.innerHTML.indexOf('反着说') >= 0);
  must('反着说满分', T.AT.qright === 8);
});

/* 12. 修辞变身器 12 题 */
phase('修辞变身器12题', function(){
  click({ act: 'nav', k: 'rhet' });
  for (var i = 0; i < T.RH.list.length; i++) {
    var q = T.RH.list[T.RH.i];
    if (q.kind === 'i') click({ act: 'rh-magic' });
    click({ act: 'rh-opt', oi: String(q.d.a) });
    click({ act: 'rh-next' });
  }
  must('变身结算页', appEl.innerHTML.indexOf('修辞变身器') >= 0);
  must('变身满分', T.RH.right === 12);
});

/* 13. 修改工作台：两轮修改 → 三稿 → 升专家阶证书 */
phase('修改工作台三稿', function(){
  must('11个修改目标', DATA.stages.revTargets.length === 11);
  click({ act: 'nav', k: 'rev' });
  click({ act: 'rev-work', i: '0' });
  click({ act: 'rev-target', k: 'act' });
  appEl.value = '星期天早上，小红在公园的草地上放风筝，她跑呀跑。';
  click({ act: 'rev-save' });
  must('第一稿存好', appEl.innerHTML.indexOf('存好啦') >= 0);
  click({ act: 'rev-continue' });
  click({ act: 'rev-target', k: 'feel' });
  appEl.value = '星期天早上，小红在公园的草地上放风筝，她高兴得跳了起来。';
  click({ act: 'rev-save' });
  must('三稿升专家阶证书', appEl.innerHTML.indexOf('高手代表作达成') >= 0);
  var tri = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].drafts && T.prog.works[w].drafts.length >= 2) tri = true;
  must('两轮修改记录在案', tri);
});

/* 14. 偷词行动：无宝藏时手动粘贴兜底 → 入保险箱 */
phase('偷词行动手动兜底', function(){
  click({ act: 'nav', k: 'steal' });
  must('无宝藏显示粘贴兜底', appEl.innerHTML.indexOf('粘贴') >= 0 || appEl.innerHTML.indexOf('宝藏本还是空的') >= 0);
  appEl.value = '小猫蹑手蹑脚地走近蝴蝶。';
  click({ act: 'st-use' });
  must('进入偷词三步', appEl.innerHTML.indexOf('挑出最亮的') >= 0);
  click({ act: 'st-save' });
  var st = false;
  for (var v = 0; v < T.prog.vault.length; v++) if (T.prog.vault[v].src) st = true;
  must('偷来的词入箱', st);
});

/* 15. 小事放大镜 → essay 入库 */
phase('小事放大镜', function(){
  click({ act: 'nav', k: 'moment' });
  click({ act: 'mn-pick', i: '0' });
  must('三段写作页', appEl.innerHTML.indexOf('第一段') >= 0 && appEl.innerHTML.indexOf('第二段') >= 0 && appEl.innerHTML.indexOf('第三段') >= 0 && appEl.innerHTML.indexOf('慢镜头') >= 0);
  elMap['mn-1'] = { value: '那天，我的牙突然松了，我害怕又高兴。' };
  elMap['mn-2'] = { value: '我先用舌头碰了碰，接着用手轻轻一摇，然后它「啪」地掉在手心里。' };
  elMap['mn-3'] = { value: '最后我把它放进小盒子，心里像放下了一块石头。' };
  click({ act: 'mn-save' });
  delete elMap['mn-1']; delete elMap['mn-2']; delete elMap['mn-3'];
  var es = null;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'essay') es = T.prog.works[w];
  must('小事入库', !!es);
  must('小事按三段存', es.paras && es.paras.length === 3 && es.paras[0].indexOf('那天') === 0 && es.paras[1].indexOf('我先用') === 0 && es.paras[2].indexOf('最后') === 0);
});

/* 16. 为真实读者写：写信发表 → 写作专家毕业证书 */
phase('写信发表毕业', function(){
  click({ act: 'nav', k: 'letter' });
  click({ act: 'lt-to', t: '奶奶' });
  appEl.value = '我想告诉你一件小事：我学会跳绳啦。';
  click({ act: 'lt-save' });
  must('勾选前无毕业证', appEl.innerHTML.indexOf('写作专家毕业') < 0);
  must('预览页有家长确认按钮', appEl.innerHTML.indexOf('lt-sent') >= 0);
  var pb0 = false;
  for (var w0 = 0; w0 < T.prog.works.length; w0++) if (T.prog.works[w0].type === 'letter' && T.prog.works[w0].pub) pb0 = true;
  must('勾选前信未发表', !pb0);
  click({ act: 'lt-sent' });
  must('确认后写作专家毕业证书', appEl.innerHTML.indexOf('写作专家毕业') >= 0);
  var pb = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'letter' && T.prog.works[w].pub) pb = true;
  must('信已发表入库', pb);
  click({ act: 'home' });
});

/* 17. 邀请卡 */
phase('邀请卡', function(){
  click({ act: 'nav', k: 'letter' });
  click({ act: 'lt-tab', t: 'invite' });
  appEl.value = '星期六下午';
  click({ act: 'iv-save' });
  must('邀请卡预览', appEl.innerHTML.indexOf('邀 请 卡') >= 0);
  var iv = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'invitation') iv = true;
  must('邀请卡入库', iv);
  click({ act: 'lt-sent' });
  var ivp = false;
  for (var w2 = 0; w2 < T.prog.works.length; w2++) if (T.prog.works[w2].type === 'invitation' && T.prog.works[w2].pub) ivp = true;
  must('邀请卡家长确认后发表', ivp);
});

/* 18. 读后感 + 观点 */
phase('读后感+观点', function(){
  click({ act: 'nav', k: 'review' });
  appEl.value = '小猪唏哩呼噜';
  click({ act: 'bk-star', i: '5' });
  click({ act: 'bk-save' });
  var rv = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'review') rv = true;
  must('读后感入库', rv);
  click({ act: 'nav', k: 'opinion' });
  click({ act: 'op-pick', i: '0' });
  appEl.value = '我觉得猫更适合当宠物，因为它不用出门遛。';
  click({ act: 'op-save' });
  var op = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'opinion') op = true;
  must('观点入库', op);
});

/* 19. 毕业徽章墙总检 */
phase('毕业徽章墙', function(){
  click({ act: 'nav', k: 'works' });
  must('发表小作家点亮', appEl.innerHTML.indexOf('发表小作家') >= 0);
  must('高手代表作点亮', appEl.innerHTML.indexOf('高手代表作') >= 0);
  must('词语魔法师点亮', appEl.innerHTML.indexOf('词语魔法师') >= 0);
  must('作品类型标签', appEl.innerHTML.indexOf('✉️ 信') >= 0 && appEl.innerHTML.indexOf('📮 已发表') >= 0);
});

/* 20. 听写考场：8 题全对 + 听写纸打印视图 */
phase('听写考场', function(){
  click({ act: 'nav', k: 'dict' });
  must('考场首页', appEl.innerHTML.indexOf('听写考场') >= 0);
  click({ act: 'dc-start', src: 'word' });
  for (var i = 0; i < 8; i++) {
    click({ act: 'dt-answer' });
    click({ act: 'dt-mark', k: 'ok' });
  }
  must('听写结算', appEl.innerHTML.indexOf('听写完成') >= 0);
  must('听写8/8', T.DC.right === 8);
  click({ act: 'dt-print' });
  must('听写纸视图', appEl.innerHTML.indexOf('听写纸') >= 0 && appEl.innerHTML.indexOf('class="tz"') >= 0);
  click({ act: 'back' });
  click({ act: 'dt-blank' });
  must('空白听写纸含答案栏', appEl.innerHTML.indexOf('答案') >= 0);
});

/* 21. 字帖工坊：选字生成田字格 */
phase('字帖工坊', function(){
  click({ act: 'nav', k: 'copybook' });
  click({ act: 'cb-tog', c: '班' });
  click({ act: 'cb-mode', t: 'pinyin' });
  click({ act: 'cb-gen' });
  must('字帖视图', appEl.innerHTML.indexOf('田 字 格 练 习') >= 0 && appEl.innerHTML.indexOf('看拼音写汉字') >= 0);
  click({ act: 'back' });
});

/* 22. 笔顺入口（shim 无 HanziWriter 全局，走兜底不崩）+ 语音按钮按能力隐藏 */
phase('笔顺兜底与语音降级', function(){
  click({ act: 'nav', k: 'vault' });
  appEl.value = 'heng';
  click({ act: 'v-find' });
  click({ act: 'v-stroke', c: '横' });
  must('笔顺兜底不崩', appEl.innerHTML.indexOf('heng') >= 0);
  click({ act: 'nav', k: 'daily' });
  must('无语音识别时按钮隐藏', appEl.innerHTML.indexOf('说给工坊听') < 0);
});

/* 23. 灵感抽抽乐：骰子故事 + 填词变故事 + 印成我的书 */
phase('灵感抽抽乐+成书', function(){
  click({ act: 'nav', k: 'dice' });
  click({ act: 'dz-roll' });
  must('骰子三要素', appEl.innerHTML.indexOf('再摇一次') >= 0);
  appEl.value = '一天，小狗在大树上捡到了红气球，它高兴得转圈圈。';
  click({ act: 'dz-save' });
  var dc1 = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'dice') dc1 = true;
  must('骰子故事入库', dc1);
  click({ act: 'nav', k: 'dice' });
  click({ act: 'mb-new' });
  appEl.value = '小猫';
  click({ act: 'mb-go' });
  must('填词故事揭晓', appEl.innerHTML.indexOf('再摇一次') < 0 && appEl.innerHTML.indexOf('揭晓') >= 0);
  click({ act: 'mb-save' });
  click({ act: 'nav', k: 'works' });
  click({ act: 'wk-book' });
  must('我的书打印视图', appEl.innerHTML.indexOf('我 的 作 品 集') >= 0);
});

/* 24. 星星商店：家长进货 → 兑换 → 核销 */
phase('星星商店', function(){
  click({ act: 'nav', k: 'works' });
  click({ act: 'sh-open' });
  click({ act: 'sh-admin' });
  appEl.value = '去公园放风筝';
  click({ act: 'sh-add' });
  must('进货成功', appEl.innerHTML.indexOf('去公园放风筝') >= 0);
  click({ act: 'sh-open' });
  click({ act: 'sh-buy', i: '0' });
  must('兑换记录', appEl.innerHTML.indexOf('我的兑换') >= 0 && T.prog.redeemed.length === 1);
  click({ act: 'sh-done', i: '0' });
  must('核销完成', T.prog.redeemed[0].done === 1);
});

/* 25. back 导航栈：子视图回菜单、菜单回主页 */
phase('back导航栈', function(){
  click({ act: 'home' });
  click({ act: 'nav', k: 'pinyin' });
  click({ act: 'pmenu', k: 'listen' });
  click({ act: 'back' });
  must('back回修理站菜单', appEl.innerHTML.indexOf('拼音修理站') >= 0);
  click({ act: 'back' });
  must('back回主页', appEl.innerHTML.indexOf('小作家工坊') >= 0);
});

/* 26. 反差魔法：四类池（写人/写事/写景/动植物）识别+补全+写景成句 */
phase('反差魔法', function(){
  click({ act: 'nav', k: 'contrast' });
  click({ act: 'ct-eye' });
  var pe = DATA.stages.contrast.eye.person;
  for (var i = 0; i < pe.length; i++) {
    click({ act: 'ct-eye-opt', k: T.CT.first ? 'B' : 'A' });
    click({ act: 'ct-next' });
  }
  must('找反差成绩', appEl.innerHTML.indexOf('火眼金睛') >= 0);
  must('写人反差满分', T.CT.right === pe.length);
  click({ act: 'nav', k: 'contrast' });
  click({ act: 'ct-fill' });
  var pf = DATA.stages.contrast.fill.person;
  for (var j = 0; j < pf.length; j++) {
    click({ act: 'ct-fill-opt', oi: String(DATA.stages.contrast.fill.person[T.CT.i].a) });
    click({ act: 'ct-next' });
  }
  must('写人补句满分', T.CT.right === pf.length);
  click({ act: 'nav', k: 'contrast' });
  click({ act: 'ct-tab', t: 'scenery' });
  var se = DATA.stages.contrast.eye.scenery;
  click({ act: 'ct-eye' });
  for (var k = 0; k < se.length; k++) {
    click({ act: 'ct-eye-opt', k: T.CT.first ? 'B' : 'A' });
    click({ act: 'ct-next' });
  }
  must('写景反差满分', T.CT.right === se.length);
  click({ act: 'nav', k: 'contrast' });
  click({ act: 'ct-tab', t: 'nature' });
  var nf = DATA.stages.contrast.fill.nature;
  click({ act: 'ct-fill' });
  for (var m = 0; m < nf.length; m++) {
    click({ act: 'ct-fill-opt', oi: String(DATA.stages.contrast.fill.nature[T.CT.i].a) });
    click({ act: 'ct-next' });
  }
  must('动植物补句满分', T.CT.right === nf.length);
  click({ act: 'nav', k: 'contrast' });
  click({ act: 'ct-write' });
  click({ act: 'ct-chip', f: 'person', t: '池塘' });
  click({ act: 'ct-chip', f: 'p1', t: '安安静静' });
  click({ act: 'ct-chip', f: 'p2', t: '春天一到' });
  click({ act: 'ct-chip', f: 'p3', t: '唱起歌来' });
  appEl.value = '安安静静';
  click({ act: 'ct-save' });
  var cw = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'contrast') cw = true;
  must('写景反差句入库', cw && T.prog.works[0].sents[0].indexOf('池塘平时安安静静') === 0);
});

/* 27. 五感观察：场景五钥匙全对 + 素材卡入库 + 流水线素材句就绪 */
phase('五感观察', function(){
  click({ act: 'nav', k: 'senses' });
  click({ act: 'ss-scene', i: '0' });
  var sc = DATA.stages.senses[0];
  for (var r = 0; r < sc.lines.length; r++) click({ act: 'ss-opt', t: sc.lines[r].opts[0] });
  must('五把钥匙都打开了', appEl.innerHTML.indexOf('五把钥匙都打开了') >= 0);
  click({ act: 'ss-save' });
  var sw = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'senses') sw = true;
  must('五感素材卡入库', sw);
  must('senseBank就绪', T.prog.senseBank && T.prog.senseBank.lines.length === 5);
});

/* 27. 口语翻译官：挑战13题+补全8题+自己变身入库 */
phase('口语翻译官', function(){
  click({ act: 'nav', k: 'o2w' });
  click({ act: 'ow-quiz' });
  var qn = DATA.stages.o2w.quiz.length;
  for (var i = 0; i < qn; i++) {
    click({ act: 'ow-quiz-opt', oi: String(DATA.stages.o2w.quiz[T.OW.i].a) });
    click({ act: 'ow-quiz-next' });
  }
  must('翻译挑战成绩', appEl.innerHTML.indexOf('翻译挑战') >= 0);
  must('翻译满分', T.OW.right === qn);
  click({ act: 'nav', k: 'o2w' });
  click({ act: 'ow-fill' });
  for (var j = 0; j < DATA.stages.o2w.fills.length; j++) {
    var f = DATA.stages.o2w.fills[T.OW.i];
    for (var s = 0; s < f.slots.length; s++) click({ act: 'ow-fill-opt', si: String(s), t: f.slots[s][0] });
    click({ act: 'ow-fill-check' });
    click({ act: 'ow-fill-next' });
  }
  must('补全满分', T.OW.right === DATA.stages.o2w.fills.length);
  click({ act: 'nav', k: 'o2w' });
  click({ act: 'ow-write' });
  appEl.value = '我一下子蹦了三尺高，书包都甩飞了。';
  click({ act: 'ow-save' });
  var ow = false;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].type === 'o2w') ow = true;
  must('翻译句入库', ow);
});

/* 28. 字库可达性：保险箱按笔画翻字库 + 字帖拼音挑字 */
phase('2万字库可浏览可挑字', function(){
  click({ act: 'nav', k: 'vault' });
  click({ act: 'vb-count', t: '10' });
  must('按笔画翻字库', appEl.innerHTML.indexOf('10画共') >= 0);
  click({ act: 'nav', k: 'copybook' });
  appEl.value = 'heng';
  click({ act: 'cb-find' });
  must('字帖拼音查字有结果', appEl.innerHTML.indexOf('横') >= 0);
  click({ act: 'cb-add', c: '横' });
  must('字帖可选入字库字', appEl.innerHTML.indexOf('已选') >= 0);
});

/* 31. 写作小伙伴 */
phase('写作小伙伴', function(){
  click({ act: 'nav', k: 'buddy' });
  click({ act: 'bd-pick', t: '🦊' });
  appEl.value = '小黄豆';
  click({ act: 'bd-save' });
  must('伙伴已创建', T.prog.buddy && T.prog.buddy.name === '小黄豆' && T.prog.buddy.emoji === '🦊');
  click({ act: 'home' });
  must('首页显示伙伴', appEl.innerHTML.indexOf('小黄豆') >= 0);
});

/* 32. 上传照片走完 7 步（P0-1：bindPipeFile 绑定 + 缺 hints 降级自由输入） */
phase('上传照片走完7步', function(){
  click({ act: 'nav', k: 'pipe' });
  appEl.files = [{ dataUrl: 'data:image/png;base64,AAAA' }];
  fireEl(appEl, 'change', {});
  must('上传后进入第1步', T.WP.scene && T.WP.scene.id === '_up' && T.WP.step === 1);
  appEl.value = '小明';
  click({ act: 'pp-next' });
  must('第2步不崩且可自由输入', appEl.innerHTML.indexOf('时间') >= 0 && appEl.innerHTML.indexOf('pp-free-time') >= 0);
  appEl.value = '周末';
  click({ act: 'pp-next' });
  must('第3步不崩且可自由输入', appEl.innerHTML.indexOf('起因') >= 0 && appEl.innerHTML.indexOf('pp-cause') >= 0);
  appEl.value = '想去公园玩';
  click({ act: 'pp-next' });
  click({ act: 'pp-said' });
  pickMats();
  must('进入写卡片', appEl.innerHTML.indexOf('开头') >= 0);
  appEl.value = '周末，小明在公园里放风筝。';
  click({ act: 'pp-next' });
  must('进入读一遍', appEl.innerHTML.indexOf('出声读') >= 0);
  click({ act: 'pp-readall' });
  click({ act: 'pp-next' });
  appEl.value = '放风筝';
  click({ act: 'pp-fin' });
  var upw = null;
  for (var w = 0; w < T.prog.works.length; w++) if (T.prog.works[w].sceneId === '_up') upw = T.prog.works[w];
  must('上传照片作品入库', !!upw && upw.type === 'picture' && upw.title === '放风筝');
});

/* 33. P0-2 五感素材卡累加：两个场景都在 + 第5步 chips 两组都在 + 旧单槽兼容 */
phase('五感素材卡累加', function(){
  click({ act: 'nav', k: 'senses' });
  click({ act: 'ss-scene', i: '1' });
  var sc1 = DATA.stages.senses[1];
  for (var r = 0; r < sc1.lines.length; r++) click({ act: 'ss-opt', t: sc1.lines[r].opts[0] });
  click({ act: 'ss-save' });
  var groups = T.prog.senseBank && T.prog.senseBank.groups;
  must('两场景分组都在', groups && groups[DATA.stages.senses[0].name] && groups[sc1.name]);
  must('素材句累加到10句', T.prog.senseBank.lines.length === 10);
  var a0 = DATA.stages.senses[0].lines[0].opts[0].slice(0, 8);
  var a1 = sc1.lines[0].opts[0].slice(0, 8);
  click({ act: 'nav', k: 'pipe' });
  click({ act: 'pp-scene', id: 'park' });
  appEl.value = '我';
  click({ act: 'pp-next' });
  click({ act: 'pp-next' });
  click({ act: 'pp-said' });
  pickMats();
  must('第5步五感chips两组都在', appEl.innerHTML.indexOf(a0) >= 0 && appEl.innerHTML.indexOf(a1) >= 0);
  T.prog.senseBank = { name: '旧场景', lines: ['旧素材句'] };
  click({ act: 'nav', k: 'senses' });
  click({ act: 'ss-scene', i: '2' });
  var sc2 = DATA.stages.senses[2];
  for (var r2 = 0; r2 < sc2.lines.length; r2++) click({ act: 'ss-opt', t: sc2.lines[r2].opts[0] });
  click({ act: 'ss-save' });
  must('旧单槽值兼容保留', T.prog.senseBank.lines.indexOf('旧素材句') >= 0 && T.prog.senseBank.lines.length === 6 && T.prog.senseBank.groups._legacy);
});

/* 34. P0-3 升阶门槛：无标题/缺标点/原样存两次都不解锁；旧数据完整作品可解锁 */
phase('升阶门槛不空转', function(){
  var w0 = T.prog.works, s0 = T.prog.stageSeen;
  T.HMO.open = true;
  T.prog.works = []; T.prog.stageSeen = {};
  click({ act: 'home' });
  must('空作品时二阶锁定', appEl.innerHTML.indexOf('完成一篇看图写话解锁') >= 0);
  T.prog.works = [{id:'t1',type:'picture',title:'',sents:['一。','二。','三。'],meta:{named:1}}];
  click({ act: 'home' });
  must('无标题不解锁二阶', appEl.innerHTML.indexOf('完成一篇看图写话解锁') >= 0);
  T.prog.works = [{id:'t2',type:'picture',title:'小标题',sents:['一。','二。','三。'],meta:{named:0}}];
  click({ act: 'home' });
  must('未自己起标题不解锁二阶', appEl.innerHTML.indexOf('完成一篇看图写话解锁') >= 0);
  T.prog.works = [{id:'t3',type:'picture',title:'小标题',sents:['一','二。','三。'],meta:{named:1}}];
  click({ act: 'home' });
  must('句末标点不全不解锁二阶', appEl.innerHTML.indexOf('完成一篇看图写话解锁') >= 0);
  T.prog.works = [{id:'t4',type:'picture',title:'旧作品',sents:['一。','二。','三。']}];
  click({ act: 'home' });
  must('旧数据完整作品可解锁二阶', appEl.innerHTML.indexOf('完成一篇看图写话解锁') < 0);
  must('二阶解锁后三阶仍锁定', appEl.innerHTML.indexOf('一篇短文改出三稿解锁') >= 0);
  T.prog.works = [{id:'t5',type:'picture',title:'小标题',sents:['一。','二。','三。'],meta:{named:1},drafts:[{d:'d',target:'act',text:'改了。'},{d:'d',target:'act',text:'又改了。'}]}];
  click({ act: 'home' });
  must('两次目标相同不解锁三阶', appEl.innerHTML.indexOf('一篇短文改出三稿解锁') >= 0);
  T.prog.works = [{id:'t6',type:'picture',title:'小标题',sents:['一。','二。','三。'],meta:{named:1},drafts:[{d:'d',target:'act',text:'改了。'},{d:'d',target:'feel',text:'改了。'}]}];
  click({ act: 'home' });
  must('原样保存两份不解锁三阶', appEl.innerHTML.indexOf('一篇短文改出三稿解锁') >= 0);
  T.prog.works = [{id:'t7',type:'picture',title:'小标题',sents:['一。','二。','三。'],meta:{named:1},drafts:[{d:'d',target:'act',text:'他跑了起来。'},{d:'d',target:'feel',text:'他心里高兴得开了花。'}]}];
  click({ act: 'home' });
  must('同篇两稿有差异且目标不同解锁三阶', appEl.innerHTML.indexOf('一篇短文改出三稿解锁') < 0);
  T.prog.works = w0; T.prog.stageSeen = s0;
  T.HMO.open = false;
  click({ act: 'home' });
});

/* 35. P0-4 修改台差分：原样保存被拦；加动作/换好词/加心情有通过和未过话术 */
phase('修改台差分反馈', function(){
  var elig = [], idx = -1, w = null;
  for (var i = 0; i < T.prog.works.length; i++) {
    var ww = T.prog.works[i];
    if (ww.type === 'picture' || ww.type === 'essay') {
      elig.push(ww);
      if (!w && ww.drafts && ww.drafts.length >= 2) { w = ww; idx = elig.length - 1; }
    }
  }
  must('找到已改两稿的作品', !!w && idx >= 0);
  click({ act: 'nav', k: 'rev' });
  click({ act: 'rev-work', i: String(idx) });
  var n0 = w.drafts.length;
  var cur = w.drafts[w.drafts.length - 1].text;
  click({ act: 'rev-target', k: 'act' });
  appEl.value = cur;
  click({ act: 'rev-save' });
  must('原样保存被拦', w.drafts.length === n0 && appEl.innerHTML.indexOf('存好啦') < 0);
  click({ act: 'rev-target', k: 'act' });
  appEl.value = cur + '真好看。';
  click({ act: 'rev-save' });
  must('加动作未过话术', appEl.innerHTML.indexOf('更具体的动作') >= 0 && w.drafts.length === n0 + 1);
  click({ act: 'rev-continue' });
  click({ act: 'rev-target', k: 'act' });
  appEl.value = w.drafts[w.drafts.length - 1].text + '他冲了过去。';
  click({ act: 'rev-save' });
  must('加动作通过话术', appEl.innerHTML.indexOf('动作写具体了') >= 0);
  click({ act: 'rev-continue' });
  click({ act: 'rev-target', k: 'word' });
  appEl.value = w.drafts[w.drafts.length - 1].text + '真好看。';
  click({ act: 'rev-save' });
  must('换好词未过话术', appEl.innerHTML.indexOf('平平的词') >= 0);
  click({ act: 'rev-continue' });
  click({ act: 'rev-target', k: 'word' });
  var cur2 = w.drafts[w.drafts.length - 1].text;
  var cur3 = cur2.indexOf('公园') >= 0 ? cur2.replace('公园', '花园') : cur2 + '美极了';
  appEl.value = cur3;
  click({ act: 'rev-save' });
  must('换好词通过话术', appEl.innerHTML.indexOf('更生动的好词') >= 0);
  click({ act: 'rev-continue' });
  click({ act: 'rev-target', k: 'feel' });
  appEl.value = w.drafts[w.drafts.length - 1].text + '我很高兴。';
  click({ act: 'rev-save' });
  must('只写我很高兴不算心里话', appEl.innerHTML.indexOf('心里怎么想') >= 0 && appEl.innerHTML.indexOf('心里话写进去了') < 0);
  click({ act: 'rev-continue' });
  click({ act: 'rev-target', k: 'feel' });
  appEl.value = w.drafts[w.drafts.length - 1].text + '心里乐开了花。';
  click({ act: 'rev-save' });
  must('新增心里怎么想判过', appEl.innerHTML.indexOf('心里话写进去了') >= 0);
});

/* 36. P0-5 AI 小老师带上本轮目标，先判断做到没再示范 */
phase('AI小老师带本轮目标', function(){
  var elig = [];
  for (var i = 0; i < T.prog.works.length; i++) {
    var ww = T.prog.works[i];
    if (ww.type === 'picture' || ww.type === 'essay') elig.push(ww);
  }
  must('有可修改的作品', elig.length > 0);
  click({ act: 'nav', k: 'rev' });
  click({ act: 'rev-work', i: '0' });
  must('未选目标不显示AI按钮', appEl.innerHTML.indexOf('data-act="rev-ai"') < 0);
  click({ act: 'rev-target', k: 'face' });
  var ft = T.RV.t;
  must('有神态目标', !!ft && ft.k === 'face');
  must('选目标后有AI按钮', appEl.innerHTML.indexOf('data-act="rev-ai"') >= 0);
  var cap = null, oldFetch = global.fetch;
  global.fetch = function(u, o){ cap = o && o.body; return { then: function(){ return { then: function(){ return { catch: function(){} }; } }; } }; };
  click({ act: 'rev-ai' });
  global.fetch = oldFetch;
  must('发出请求', !!cap);
  var body = JSON.parse(cap);
  var sys = body.messages[0].content, user = body.messages[1].content;
  must('system含本轮目标名', sys.indexOf(ft.nm) >= 0);
  must('system含目标提示', sys.indexOf(ft.tip) >= 0);
  must('system要求先判断做到没', sys.indexOf('先判断') >= 0 && sys.indexOf('还没做到') >= 0);
  must('system要求示范', sys.indexOf('示范') >= 0);
  must('user含正文', user.indexOf(elig[0].title) >= 0);
});


/* 37. P1-1 今日观察卡：五问自己写、照片入口、标签素材库累加、第5步可调用、示范可改自己句子 */
phase('今日观察卡', function(){
  click({ act: 'nav', k: 'senses' });
  must('五感首页有观察卡入口', appEl.innerHTML.indexOf('今日观察卡') >= 0 && appEl.innerHTML.indexOf('data-act="ob-new"') >= 0);
  must('四个预设场景保留', appEl.innerHTML.indexOf('data-act="ss-scene"') >= 0 && appEl.innerHTML.indexOf(DATA.stages.senses[3].name) >= 0);
  click({ act: 'ob-new' });
  must('五问都在且不选答案', appEl.innerHTML.indexOf('id="ob-q0"') >= 0 && appEl.innerHTML.indexOf('id="ob-q4"') >= 0 && appEl.innerHTML.indexOf('看') >= 0 && appEl.innerHTML.indexOf('心') >= 0);
  must('有照片入口', appEl.innerHTML.indexOf('id="ob-file"') >= 0);
  T.OB.scene = '桂花树'; T.OB.vals = ['金黄的桂花', '', '香味甜甜的', '', '']; appEl.value = '';
  click({ act: 'ob-save' });
  var oc = T.prog.obsCards || [];
  must('观察卡入库', oc.length === 1 && oc[0].scene === '桂花树');
  must('带感官标签', oc[0].tags.indexOf('看') >= 0 && oc[0].tags.indexOf('闻') >= 0);
  var g = T.prog.senseBank.groups;
  must('素材库按场景累加', g['📷 桂花树'] && g['📷 桂花树'].length === 2 && T.prog.senseBank.lines.indexOf('旧素材句') >= 0 && T.prog.senseBank.lines.indexOf('金黄的桂花') >= 0);
  click({ act: 'nav', k: 'pipe' });
  click({ act: 'pp-scene', id: 'park' });
  appEl.value = '我';
  click({ act: 'pp-next' }); click({ act: 'pp-next' }); click({ act: 'pp-said' });
  pickMats();
  must('第5步chips有带标签观察句', appEl.innerHTML.indexOf('金黄的桂花') >= 0 && appEl.innerHTML.indexOf('📷') >= 0 && appEl.innerHTML.indexOf('桂花树') >= 0);
  click({ act: 'nav', k: 'senses' });
  must('首页列出我的观察卡', appEl.innerHTML.indexOf('我的观察卡') >= 0 && appEl.innerHTML.indexOf('桂花树') >= 0);
  click({ act: 'ss-scene', i: '3' });
  var sc3 = DATA.stages.senses[3];
  for (var r = 0; r < sc3.lines.length; r++) click({ act: 'ss-opt', t: sc3.lines[r].opts[0] });
  click({ act: 'ss-mine' });
  must('可改成自己的句子', appEl.innerHTML.indexOf('id="ss-mine"') >= 0);
  appEl.value = '我自己写的句子一\n我自己写的句子二';
  click({ act: 'ss-save-mine' });
  must('自己的句子入作品集', T.prog.works[0].type === 'senses' && T.prog.works[0].sents.length === 2 && T.prog.works[0].sents[0] === '我自己写的句子一');
  must('自己的句子进素材库', T.prog.senseBank.groups[sc3.name] && T.prog.senseBank.groups[sc3.name].length === 2);
});

/* 38. P1-3 结构力：选材取舍（1详1略1删、同一句不能两角）+ 骨架自查 + 提纲带入正文 */
phase('结构力', function(){
  click({ act: 'nav', k: 'pipe' });
  click({ act: 'pp-scene', id: 'park' });
  appEl.value = '我';
  click({ act: 'pp-next' });
  click({ act: 'pp-next' });
  click({ act: 'pp-said' });
  must('进入选材步', T.WP.step === 5 && appEl.innerHTML.indexOf('详写') >= 0 && appEl.innerHTML.indexOf('略写') >= 0 && appEl.innerHTML.indexOf('删掉') >= 0);
  click({ act: 'pp-next' });
  must('没选材不前进', T.WP.step === 5);
  var ms = T.WP.mats || [];
  must('选材池可用', ms.length >= 3);
  click({ act: 'pp-pick', k: 'detail', m: ms[0].t });
  click({ act: 'pp-pick', k: 'brief', m: ms[1].t });
  click({ act: 'pp-pick', k: 'drop', m: ms[2].t });
  must('三句各归其位', T.WP.pick.detail === ms[0].t && T.WP.pick.brief === ms[1].t && T.WP.pick.drop === ms[2].t);
  click({ act: 'pp-pick', k: 'detail', m: ms[1].t });
  must('同一句不能演两个角色', T.WP.pick.detail === ms[1].t && T.WP.pick.brief === '' && T.WP.pick.drop === ms[2].t);
  click({ act: 'pp-pick', k: 'brief', m: ms[1].t });
  click({ act: 'pp-pick', k: 'detail', m: ms[0].t });
  must('选材恢复', T.WP.pick.detail === ms[0].t && T.WP.pick.brief === ms[1].t && T.WP.pick.drop === ms[2].t);
  click({ act: 'pp-next' });
  must('进入写卡步骤', T.WP.step === 6 && appEl.innerHTML.indexOf(ms[0].t) >= 0 && appEl.innerHTML.indexOf('选材') >= 0);
  appEl.value = '因为今天大扫除，最后我们都很开心。';
  click({ act: 'pp-next' });
  must('进入读一遍', T.WP.step === 7 && appEl.innerHTML.indexOf('骨架完整度自查') >= 0);
  must('骨架起因打勾', appEl.innerHTML.indexOf('✅ <b>起因</b>') >= 0);
  must('骨架经过打勾', appEl.innerHTML.indexOf('✅ <b>经过</b>') >= 0);
  must('骨架结果打勾', appEl.innerHTML.indexOf('✅ <b>结果</b>') >= 0);
  must('骨架波折提示', appEl.innerHTML.indexOf('💡 <b>波折</b>') >= 0);
  click({ act: 'nav', k: 'frame' });
  click({ act: 'fw-pick', kind: 'person' });
  appEl.value = '圆脸，一笑眼睛就没缝了。';
  click({ act: 'fw-ok', kind: 'person', i: '0' });
  for (var fi = 1; fi < 5; fi++) { appEl.value = ''; click({ act: 'fw-ok', kind: 'person', i: String(fi) }); }
  must('提纲允许空格且出现带正文入口', appEl.innerHTML.indexOf('data-act="fw-write"') >= 0 && appEl.innerHTML.indexOf('（先空着）') >= 0);
  click({ act: 'fw-write', kind: 'person' });
  must('提纲带进写卡步骤', T.WP.step === 6 && T.WP.scene.id === '_frame' && T.WP.cards.length === 5);
  must('格子内容保留', T.WP.cards[0].k === '外貌' && T.WP.cards[0].text.indexOf('圆脸') >= 0);
  must('空格保留留白', T.WP.cards[1].text === '' && T.WP.cards[4].text === '');
  must('卡片标题用提纲名', appEl.innerHTML.indexOf('外貌') >= 0 && appEl.innerHTML.indexOf('别人的评价') >= 0);
});

/* 39. P1-2 招式句：五感/详略/标点/修辞/词语变装每轮末「用这招写一句」，累计进作品集 */
phase('招式句', function(){
  var before = (T.prog.moveSents || []).length;
  click({ act: 'nav', k: 'senses' });
  click({ act: 'ss-scene', i: '0' });
  var sc = DATA.stages.senses[0];
  for (var r = 0; r < sc.lines.length; r++) click({ act: 'ss-opt', t: sc.lines[r].opts[0] });
  must('五感末有招式句入口', appEl.innerHTML.indexOf('用这招写一句') >= 0 && appEl.innerHTML.indexOf('data-act="mv-save"') >= 0 && appEl.innerHTML.indexOf('data-k="senses"') >= 0);
  appEl.value = '';
  click({ act: 'mv-save', k: 'senses' });
  must('空句不入库', T.prog.moveSents.length === before);
  appEl.value = '桂花香得直往鼻子里钻。';
  click({ act: 'mv-save', k: 'senses' });
  must('五感招式句入库', T.prog.moveSents.length === before + 1 && T.prog.moveSents[0].kind === 'senses' && T.prog.moveSents[0].nm === '五感' && T.prog.moveSents[0].text === '桂花香得直往鼻子里钻。');

  click({ act: 'nav', k: 'detail' });
  T.DT.i = 5; T.DT.ans = true;
  click({ act: 'dt-next' });
  must('详略末有招式句入口', appEl.innerHTML.indexOf('data-act="mv-save"') >= 0 && appEl.innerHTML.indexOf('data-k="detail"') >= 0);
  appEl.value = '他把碗沿按得紧紧的，筷子尖稳稳夹起一根面条。';
  click({ act: 'mv-save', k: 'detail' });
  must('详略招式句入库', T.prog.moveSents.length === before + 2 && T.prog.moveSents[0].kind === 'detail');

  click({ act: 'nav', k: 'punct' });
  click({ act: 'pz-start' });
  T.PZ.i = 19;
  click({ act: 'pz-next' });
  must('标点末有招式句入口', appEl.innerHTML.indexOf('data-act="mv-save"') >= 0 && appEl.innerHTML.indexOf('data-k="punct"') >= 0);
  appEl.value = '雨停了。我收起伞，继续往前走。';
  click({ act: 'mv-save', k: 'punct' });
  must('标点招式句入库', T.prog.moveSents.length === before + 3 && T.prog.moveSents[0].kind === 'punct');

  click({ act: 'nav', k: 'rhet' });
  T.RH.i = T.RH.list.length;
  click({ act: 'rh-next' });
  must('修辞末有招式句入口', appEl.innerHTML.indexOf('data-act="mv-save"') >= 0 && appEl.innerHTML.indexOf('data-k="rhetoric"') >= 0);
  appEl.value = '风一吹，树叶就拍起手来。';
  click({ act: 'mv-save', k: 'rhetoric' });
  must('修辞招式句入库', T.prog.moveSents.length === before + 4 && T.prog.moveSents[0].kind === 'rhetoric');

  click({ act: 'nav', k: 'syn' });
  click({ act: 'gm-syn' });
  T.SY.i = 999;
  click({ act: 'syn-next' });
  must('词语变装末有招式句入口', appEl.innerHTML.indexOf('data-act="mv-save"') >= 0 && appEl.innerHTML.indexOf('data-k="words"') >= 0);
  appEl.value = '他一边跑一边喊，声音都快劈开了。';
  click({ act: 'mv-save', k: 'words' });
  must('词语变装招式句入库', T.prog.moveSents.length === before + 5 && T.prog.moveSents[0].kind === 'words' && T.prog.moveSents[0].nm === '词语变装');
  click({ act: 'nav', k: 'syn' });
  click({ act: 'gm-ant' });
  T.AT.mode = 'quiz'; T.AT.qi = 999;
  click({ act: 'ant-next' });
  must('反义词末也有招式句入口', appEl.innerHTML.indexOf('data-act="mv-save"') >= 0 && appEl.innerHTML.indexOf('data-k="words"') >= 0);

  click({ act: 'nav', k: 'works' });
  must('作品集招式句累计', appEl.innerHTML.indexOf('招式句（' + (before + 5) + ' 句）') >= 0);
  must('作品集列出招式句与标签', appEl.innerHTML.indexOf('桂花香得直往鼻子里钻。') >= 0 && appEl.innerHTML.indexOf('五感') >= 0 && appEl.innerHTML.indexOf('修辞') >= 0 && appEl.innerHTML.indexOf('词语变装') >= 0 && appEl.innerHTML.indexOf('详略') >= 0 && appEl.innerHTML.indexOf('标点') >= 0);
});

/* 40. P1-4 情感专项：加心情要新增「心里怎么想」；今日一句感受类提示补足 */
phase('情感专项', function(){
  var ps = T.DAILY.prompts;
  must('今日一句提示补足', ps.length >= 34);
  var fp = [], first = 0;
  for (var i = 0; i < ps.length; i++) {
    if (ps[i].who === '我') first++;
    if (ps[i].tip) fp.push(ps[i]);
  }
  must('感受类提示至少8条', fp.length >= 8);
  must('第一人称提示过半', first >= 16);
  must('原有题目保留', ps[0].who === '小猫' && ps[23].what === '在雨里踩水花');
  must('感受题带心里提示', fp[0].tip.indexOf('心里怎么想') >= 0);
  T.DL.p = fp[0]; T.DL.step = 0;
  click({ act: 'nav', k: 'daily' });
  must('今日一句显示感受提示', appEl.innerHTML.indexOf(fp[0].tip) >= 0);
  var ft = null;
  for (var j = 0; j < T.STG.revTargets.length; j++) if (T.STG.revTargets[j].k === 'feel') ft = T.STG.revTargets[j];
  must('加心情目标改成心里怎么想', !!ft && ft.tip.indexOf('心里怎么想') >= 0);
  click({ act: 'nav', k: 'rev' });
  click({ act: 'rev-work', i: '0' });
  click({ act: 'rev-target', k: 'feel' });
  must('修改台显示心里怎么想提示', appEl.innerHTML.indexOf('心里怎么想') >= 0);
});

/* 41. P1-5 分段：作品集/成书按段渲染，旧作品无 paras 兼容 */
phase('分段作品渲染', function(){
  T.prog.works.unshift({id:'para1',type:'essay',title:'分段测试',date:'2026-12-15',sents:['一段。','二段。','三段。'],paras:['一段内容。','二段内容。','三段内容。']});
  click({ act: 'nav', k: 'works' });
  must('作品卡片显示段数', appEl.innerHTML.indexOf('3 段') >= 0);
  click({ act: 'wk-open', i: '0' });
  must('展开按分段显示', appEl.innerHTML.indexOf('一段内容。') >= 0 && appEl.innerHTML.indexOf('三段内容。') >= 0 && (appEl.innerHTML.match(/font-size:17px/g)||[]).length >= 3);
  click({ act: 'wk-book' });
  must('成书含三段内容', appEl.innerHTML.indexOf('一段内容。') >= 0 && appEl.innerHTML.indexOf('三段内容。') >= 0);
  T.prog.works.unshift({id:'old1',type:'essay',title:'旧作品',date:'2026-01-01',sents:['旧句一。','旧句二。']});
  click({ act: 'nav', k: 'works' });
  must('旧作品仍按句显示', appEl.innerHTML.indexOf('2 句') >= 0);
  click({ act: 'wk-open', i: '0' });
  must('旧作品无paras也能展开', appEl.innerHTML.indexOf('旧句一。') >= 0 && appEl.innerHTML.indexOf('旧句二。') >= 0);
  click({ act: 'wk-book' });
  must('旧作品能成书', appEl.innerHTML.indexOf('旧作品') >= 0 && appEl.innerHTML.indexOf('旧句一。') >= 0);
});


/* 42. P2 首页：今日10分钟按最弱项、三力雷达、28卡折叠 */
phase('首页折叠与三力雷达', function(){
  T.HMO.open = false;
  click({ act: 'home' });
  must('首页默认折叠模块', appEl.innerHTML.indexOf('data-k="pinyin"') < 0 && appEl.innerHTML.indexOf('28 个模块（已折叠，点开）') >= 0);
  must('三力雷达渲染', appEl.innerHTML.indexOf('三力雷达') >= 0 && appEl.innerHTML.indexOf('viewBox="0 0 130 120"') >= 0 && appEl.innerHTML.indexOf('观察力') >= 0 && appEl.innerHTML.indexOf('描写力') >= 0 && appEl.innerHTML.indexOf('结构力') >= 0);
  var ps = T.power, w = ps[0];
  for (var i = 1; i < ps.length; i++) if (ps[i].v < w.v) w = ps[i];
  var tt = T.todayTen;
  must('今日10分钟按最弱项', tt.ability === w.k && tt.v === w.v);
  var keyOk = (w.k === 'obs' && tt.key === 'senses') || (w.k === 'desc' && tt.key === 'syn') || (w.k === 'str' && (tt.key === 'frame' || tt.key === 'pipe'));
  must('今日10分钟映射到现有模块', keyOk);
  must('首页显示最弱项与入口', appEl.innerHTML.indexOf('最弱是' + tt.nm) >= 0 && appEl.innerHTML.indexOf('data-k="' + tt.key + '"') >= 0 && appEl.innerHTML.indexOf(tt.modName) >= 0);
  click({ act: 'home-mods' });
  must('点开后展开28卡', T.HMO.open === true && appEl.innerHTML.indexOf('data-k="pinyin"') >= 0 && appEl.innerHTML.indexOf('data-k="craft-title"') >= 0 && appEl.innerHTML.indexOf('收起全部 28 个模块') >= 0);
  click({ act: 'home-mods' });
  must('可再次折叠', T.HMO.open === false && appEl.innerHTML.indexOf('data-k="pinyin"') < 0);
  click({ act: 'nav', k: tt.key });
  must('今日10分钟入口可进入', appEl.innerHTML.length > 100);
});

/* 43. P2 今日一句自由写 */
phase('今日一句自由写', function(){
  click({ act: 'nav', k: 'daily' });
  must('有自由写按钮', appEl.innerHTML.indexOf('data-act="dl-free"') >= 0 && appEl.innerHTML.indexOf('自由写一句') >= 0);
  click({ act: 'dl-free' });
  must('自由写题目与提示', T.DL.free === true && T.DL.p.who === '我' && appEl.innerHTML.indexOf('不按题目写') >= 0);
  click({ act: 'dl-said' });
  appEl.value = '今天我想写什么就写什么。';
  click({ act: 'dl-w' });
  click({ act: 'dl-done' });
  var last = T.prog.sentences[T.prog.sentences.length - 1];
  must('自由写句子入库', last && last.text === '今天我想写什么就写什么。' && last.who === '自由写' && last.what === '想写什么就写什么');
  click({ act: 'dl-new' });
  click({ act: 'dl-change' });
  must('换题退出自由写模式', T.DL.free === false && T.DL.p.what !== '想写什么就写什么');
});

/* 44. P2 看图写话10场景轮换 */
phase('看图写话十场景轮换', function(){
  must('场景扩到10张', T.PIPE.scenes.length === 10);
  var names = T.PIPE.scenes.map(function(s){ return s.name; }).join(',');
  must('新增8个生活场景', ['操场踢球','厨房包饺子','雨中共伞','公交让座','帮爷爷修车','春节贴春联','图书馆找书','菜园摘菜'].every(function(n){ return names.indexOf(n) >= 0; }));
  T.WP.scene = null;
  click({ act: 'nav', k: 'pipe' });
  must('首页显示共10张图与换一批', appEl.innerHTML.indexOf('共 10 张图') >= 0 && appEl.innerHTML.indexOf('data-act="pp-scenes"') >= 0);
  var ids = (appEl.innerHTML.match(/data-act="pp-scene" data-id="[^"]+"/g) || []);
  must('10张场景卡都在', ids.length === 10);
  var r0 = T.PIPE_ROT;
  click({ act: 'pp-scenes' });
  must('换一批转动轮换', T.PIPE_ROT === r0 + 1);
  var ids2 = (appEl.innerHTML.match(/data-act="pp-scene" data-id="[^"]+"/g) || []);
  must('换一批后顺序变化', ids2.length === 10 && ids2[0] !== ids[0]);
  var firstId = ids2[0].split('data-id="')[1].split('"')[0];
  click({ act: 'pp-scene', id: firstId });
  must('点新场景进入流水线', T.WP.scene && T.WP.scene.id === firstId && T.WP.step === 1);
});

/* 45. P2 作品集三稿对照 */
phase('作品集三稿对照', function(){
  T.prog.works.unshift({id:'cmp1',type:'picture',title:'三稿对照测试',date:'2026-12-15',sents:['原稿第一句。','原稿第二句。'],meta:{named:1},drafts:[{d:'2026-12-15',target:'act',text:'改一稿加动作。'},{d:'2026-12-15',target:'feel',text:'改二稿写心里。'}]});
  T.prog.works.unshift({id:'cmp2',type:'picture',title:'前后稿测试',date:'2026-12-15',sents:['原稿句。'],meta:{named:1},drafts:[{d:'2026-12-15',target:'word',text:'改一稿换词。'}]});
  click({ act: 'nav', k: 'works' });
  click({ act: 'wk-open', i: '0' });
  must('两稿显示前后稿对照', appEl.innerHTML.indexOf('📑 前后稿对照') >= 0);
  click({ act: 'wk-open', i: '1' });
  click({ act: 'wk-open', i: '0' });
  click({ act: 'wk-cmp', i: '1' });
  must('三稿对照展示三栏', appEl.innerHTML.indexOf('原稿') >= 0 && appEl.innerHTML.indexOf('稿2 · act') >= 0 && appEl.innerHTML.indexOf('稿3 · feel') >= 0 && appEl.innerHTML.indexOf('原稿第一句。') >= 0 && appEl.innerHTML.indexOf('改一稿加动作。') >= 0 && appEl.innerHTML.indexOf('改二稿写心里。') >= 0);
  must('三栏并排布局', (appEl.innerHTML.match(/min-width:120px/g) || []).length >= 3);
  click({ act: 'wk-cmp', i: '1' });
  must('再点收起对照', appEl.innerHTML.indexOf('稿3 · feel') < 0 && appEl.innerHTML.indexOf('改二稿写心里。') < 0);
});

console.log('冒烟OK: 45相位');
process.exit(0);
