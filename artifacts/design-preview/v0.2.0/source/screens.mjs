export const groups = [
  'Панель расширения', 'Окно поверх презентации', 'Технические уведомления',
  'Итоговый отчёт', 'Подключение', 'Платформы и элементы'
];

export const themes = {
  telemost: {label:'Яндекс Телемост', bg:'#F1F6F1', paper:'#FFFFFF', ink:'#20342D', muted:'#4F6458', line:'#D5E3D9', accent:'#246A51', primary:'#246A51', on:'#FFFFFF', soft:'#E4F0E7'},
  bbb: {label:'BigBlueButton УрФУ', bg:'#FCF9F4', paper:'#FFFFFF', ink:'#35291D', muted:'#6F5C47', line:'#E8DAC7', accent:'#FEF5E5', primary:'#765023', on:'#49351F', soft:'#F7EBD7'}
};
const amber = {bg:'#FFF1D8', fg:'#784812'};
const red = {bg:'#FCE8E3', fg:'#8C342C'};
const grey = {bg:'#EDF1EE', fg:'#465C51'};
const screens = [];
function make(group, id, label, w, h, draw, extras = {}) {
  const c = themes[extras.platform || 'telemost'];
  const s = {group,id,label,w,h,items:[], ...extras};
  screens.push(s);
  const rect = (x,y,w,h,fill=c.paper,stroke=null,r=20,name='Поверхность',binding) => s.items.push({kind:'rect',x,y,w,h,fill,stroke,r,name,binding});
  const txt = (x,y,value,size=14,color=c.ink,weight=400,name=value) => s.items.push({kind:'text',x,y,value,size,color,weight,name});
  const lines = (x,y,values,size=14,color=c.muted,step=size+7,weight=400) =>
    values.forEach((value,i)=>txt(x,y+i*step,value,size,color,weight));
  const hit = (x,y,w,h,to,name,r=8) => {if(to) s.items.push({kind:'hit',x,y,w,h,to,name,r});};
  const button = (x,y,w,h,label,mode='primary',to) => {
    const fill = mode==='primary'?c.accent:mode==='danger'?red.bg:mode==='selected'?c.soft:c.paper;
    const fg = mode==='primary'?c.on:mode==='danger'?red.fg:c.primary;
    const r=Math.min(16,h/2);
    rect(x,y,w,h,fill,mode==='primary'?null:c.line,r,label);
    txt(x+13,y+(h-16)/2,label,13,fg,650);
    hit(x,y,w,h,to,label,r);
  };
  const badge = (x,y,label,tone='ok',fixedWidth) => {
    const palette = tone==='warn'?amber:tone==='bad'?red:tone==='neutral'?grey:{bg:c.soft, fg:c.primary};
    const width = fixedWidth || Math.ceil(label.length*6.8+20);
    rect(x,y,width,25,palette.bg,null,12,label);
    txt(x+10,y+5,label,11,palette.fg,650);
  };
  const background = (r=28) => rect(1,1,w-2,h-2,c.bg,c.line,r,'Фон экрана');
  const rule = (x,y,w) => rect(x,y,w,1,c.line,null,0,'Разделитель');
  const toggle = (x,y,w,h,label,checked,key,r,edge) => {
    const tx=x+w-48, ty=y+(h-20)/2;
    const on=c.primary, off='#788D80';
    const knobX=tx+(checked?17:3);
    txt(x+13,y+(h-16)/2,label,13,c.ink,650);
    rect(tx,ty,34,20,checked?on:off,null,10,'Дорожка · '+label,key&&key+'-track');
    rect(knobX,ty+3,14,14,c.paper,null,7,'Бегунок · '+label,key&&key+'-knob');
    s.items.push({kind:'switch',x,y,w,h,label,key,checked,on,off,onX:tx+17,offX:tx+3,r,edge});
  };
  draw({c,w,h,rect,txt,lines,hit,button,badge,background,rule,toggle});
}

