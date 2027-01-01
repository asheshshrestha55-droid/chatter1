import {useEffect,useRef,useState} from 'react';
import type {Color,Position,Result} from '../shared/chessRules';
import {createTable} from './chessTable';
import {createPortal} from 'react-dom';
type Props={result:Result|null;position:Position;side:Color;selected:number|null;legal:number[];onSquare:(i:number)=>void;onFallback:()=>void};
let engine:Promise<any>|null=null;
function loadThree(){
 const T=(window as Window&{THREE?:any}).THREE;if(T)return Promise.resolve(T);
 if(!engine)engine=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/games/three-r160.js';script.onload=()=>{const T=(window as Window&{THREE?:any}).THREE;T?resolve(T):reject(Error('3D unavailable'))};script.onerror=()=>reject(Error('3D unavailable'));document.head.append(script)}).catch(e=>{engine=null;throw e});
 return engine;
}

export function ChessBoard3D(props:Props){
 const host=useRef<HTMLDivElement>(null),latest=useRef(props),table=useRef<ReturnType<typeof createTable>|null>(null)
 const [wide,expand]=useState(false),[muted,setMuted]=useState(false)
 latest.current={...props,onSquare:i=>{
  if(wide&&props.selected!=null&&props.legal.includes(i)&&props.position.board[props.selected]?.toLowerCase()==='p'&&(i<8||i>=56))expand(false)
  props.onSquare(i)
 }}
 useEffect(()=>{let live=true
  loadThree().then(T=>{if(live&&host.current){table.current=createTable(T,host.current,latest);if(muted)table.current.mute()}}).catch(()=>{if(live)latest.current.onFallback()})
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')expand(false)}
  window.addEventListener('keydown',escape)
  return()=>{live=false;table.current?.dispose();table.current=null;window.removeEventListener('keydown',escape)}
 },[wide])
 useEffect(()=>table.current?.sync(),[props.result,props.position,props.side,props.selected,props.legal])
 const content=<div style={wide?{position:'fixed',inset:0,zIndex:99999,background:'#0b1b1a',display:'flex',flexDirection:'column'}:{}}>
 <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:12,flexWrap:'wrap',padding:10,color:'#fae2ac',background:'#102622',fontSize:14}}>
 <strong style={{color:props.result?.reason==='checkmate'?'#ff6875':undefined}}>{props.result?(props.result.reason==='checkmate'?'Checkmate':props.result.winner?'Game over':'Draw'):(props.position.turn==='w'?'White':'Black')+' to move'}</strong>
 <button onClick={()=>table.current?.rotate()}>Camera</button>
 <button onClick={()=>setMuted(table.current?.mute()??false)}>{muted?'Unmute':'Mute'}</button>
 <button onClick={()=>expand(!wide)}>{wide?'Exit':'Fullscreen'}</button></div>
 <div ref={host} style={wide?{flex:1,minHeight:0}:{aspectRatio:'1',width:'100%'}}/></div>
 return wide?createPortal(content,document.body):content
}

export function WinnerNotice({result,name}:{result:Result|null;name:string}){
 const [closed,close]=useState(false)
 if(!result?.winner||closed)return null
 const mate=result.reason==='checkmate'
 return createPortal(<div role="status" style={{position:'fixed',top:'max(12vh,64px)',left:'50%',transform:'translateX(-50%)',width:'min(92vw,410px)',zIndex:100010,background:'#102622f7',textAlign:'center',color:'#ffdf9c',padding:'18px 20px',borderRadius:18,border:'1px solid #c99551',boxShadow:'0 12px 45px #0008'}}>
 <div style={{background:mate?'#bc1531':'#245447',color:'white',borderRadius:8,padding:6,letterSpacing:3,fontWeight:800}}>{mate?'CHECKMATE':'VICTORY'}</div>
 <div style={{font:'bold 25px Georgia',overflowWrap:'anywhere',margin:'14px 0 8px'}}>Congratulations, {name}!</div>
 <p>{result.winner==='w'?'White':'Black'} wins</p>
 <button style={{background:'#ebc98c',color:'#122820',padding:'8px 14px',borderRadius:10,marginTop:10}} onClick={()=>close(true)}>View board</button>
 </div>,document.body)
}
