"use strict";
function mountExecutionLog(host,journal,rows) {
  const start='2026-12-07',prefix='macd-research/execution-v1/';
  const outcomes={open:'按计划开盘执行',later:'延后执行',skipped:'未执行'};
  const opening=date=>Date.parse(date+'T09:30:00+08:00');
  const eligible=rows.filter(r=>r.watch>=start&&r.buy&&r.entry.base);
  const prepared=[],late=[];
  for(const r of eligible) {
    const days=journal.days[r.index];
    const at=new Map(days.map((day,i)=>[day.date,i]));
    const timely=signal=>{
      const i=at.get(signal);
      return i!==undefined && days[i+1] && Date.parse(days[i].seen)<opening(days[i+1].date);
    };
    if(!timely(r.buy)||(r.nine&&!timely(r.nine))){late.push(r);continue;}
    prepared.push(r);
  }
  const key=r=>prefix+r.index+'/'+r.buy;
  function read(r) {try {const v=localStorage.getItem(key(r));return Object.hasOwn(outcomes,v)?v:'';}catch{return '';}}
  function render() {
    host.replaceChildren();
    const note=document.createElement('p');note.className='caption';
    if(!eligible.length){note.textContent='尚无可核对的买1执行。买1确认且下一交易日开盘归档后显示。';host.append(note);return;}
    const make=(tag,txt)=>{const n=document.createElement(tag);n.textContent=txt;return n;};
    for(const alert of [true,false]) {
      const group=prepared.filter(r=>Boolean(r.nine)===alert),logged=group.filter(r=>read(r));
      const count=logged.filter(r=>read(r)==='open').length;
      const line=make('p',(alert?'有低9预警':'无低9预警')+'　按期开盘 '+count+' / 已记录 '+logged.length+'　待记录 '+(group.length-logged.length));
      host.append(line);
    }
    if(late.length){note.textContent='信号迟录 '+late.length+' 笔，单列。';host.append(note);}
    for(const r of prepared) {
      const label=document.createElement('label');label.className='execution-item';
      label.append(make('span',journal.indices[r.index]+' · '+r.buy+' 买1 · '+(r.nine?r.nine+' 低9':'无低9')+' · 计划开盘 '+r.entry.base.date));
      const select=document.createElement('select');select.setAttribute('aria-label',journal.indices[r.index]+' '+r.buy+' 实际执行');
      select.add(new Option('待记录',''));for(const [value,text] of Object.entries(outcomes))select.add(new Option(text,value));
      select.value=read(r);
      select.addEventListener('change',()=>{
        try{if(select.value)localStorage.setItem(key(r),select.value);else localStorage.removeItem(key(r));}
        catch{note.textContent='浏览器未能保存这次记录。';host.append(note);select.value=read(r);return;}
        const id=select.getAttribute('aria-label');render();
        Array.from(host.querySelectorAll('select')).find(s=>s.getAttribute('aria-label')===id)?.focus();
      });
      label.append(select);host.append(label);
    }
  }
  render();
}