const duration='00:26:41';
const statuses = {
  before:['До начала пары','Начните сбор, когда будете готовы.','Автоанализ ждёт начала пары'],
  waiting:['Пара идёт','Сбор сообщений включён.','Автоанализ ждёт новых сообщений'],
  running:['Пара идёт','Сбор сообщений включён.','Анализируем новые сообщения…'],
  ready:['Пара идёт','Сбор сообщений включён.','Результаты обновлены в 11:24'],
  offline:['Пара идёт','Сбор сообщений продолжается.','Анализ приостановлен'],
  after:['Пара завершена','Отчёт собран и сохранён.','Отчёт готов'],
  saving:['Пара завершена','Собираем результаты.','Подготавливаем отчёт…'],
};

function popup(id,label,state,platform) {
  make(0,id,label,666,468,({c,rect,txt,lines,hit,button,badge,background,rule,toggle})=>{
    const [stage,hint,auto]=statuses[state];
    const active=['waiting','running','ready','offline'].includes(state);
    const end=state==='after'||state==='saving';
    background();
    txt(634,9,'×',20,c.muted);
    rect(17,21,242,226,c.paper,c.line,24,'Карточка статуса пары');
    txt(32,38,c.label,12,c.muted,650);
    badge(32,62,active?'●  Сбор включён':end?'Сбор завершён':'Сбор выключен',active?'ok':'neutral');
    txt(32,99,stage,24,c.ink,700);
    txt(32,136,hint,12,c.muted);
    rule(32,163,210);
    txt(32,173,active?duration:end?'Длительность  42:16':'Чат доступен',13,c.primary,650);
    if(active) button(32,198,212,35,'Завершить пару','danger','panel-saving');
    else if(end && state!=='saving') button(32,198,212,35,'Начать новую пару','primary','panel-waiting');
    else button(32,198,212,35,'Начать пару','primary','panel-waiting');

    const switchesRadius=18;
    rect(17,258,242,117,c.paper,c.line,switchesRadius,'Настройки пары');
    rule(30,316,216);
    toggle(17,258,242,58,'Поверх презентации',active,'pip',switchesRadius,'top');
    toggle(17,317,242,58,'Доступная история',false,'history',switchesRadius,'bottom');
    button(17,385,242,41,'Проверка связи  ↗','secondary','diagnostics');

    rect(274,21,373,354,c.paper,c.line,23,'Результаты анализа');
    txt(290,39,end?'Итог пары':'Анализ чата',18,c.ink,700);
    if(state==='offline') badge(290,73,'Сервер недоступен','bad');
    else badge(290,73,state==='before'?'Сервер ещё не проверен':'Сервер на связи',state==='before'?'neutral':'ok');
    if(!end) button(502,70,129,31,'Подключение ↗','secondary','settings');
    txt(290,111,auto,13,c.ink,650);
    if(state==='running') hit(289,108,340,26,'panel-ready',auto);
    if(state==='saving') hit(289,108,340,26,'panel-after',auto);
    rule(290,140,340);
    if(state==='before'||state==='waiting'||state==='running'){
      const wait=state==='waiting';
      lines(290,156,state==='before'?['Здесь появятся учебные вопросы','и технические жалобы из чата.']:wait?['Как только придёт первая новая реплика,','анализ запустится через 12 секунд.']:['Можно продолжать пару.','Новые сообщения продолжают собираться.'],13);
      if(wait) button(290,221,186,35,'Анализировать сейчас','secondary','panel-running');
    } else if(state==='offline'){
      lines(290,156,['Чат по-прежнему собирается.','После восстановления связи повторите анализ.'],13);
      button(290,220,150,35,'Проверить сервер','secondary','settings-offline');
      button(290,268,150,35,'Повторить анализ','secondary','panel-running');
    } else if(end){
      lines(290,156,state==='saving'?['Завершаем анализ последних реплик.','Сводку можно будет открыть здесь.']:['52 реплики  ·  3 группы вопросов','2 технические жалобы · 42 минуты'],13);
      if(state==='after') button(290,220,155,37,'Открыть отчёт ↗','primary','report');
    } else {
      txt(290,155,'Вопросы',12,c.muted,650);
      rect(290,177,341,56,c.bg,null,12,'Группа вопросов');
      txt(301,186,'Где найти материалы пары?',13,c.ink,650);
      txt(301,208,'4 реплики  ·  последняя в 11:24',11,c.muted);
      txt(290,247,'Технические жалобы',12,c.muted,650);
      rect(290,270,341,48,amber.bg,null,12,'Жалоба на звук');
      txt(301,284,'Звук  ·  не слышно преподавателя',13,amber.fg,650);
      button(502,333,130,30,'Анализ сейчас','secondary','panel-running');
    }
    button(274,385,373,41,'Открыть чат  ↗','secondary','pip-chat');
  },{platform});
}
popup('panel-before','До начала пары','before');
popup('panel-waiting','Пара идёт · ожидание','waiting');
popup('panel-running','Идёт автоматический анализ','running');
popup('panel-ready','Вопросы и технические жалобы','ready');
popup('panel-offline','Сервер недоступен','offline');
popup('panel-saving','Пара завершена · обработка','saving');
popup('panel-after','Пара завершена · отчёт готов','after');

