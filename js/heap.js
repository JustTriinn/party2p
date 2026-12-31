/* party2p — a heap, for the bots' path finding: holds [cost, node] and gives the cheapest first.
   h is a plain array; empty it with h.length=0. */
export function heapPush(h,cost,node){
  var i=h.length;h.push([cost,node]);
  while(i){var p=(i-1)>>1;if(h[p][0]<=h[i][0])break;var t=h[p];h[p]=h[i];h[i]=t;i=p;}
}
export function heapPop(h){
  var top=h[0],last=h.pop();if(!h.length)return top;
  h[0]=last;
  for(var i=0;;){
    var l=2*i+1,m=i;
    if(l<h.length&&h[l][0]<h[m][0])m=l;
    if(l+1<h.length&&h[l+1][0]<h[m][0])m=l+1;
    if(m===i)break;
    var t=h[m];h[m]=h[i];h[i]=t;i=m;
  }
  return top;
}
