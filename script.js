const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let currentType = 'text';
let history = JSON.parse(localStorage.getItem('aiSafetyHistory') || '[]');

const samples = {
  text: '[택배 고객님의 주소가 정확하지 않아 배송이 보류되었습니다. 아래 링크에서 주소를 수정해주세요. http://delivery-check.example.com]',
  url: 'http://delivery-check.example.com/verify',
  voice: '안녕하세요. 지금 검찰에서 전화드렸습니다. 본인 명의 계좌가 범죄에 사용되어 확인이 필요합니다. 안전계좌로 돈을 보내주시면 확인 후 돌려드리겠습니다.'
};

function show(screen){
  $$('.screen').forEach(x=>x.classList.remove('active'));
  $('#' + screen).classList.add('active');
  $$('.tab').forEach(x=>x.classList.toggle('active', x.dataset.screen===screen));
  window.scrollTo({top:0,behavior:'smooth'});
}

function toast(msg){
  const t=$('#toast'); t.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),2200);
}

function escapeHtml(s){
  return s.replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
}

function analyze(text,type){
  const t=(text||'').toLowerCase();
  const reasons=[];
  let score=0;
  const rules=[
    [/송금|입금|이체|안전계좌|보호계좌|돈을 보내/,28,'금전 이체를 요구합니다.'],
    [/긴급|지금 바로|즉시|오늘까지|24시간/,18,'시간 압박으로 판단을 서두르게 합니다.'],
    [/인증번호|otp|비밀번호|주민번호|개인정보|계좌번호/,22,'민감한 개인정보나 인증정보를 요구합니다.'],
    [/택배|배송|결제|환불|쿠폰|미납/,12,'택배·결제·환불을 사칭하는 문구가 포함되어 있습니다.'],
    [/검찰|경찰|법원|국세청|금융감독원|은행|카드사/,14,'공공기관 또는 금융기관을 사칭할 가능성이 있습니다.'],
    // [/http:\\/\\/|https:\\/\\//,12,'외부 링크가 포함되어 있습니다.'],
    [/bit\\.ly|tinyurl|t\\.co|url\\.kr/,20,'단축 URL이 포함되어 목적지를 바로 확인하기 어렵습니다.'],
    [/앱을 설치|원격|보안앱|apk|설치파일/,25,'앱 설치 또는 원격 제어를 유도합니다.'],
    [/가족|아들|딸|엄마|아빠|지인/,8,'가족·지인을 사칭하는 표현이 포함되어 있습니다.']
  ];
  rules.forEach(([re,pts,msg])=>{if(re.test(t)){score+=pts;reasons.push(msg)}});
  if(type==='url'){
    try{
      const u=new URL(text);
      if(u.protocol!=='https:'){score+=18;reasons.push('HTTPS가 아닌 주소입니다.')}
      if(!/^[a-z0-9.-]+\\.[a-z]{2,}$/i.test(u.hostname)){score+=20;reasons.push('일반적인 도메인 형태와 다른 주소입니다.')}
      if(/login|verify|delivery|pay|refund|secure|account|update/i.test(u.pathname)){score+=15;reasons.push('로그인·인증·배송·결제 등을 연상시키는 경로입니다.')}
    }catch(e){score+=25;reasons.push('정상적인 URL 형식이 아닙니다.')}
  }
  // MVP에서는 지나치게 짧은 입력을 별도 처리
  if((text||'').trim().length<8){score+=5;reasons.push('분석할 정보가 너무 적습니다.')}
  score=Math.min(99,score);
  let level=score>=55?'high':score>=28?'mid':'low';
  if(reasons.length===0) reasons.push('현재 입력에서 대표적인 피싱·스미싱 의심 패턴이 확인되지 않았습니다.');
  return {score,level,reasons};
}

function levelLabel(l){return l==='high'?'위험':l==='mid'?'주의':'안전'}
function actionFor(level){
  if(level==='high') return ['링크를 누르거나 돈을 보내지 마세요.','상대가 알려준 번호가 아닌 공식 기관의 대표번호로 직접 확인하세요.','의심되는 문자라면 삭제하고 필요하면 신고하세요.'];
  if(level==='mid') return ['링크를 바로 열지 말고 발신자와 내용을 한 번 더 확인하세요.','결제·계좌·개인정보 요구가 있다면 공식 앱에서 직접 확인하세요.'];
  return ['현재 뚜렷한 위험 패턴은 낮게 나타났습니다.','그래도 금전·개인정보 요구가 있다면 별도로 확인하세요.'];
}

function saveHistory(item){
  if(!$('#settings .toggle').classList.contains('on')) return;
  history.unshift(item); history=history.slice(0,20);
  localStorage.setItem('aiSafetyHistory',JSON.stringify(history));
  renderHistory();
}

function renderHistory(){
  const make=(arr)=>{
    if(!arr.length) return '<div class="empty">아직 분석 기록이 없습니다.<br>문자나 링크를 분석해보세요.</div>';
    return arr.map((x,i)=>`
      <div class="history-item" data-index="${i}">
        <span class="status-dot ${x.level}"></span>
        <div class="history-main"><b>${escapeHtml(x.preview)}</b><span>${x.typeLabel} · ${x.time}</span></div>
        <span class="badge ${x.level}">${levelLabel(x.level)} ${x.score}%</span>
      </div>`).join('');
  };
  $('#homeHistory').innerHTML=make(history.slice(0,3));
  $('#fullHistory').innerHTML=make(history);
}
renderHistory();