make(0,'history','Переключатель истории',410,258,({background,button,txt,rect,lines,c,badge})=>{
  background();
  button(17,18,125,32,'← К панели','secondary','panel-ready');
  txt(17,66,'Доступная история',23,c.ink,700);
  rect(17,111,376,125,c.paper,c.line,19);
  badge(30,124,'История включена');
  lines(30,160,['Ассистент видит сообщения, доступные в чате.','Часть реплик может относиться к прошлой встрече.'],12);
  button(30,202,150,27,'Выключить историю','secondary','panel-ready');
});

function pip(id,label,mode,wide=false,platform) {
  const width=wide?556:326;
  make(1,id,label,width,wide?430:481,({w,c,rect,txt,lines,button,badge,background,rule,hit})=>{
    const ai=mode!=='chat', future=mode==='priority';
    const inner=w-28;
    background(20);
    txt(14,15,'Ассистент',17,c.ink,700);
    badge(w-86,13,'В эфире','ok',72);
    rect(14,46,inner,42,c.soft,null,14,'Переключатель режима');
    const half=(inner-8)/2;
    button(18,50,half,34,'Чат',ai?'secondary':'primary','pip-chat');
    button(22+half,50,half,34,'ИИ',ai?'primary':'secondary','pip-ai');
    if(!ai){
      txt(14,104,'Общий чат пары',12,c.muted,650);
      for (const [i,author,time,message] of [
        [0,'Участник 01','11:22','Где найти материалы пары?'],
        [1,'Участник 02','11:23','У меня пропал звук.'],
        [2,'Участник 03','11:24','Можно ссылку на материалы?']
      ]){
        const y=130+i*77;
        rect(14,y,inner,67,c.paper,c.line,16,'Сообщение чата');
        txt(25,y+11,author,12,c.primary,650);
        txt(w-61,y+11,time,11,c.muted);
        txt(25,y+36,message,13,c.ink);
      }
      txt(14,369,'История может быть неполной',11,c.muted);
      return;
    }
    if(mode==='waiting'||mode==='error'){
      const error=mode==='error';
      badge(14,106,error?'Сервер недоступен':'Ждём новые реплики',error?'bad':'neutral');
      lines(14,150,error?['Сбор чата продолжается.','Вернитесь к чату или проверьте сервер.']:['Здесь появятся группы вопросов','и технические жалобы.'],13);
      if(error) button(14,213,183,36,'Проверить сервер','secondary','settings-offline');
      return;
    }
    txt(14,105,'Обновлено в 11:24',11,c.muted);
    const issueW=wide?182:inner;
    const questionX=wide?209:14;
    const questionW=wide?w-223:inner;
    const y=wide?153:241;
    txt(14,131,'Технические жалобы',12,c.ink,650);
    rect(14,153,issueW,62,amber.bg,null,15,'Техническая жалоба');
    txt(25,164,'Звук пропадает',13,amber.fg,700);
    txt(25,190,'2 реплики  ·  11:23',11,amber.fg);
    txt(questionX,wide?131:219,'Группы вопросов',12,c.ink,650);
    rect(questionX,y,questionW,future?93:70,future?amber.bg:c.paper,future?amber.fg:c.line,16,'Группа вопросов');
    if(future) badge(questionX+10,y+8,'Приоритетный · концепт','warn');
    txt(questionX+10,y+(future?38:12),'Где найти материалы пары?',13,c.ink,700);
    txt(questionX+10,y+(future?65:41),'4 повтора  ·  последнее в 11:24',11,c.muted);
    const nextY=y+(future?103:80);
    rect(questionX,nextY,questionW,68,c.paper,c.line,16,'Группа вопросов');
    txt(questionX+10,nextY+12,'Нужно ли сдавать пример?',13,c.ink,650);
    txt(questionX+10,nextY+40,'2 повтора  ·  последнее в 11:17',11,c.muted);
    rule(14,wide?378:441,inner);
    if(!future) txt(14,wide?390:449,'Порядок групп обновляется по новым репликам',11,c.muted);
    if(future) txt(14,wide?390:449,'Причина выделения: много повторов',11,c.muted);
  },{platform,future:mode==='priority'});
}
pip('pip-chat','Чат · компактное окно','chat');
pip('pip-ai-wait','ИИ · ожидание данных','waiting');
pip('pip-ai','ИИ · компактное окно','ai');
pip('pip-wide','ИИ · широкое окно','ai',true);
pip('pip-error','ИИ · потеря связи','error');
pip('pip-priority','ИИ · приоритетный вопрос','priority');

