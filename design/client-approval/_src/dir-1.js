// Direction 1: the group first, then each candidate. Side by side from 1024 px.
const wide=matchMedia('(min-width:1024px)');
activePane=()=>wide.matches||S.view!=='hub'?$('.candp',root):$('.hubp',root);
function paint(){const keep=$('.hubp .scr',root)?.scrollTop||0;root.className='app duo v-'+S.view;if(wide.matches&&S.cur===null&&S.view!=='done'){S.cur=Math.max(0,nextOpen(S));}
 root.innerHTML=hub(S)+(S.view==='done'?done(S):S.cur===null?'':cand(S,S.cur));if(wide.matches)$('.hubp .scr',root).scrollTop=keep}
// On a computer the list answers at once: the badge, the progress and the row change next to the candidate.
afterSave=()=>{if(!wide.matches)return;const p=$('.hubp .scr',root),t=p.scrollTop,x=document.createElement('div');x.innerHTML=hub(S);p.innerHTML=$('.scr',x).innerHTML;p.scrollTop=t};
wide.addEventListener('change',paint);paint();
