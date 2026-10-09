import {useEffect,useState,type InputHTMLAttributes} from 'react';
export function TextField({value,onCommit,label,multiline=false,maxLength=160,disabled=false}:{value:string;onCommit:(v:string)=>void;label:string;multiline?:boolean;maxLength?:number;disabled?:boolean}){
 const[draft,setDraft]=useState(value);useEffect(()=>setDraft(value),[value]);
 const shared={value:draft,'aria-label':label,disabled,maxLength,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setDraft(e.target.value),onBlur:()=>{if(draft!==value)onCommit(draft);},onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==='Escape'){setDraft(value);(e.target as HTMLElement).blur();}if(e.key==='Enter'&&!multiline)(e.target as HTMLElement).blur();}};
 return multiline?<textarea {...shared} rows={6}/>:<input {...shared}/>;
}
export function NumberField({value,onCommit,label,disabled=false,...props}:{value:number;onCommit:(v:number)=>void;label:string;disabled?:boolean}&Pick<InputHTMLAttributes<HTMLInputElement>,'min'|'max'|'step'>){
 const[draft,setDraft]=useState(String(Math.round(value*100)/100));useEffect(()=>setDraft(String(Math.round(value*100)/100)),[value]);
 return <input type="number" aria-label={label} value={draft} disabled={disabled} {...props} onChange={e=>setDraft(e.target.value)} onBlur={()=>{const n=Number(draft);if(draft.trim()&&Number.isFinite(n))onCommit(n);else setDraft(String(value));}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){setDraft(String(value));e.currentTarget.blur();}}}/>;
}