function notice(id,label,kind,mass=false) {
  make(2,id,label,720,390,({c,w,rect,txt,lines,badge,button,background})=>{
    background(20);
    rect(14,14,692,322,'#E7ECE8','#D5E3D9',16,'Область презентации');
    rect(87,39,546,270,c.paper,c.line,9,'Слайд презентации');
    txt(123,98,'Работа с источниками',31,c.ink,700);
    lines(123,159,['Как сформулировать поисковый запрос','и проверить качество результата'],17,c.muted,28);
    rect(123,242,80,6,'#91B6A1',null,3,'Акцент на слайде');
    const tone=mass?red:amber;
    rect(14,344,692,33,'#DCE7DE',null,12,'Панель конференции');
    txt(30,353,'●  Микрофон      ▣  Камера      ↗  Показ экрана',12,c.ink,650);
    rect(421,343,285,35,tone.bg,null,11,'Уведомление в нижней полосе');
    txt(432,352,kind,12,tone.fg,700);
    txt(686,349,'×',16,tone.fg);
  },{future:mass});
}
notice('notice-sound','Единичная жалоба · звук','Звук  ·  1 участник сообщил');
notice('notice-video','Единичная жалоба · видео','Видео  ·  1 участник сообщил');
notice('notice-network','Единичная жалоба · соединение','Связь  ·  1 участник сообщил');
notice('notice-mass','Массовая жалоба · концепт','Звук  ·  5 участников за 60 с',true);

