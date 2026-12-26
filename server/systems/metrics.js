'use strict';
let errors=0;
exports.record=()=>{errors++};
exports.summary=db=>{
 const now=Math.floor(Date.now()/86400000),users=Object.values(db.users);
 const daily=users.filter(u=>u.visitDays?.includes(now)).length;
 const cohort=users.filter(u=>u.visitDays?.includes(now-1));
 const actions={};
 for(const t of db.transactions)if(t.type?.startsWith('ORCHARD_'))actions[t.type]=(actions[t.type]||0)+1;
 return {users:users.length,daily,yesterday:cohort.length,returned:cohort.filter(u=>u.visitDays.includes(now)).length,
   retainedPaidStars:db.starInvoices.filter(i=>i.status==='paid').reduce((s,i)=>s+Number(i.stars||0),0),errors,actions};
};
