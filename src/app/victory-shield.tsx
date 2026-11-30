const shape="M2 2h22v17l-11 7-11-7z";
const face={d:shape,fill:"#a64736",stroke:"#6f2d20",strokeWidth:".7"};
const number={x:13,y:16,textAnchor:"middle",fontFamily:"Georgia, serif",fontWeight:700,fill:"#fff1c7"} as const;

export function VictoryShield({points,x=0,y=0,size=26}:{points:number;x?:number;y?:number;size?:number}){
 return <svg x={x} y={y} width={size} height={size} viewBox="0 0 26 28" data-victory-shield={points} role="img" aria-label={`${points}점`}>
  <path {...face}/><text {...number} style={{fill:number.fill,fontSize:points>=100?9:12}}>{points}</text>
 </svg>;
}

/** The animation layer lives outside the React tree, using the same shield artwork. */
export function victoryShieldElement(points:number){
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 svg.setAttribute("viewBox","0 0 26 28");svg.setAttribute("data-victory-shield",String(points));
 const path=document.createElementNS(ns,"path"),text=document.createElementNS(ns,"text");
 for(const [key,value] of Object.entries(face))path.setAttribute(key==="strokeWidth"?"stroke-width":key,value);
 for(const [key,value] of Object.entries(number))text.setAttribute(key.replace(/[A-Z]/g,c=>`-${c.toLowerCase()}`),String(value));
 text.setAttribute("font-size",points>=100?"9":"12");text.textContent=String(points);
 svg.append(path,text);return svg;
}