function report(id,label,state,platform) {
  const print=state==='print', editing=state==='editing';
  const expanded=['expanded','expanded2','expanded3'].indexOf(state);
  const err=state==='failed', generating=state==='generating', partial=state==='partial';
  const width=print?640:920;
  const height=editing?845:expanded>=0?840:print?848:756;
  make(3,id,label,width,height,({w,c,rect,txt,lines,hit,button,badge,background,rule})=>{
    const pad=print?39:28;
    const right=w-pad;
    const content=right-pad;
    const desc=print?'Яндекс Телемост  ·  18 декабря  ·  10:52–11:34':c.label+'  ·  18 декабря  ·  10:52–11:34';
    const body=print?'#252B28':c.ink, muted=print?'#505751':c.muted;
    if(print) rect(1,1,w-2,height-2,'#FFFFFF','#CDD2CE',0,'Страница PDF');
    else background();
    txt(pad,24,'Итог пары',30,body,700);
    txt(pad,69,desc,13,muted);
    if(!print&&!editing){
      button(right-320,34,132,34,'Редактировать','secondary','report-edit');
      button(right-176,34,176,34,'Печать / сохранить PDF','secondary','report-print');
    }
    if(state==='empty'){
      rect(pad,112,content,136,c.paper,c.line,18);
      txt(pad+16,134,'Сохранённого отчёта пока нет',18,body,700);
      txt(pad+16,170,'Отчёт появится после завершения пары.',13,muted);
      button(pad+16,199,147,31,'← К панели','secondary','panel-before');
      return;
    }
    const gap=10, metric=(content-3*gap)/4;
    for (const [i,value,name] of [[0,'42:16','Длительность'],[1,'52','Собрано реплик'],[2,partial?'39':'47','Обработано'],[3,partial?'13':'5','Без анализа']]){
      const x=pad+i*(metric+gap);
      rect(x,105,metric,66,print?'#F3F4F2':c.paper,c.line,print?6:15,'Показатель '+name);
      txt(x+11,115,value,21,body,700);
      txt(x+11,145,name,11,muted);
    }
    if(editing){
      txt(pad,192,'Редактирование отчёта',22,body,700);
      for (const [y,title,copy] of [[231,'Сводка',['Чаще всего спрашивали, где найти материалы','и нужно ли сдавать пример.']],[370,'Рекомендации к следующей паре',['В начале пары опубликовать ссылку на материалы.','Уточнить, какие примеры обязательны для сдачи.']]]){
        txt(pad,y,title,14,body,650);
        rect(pad,y+28,content,91,c.paper,c.line,16,'Поле «'+title+'»');
        lines(pad+13,y+40,copy,13,body);
      }
      txt(pad,518,'Отметки по вопросам',16,body,700);
      for(const [i,title,mark] of [[0,'Где найти материалы пары?','Ответили  ▾'],[1,'Нужно ли сдавать пример?','Вернуться позже  ▾'],[2,'Когда будет разбор задания?','Без отметки  ▾']]){
        let y=551+i*57;
        rect(pad,y,content,48,c.paper,c.line,13,title);
        txt(pad+12,y+15,title,13,body,650);
        button(right-195,y+7,185,34,mark,'secondary');
      }
      button(pad,750,174,42,'Сохранить правки','primary','report');
      button(pad+186,750,122,42,'Отмена','secondary','report');
      return;
    }
    let y=192;
    if(partial){
      rect(pad,y,content,47,amber.bg,null,12,'Предупреждение о неполном отчёте');
      txt(pad+13,y+13,'Часть реплик без анализа. Проверьте подключение и повторите анализ.',13,amber.fg,650);
      y+=57;
    }
    if(print) y=198;
    const blockW=print?content:(content-14)/2;
    const side=print?pad:pad+blockW+14;
    rect(pad,y,blockW,print?109:140,c.paper,c.line,print?6:17,'Сводка');
    txt(pad+13,y+12,'Сводка ИИ',16,body,700);
    if(err||generating){
      txt(pad+13,y+46,err?'Сервер не вернул сводку.':'Генерируем сводку…',13,err?red.fg:muted,650);
      if(err) button(pad+13,y+85,156,34,'Повторить генерацию','secondary','report-generating');
      else hit(pad+12,y+42,blockW-24,28,'report','Генерируем сводку…');
    }else{
      lines(pad+13,y+44,['Чаще всего спрашивали, где найти материалы','и нужно ли сдавать пример. Были жалобы','на звук во время объяснения задания.'],13,muted,18);
    }
    const techY=print?y+119:y;
    rect(side,techY,blockW,print?82:140,c.paper,c.line,print?6:17,'Технические проблемы');
    txt(side+13,techY+12,'Технические проблемы',16,body,700);
    txt(side+13,techY+44,'Звук  ·  2 реплики  ·  последнее в 11:23',13,muted);
    if(!print) badge(side+13,techY+83,'Звук пропадал','warn');
    const qy=print?techY+104:y+162;
    txt(pad,qy,'Основные вопросы',18,body,700);
    if(!print&&!partial) txt(right-125,qy+3,'3 группы вопросов',12,muted);
    const rows=[
      ['Где найти материалы пары?','4 реплики  ·  11:24','Ответили','ok'],
      ['Нужно ли сдавать пример?','2 реплики  ·  11:17','Вернуться позже','warn'],
      ['Когда будет разбор задания?','1 реплика  ·  11:09','Без отметки','neutral']
    ];
    const sources=[
      ['11:20  ·  Участник 01     Где материалы?', '11:21  ·  Участник 02     Пришлите ссылку, пожалуйста.', '11:23  ·  Участник 03     Можно материалы к паре?', '11:24  ·  Участник 04     Где ссылка на материалы?'],
      ['11:12  ·  Участник 05     Нужно ли сдавать этот пример?', '11:17  ·  Участник 02     Пример на слайде сдаём?'],
      ['11:09  ·  Участник 03     Когда разберём это задание?']
    ];
    let rowY=qy+36;
    for(const [i,[question,meta,mark,tone]] of rows.entries()){
      const open=expanded===i;
      const rowHeight=open?81+sources[i].length*16:58;
      rect(pad,rowY,content,rowHeight,c.paper,c.line,print?6:14,question);
      txt(pad+12,rowY+9,(print?'':open?'▾  ':'▸  ')+question,13,body,650);
      txt(pad+12,rowY+32,meta,11,muted);
      if(print) txt(right-126,rowY+17,mark,11,muted,650);
      else badge(right-146,rowY+16,mark,tone);
      if(!print) hit(pad,rowY,content,rowHeight,open?'report':['report-sources','report-sources-2','report-sources-3'][i],question,14);
      if(open){
        rule(pad+12,rowY+58,content-24);
        lines(pad+12,rowY+69,sources[i],12,muted,16);
      }
      rowY+=rowHeight+8;
    }
    if(!partial){
      txt(pad,rowY+5,'К следующей паре',18,body,700);
      lines(pad,rowY+39,['1.  Опубликовать ссылку на материалы в начале пары.','2.  Уточнить, какие примеры обязательны для сдачи.'],13,muted,21);
    }
    if(print){rule(pad,height-51,content);txt(pad,height-34,'Отчёт ассистента преподавателя',11,muted);txt(right-19,height-34,'1',11,muted);}
  },{platform});
}
report('report','Готовый итоговый отчёт','ready');
report('report-sources','Раскрытые исходные реплики','expanded');
report('report-sources-2','Источники второго вопроса','expanded2');
report('report-sources-3','Источники третьего вопроса','expanded3');
report('report-edit','Правки и статусы вопросов','editing');
report('report-generating','ИИ составляет сводку','generating');
report('report-failed','Сбой генерации сводки','failed');
report('report-partial','Часть реплик без анализа','partial');
report('report-empty','Сохранённого отчёта ещё нет','empty');
report('report-print','Печатная версия PDF','print');