function openInput(type){
  currentType=type;
  show('input');
  $('#textPanel').style.display=type==='text'?'block':'none';
  $('#urlPanel').style.display=type==='url'?'block':'none';
  $('#voicePanel').style.display=type==='voice'?'block':'none';
  $('#inputTitle').textContent=type==='text'?'문자 분석':type==='url'?'링크 분석':'전화 분석';
  $('#inputDesc').textContent=type==='text'?'의심되는 문자를 붙여넣어 주세요.':type==='url'?'의심되는 링크 주소를 입력해 주세요.':'통화 내용을 입력하거나 음성으로 받아 적어보세요.';
}
$$('.scan-btn').forEach(b=>b.addEventListener('click',()=>openInput(b.dataset.type)));

$('#sampleBtn').onclick=()=>$('#messageInput').value=samples.text;
$('#voiceSample').onclick=()=>$('#voiceInput').value=samples.voice;
$('#pasteBtn').onclick=async()=>{
  try{$('#messageInput').value=await navigator.clipboard.readText();toast('클립보드 내용을 붙여넣었어요.')}
  catch(e){toast('브라우저에서 클립보드 접근이 제한되어 있어요. 직접 붙여넣어 주세요.')}
};
$('#inputBack').onclick=()=>show('home');
$('#resultBack').onclick=()=>show('input');

function runAnalysis(text,type){
  if(!text.trim()){toast('분석할 내용을 입력해주세요.');return}
  const btn = type==='text'?$('#analyzeBtn'):type==='url'?$('#analyzeUrlBtn'):$('#analyzeVoiceBtn');
  btn.disabled=true; btn.textContent='AI 분석 중...';
  setTimeout(()=>{
    const r=analyze(text,type);
    const typeLabel=type==='text'?'문자':type==='url'?'링크':'전화';
    const item={preview:text.replace(/\\s+/g,' ').slice(0,45),typeLabel,score:r.score,level:r.level,time:new Date().toLocaleString('ko-KR',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})};
    saveHistory(item); renderResult(r,text,type);
    btn.disabled=false; btn.textContent=type==='text'?'AI 분석하기':type==='url'?'URL 안전성 분석하기':'전화 내용 분석하기';
    show('result');
  },700);
}
$('#analyzeBtn').onclick=()=>runAnalysis($('#messageInput').value,'text');
$('#analyzeUrlBtn').onclick=()=>runAnalysis($('#urlInput').value,'url');
$('#analyzeVoiceBtn').onclick=()=>runAnalysis($('#voiceInput').value,'voice');

function renderResult(r,text,type){
  const icon=r.level==='high'?'⚠️':r.level==='mid'?'⚠️':'✓';
  const typeLabel=type==='text'?'문자':type==='url'?'링크':'전화';
  const actions=actionFor(r.level);
  $('#resultContent').innerHTML=`
    <div class="result-card ${r.level}">
      <div style="font-size:14px;font-weight:800">${icon} AI 분석 결과 · ${typeLabel}</div>
      <div class="risk ${r.level}">${levelLabel(r.level)} ${r.score}%</div>
      <p style="margin:0;color:#59655d;font-size:13px">${r.level==='high'?'피싱·스미싱 가능성이 높습니다.':r.level==='mid'?'주의가 필요한 패턴이 발견되었습니다.':'현재 입력에서는 뚜렷한 위험 신호가 낮게 나타났습니다.'}</p>
      <div class="reason"><b>의심 이유</b><ul>${r.reasons.slice(0,4).map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul></div>
    </div>
    <div class="action-box"><h3>🛡️ 권장 행동</h3>${actions.map(x=>`<p>• ${escapeHtml(x)}</p>`).join('')}</div>
    <div class="action-box"><h3>분석 원문</h3><p>${escapeHtml(text)}</p></div>
    <button class="primary" id="againBtn">다른 내용 분석하기</button>`;
  $('#againBtn').onclick=()=>openInput(type);
}

$$('.tab').forEach(t=>t.addEventListener('click',()=>show(t.dataset.screen)));
$('#viewHistory').onclick=()=>show('history');
$('#clearHistory').onclick=()=>{history=[];localStorage.removeItem('aiSafetyHistory');renderHistory();toast('분석 기록을 모두 삭제했어요.')};
$('#alertBtn').onclick=()=>toast('현재 새로운 고위험 알림이 없습니다.');

$$('[data-toggle]').forEach(t=>t.onclick=()=>t.classList.toggle('on'));

$('#speechBtn').onclick=()=>{
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){toast('이 브라우저는 음성 인식을 지원하지 않아요.');return}
  const rec=new SR(); rec.lang='ko-KR'; rec.interimResults=false;
  toast('말씀해주세요...');
  rec.onresult=e=>{$('#voiceInput').value+=( $('#voiceInput').value?' ':'')+e.results[0][0].transcript};
  rec.onerror=()=>toast('음성 인식을 시작하지 못했어요.');
  rec.start();
};

document.addEventListener('click',e=>{
  const item=e.target.closest('.history-item');
  if(item && history[item.dataset.index]){
    const x=history[item.dataset.index];
    const r=analyze(x.preview,x.typeLabel==='문자'?'text':x.typeLabel==='링크'?'url':'voice');
    renderResult(r,x.preview,x.typeLabel==='문자'?'text':x.typeLabel==='링크'?'url':'voice');
    show('result');
  }
});