const settings = [
  ['settings','Параметры подключения','Сервер ещё не проверен','neutral', ['Проверка отправит тестовый запрос к серверу.']],
  ['settings-check','Проверка выполняется','Проверяем подключение…','neutral', ['Ожидаем ответ сервера анализа.']],
  ['settings-ok','Подключение работает','Сервер отвечает','ok',['Проверены адрес и ключ доступа.']],
  ['settings-address','Некорректный адрес','Проверьте адрес сервера','bad',['Введите HTTPS-адрес без пути и параметров.','HTTP доступен только для локального сервера.']],
  ['settings-key','Ключ отклонён','Сервер отклонил ключ','bad',['Уточните ключ доступа и повторите проверку.']],
  ['settings-offline','Сервер не отвечает','Сервер недоступен','bad',['Проверьте сеть и адрес. Затем повторите проверку.']],
  ['settings-permission','Нет доступа Chrome','Chrome не разрешил доступ','warn',['Разрешите расширению доступ к адресу сервера.']],
  ['settings-saved','Подключение сохранено','Настройки сохранены','ok',['Новые параметры будут использованы при анализе.']]
];
for(const [id,label,status,tone,copy] of settings){
  make(4,id,label,590,494,({c,rect,txt,lines,button,badge,background})=>{
    background(26);
    button(20,19,126,31,'← К панели','secondary','panel-before');
    txt(20,70,'Подключение к серверу',26,c.ink,700);
    txt(20,112,'Сервер анализирует учебные вопросы и технические жалобы.',13,c.muted);
    rect(20,146,550,324,c.paper,c.line,22,'Форма подключения');
    for(const [y,title,value] of [[166,'Адрес сервера',id==='settings-address'?'http://analysis.example.org/v1/analyze':'https://analysis.example.org'],[257,'Ключ доступа','•••• •••• •••• ••••']]){
      txt(36,y,title,13,c.ink,650);
      rect(36,y+25,518,43,c.bg,id==='settings-address'&&y===166?red.fg:c.line,12,title);
      txt(49,y+38,value,13,c.ink);
      if(y===257) button(447,y+30,100,31,'Показать','secondary');
    }
    badge(36,340,status,tone);
    lines(36,374,copy,12,c.muted,17);
    button(36,418,205,36,'Проверить подключение','secondary',id==='settings-check'?'settings-ok':'settings-check');
    button(255,418,134,36,'Сохранить','primary','settings-saved');
  });
}

make(5,'platforms','Темы и состояния компонентов',768,514,({c,rect,txt,lines,background,hit})=>{
  background();
  txt(22,21,'Один интерфейс для двух платформ',27,c.ink,700);
  txt(22,63,'Меняются цвета поверхностей и акценты. Структура и термины едины.',13,c.muted);
  for(const [i,key] of ['telemost','bbb'].entries()){
    const p=themes[key]; const x=22+367*i;
    rect(x,102,355,271,p.bg,p.line,21,p.label);
    txt(x+14,117,p.label,16,p.ink,700);
    for(const [j,color] of [p.bg,p.paper,p.soft,p.accent,p.primary,p.ink].entries()){
      rect(x+14+53*j,153,44,32,color,p.line,8,color);
    }
    rect(x+14,201,156,34,p.accent,null,12,'Основная кнопка'); txt(x+24,211,'Начать пару',13,p.on,650);
    rect(x+182,201,157,34,p.paper,p.primary,12,'Фокус клавиатуры'); txt(x+193,211,'Проверка связи',13,p.primary,650);
    rect(x+14,246,325,89,p.paper,p.line,14,'Настройки пары');
    rect(x+26,290,301,1,p.line,null,0,'Разделитель');
    for (const [y,name,checked] of [[246,'Поверх презентации',true],[292,'Доступная история',false]]) {
      txt(x+26,y+12,name,13,p.ink,650);
      rect(x+291,y+11,34,20,checked?p.primary:'#788D80',null,10,'Дорожка · '+name);
      rect(x+(checked?308:294),y+14,14,14,p.paper,null,7,'Бегунок · '+name);
    }
    txt(x+14,347,'Пример панели  ↗',12,p.primary,650);
    hit(x+14,339,145,29,key==='bbb'?'panel-bbb':'panel-ready','Пример панели '+p.label);
  }
  rect(22,391,722,100,c.paper,c.line,19);
  txt(36,406,'Состояния',15,c.ink,700);
  for(const [x,p,text] of [[36,grey,'Ожидание'],[173,{bg:c.soft,fg:c.primary},'Подключено'],[310,amber,'Предупреждение'],[472,red,'Ошибка']]){
    rect(x,439,text.length*7+21,28,p.bg,null,13,text);
    txt(x+9,446,text,12,p.fg,650);
  }
});
popup('panel-bbb','Панель в теме BBB УрФУ','ready','bbb');
screens.at(-1).group=5;
pip('pip-bbb','Окно ИИ в теме BBB УрФУ','ai',true,'bbb');
screens.at(-1).group=5;
report('report-bbb','Отчёт в теме BBB УрФУ','ready','bbb');
screens.at(-1).group=5;

export { screens };
make(0,'diagnostics','Проверка звука и камеры',560,355,({background,button,txt,rect,lines,c,badge})=>{
  background();
  button(18,18,125,32,'← К панели','secondary','panel-before');
  txt(18,64,'Проверка связи',24,c.ink,700);
  txt(18,102,'Произнесите короткую фразу и проверьте динамики.',13,c.muted);
  for(const [x,title,detail,tag,tone] of [[18,'Микрофон','Уровень сигнала 62%','Сигнал есть','ok'],[286,'Камера','Поток видео получен','Камера доступна','ok']]){
    rect(x,132,256,102,c.paper,c.line,18);
    txt(x+13,145,title,14,c.ink,650);
    txt(x+13,169,detail,12,c.muted);
    badge(x+13,193,tag,tone);
  }
  rect(18,249,524,12,c.line,null,6,'Шкала уровня микрофона');
  rect(18,249,326,12,c.primary,null,6,'Показатель уровня');
  button(18,278,155,37,'♫  Динамики','secondary');
  button(184,278,160,37,'Повторить проверку','secondary','diagnostics');
});
