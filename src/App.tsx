import {useEffect,useState} from 'react';
import {createStarterProject,makeComponent} from './model/projects';
import type {ComponentAsset} from './model/types';
import {useEditor,isTypingTarget} from './editor/useEditor';
import {allItems} from './editor/commands';
import {screenToWorld} from './editor/geometry';
import {TopBar} from './components/TopBar';
import {Library} from './components/Library';
import {Inspector} from './components/Inspector';
import {Canvas} from './canvas/Canvas';
export default function App(){
 const[initial]=useState(createStarterProject),editor=useEditor(initial);
 const[libraryOpen,setLibraryOpen]=useState(false),[inspectorOpen,setInspectorOpen]=useState(false);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if(isTypingTarget(e.target))return;const command=e.metaKey||e.ctrlKey;
   if(command&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?editor.redo():editor.undo();return;}
   if(command&&e.key.toLowerCase()==='y'){e.preventDefault();editor.redo();return;}
   if(e.key==='Escape'){setLibraryOpen(false);setInspectorOpen(false);return;}
   if(editor.isGesturing)return;
   const item=allItems(editor.project).find(i=>i.id===editor.selection);
   if((e.key==='Delete'||e.key==='Backspace')&&editor.selection){e.preventDefault();editor.dispatch({type:'delete',id:editor.selection});return;}
   if(item&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const n=e.shiftKey?10:1;editor.dispatch({type:'patch',id:item.id,patch:{x:item.x+(e.key==='ArrowLeft'?-n:e.key==='ArrowRight'?n:0),y:item.y+(e.key==='ArrowUp'?-n:e.key==='ArrowDown'?n:0)}});return;}
   if(command||e.altKey)return;const tools={v:'select',h:'pan',c:'connect',n:'note'} as const;const tool=tools[e.key.toLowerCase() as keyof typeof tools];if(tool)editor.setTool(tool);
  };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[editor]);
 function add(asset:ComponentAsset){const rect=document.querySelector('.drawing-surface')?.getBoundingClientRect(),p=screenToWorld({x:(rect?.width||1000)/2,y:(rect?.height||700)/2},editor.viewport),item=makeComponent(asset,p);editor.dispatch({type:'add',item});editor.setSelection(item.id);setLibraryOpen(false);}
 return <div className="app-shell"><TopBar editor={editor} onLibrary={()=>setLibraryOpen(v=>!v)} onInspector={()=>setInspectorOpen(v=>!v)}/><main className={`editor-layout ${libraryOpen?'library-open':''} ${inspectorOpen?'inspector-open':''}`}>{(libraryOpen||inspectorOpen)&&<button className="drawer-scrim" aria-label="Close panel" onClick={()=>{setLibraryOpen(false);setInspectorOpen(false);}}/>}<Library onAdd={add} vehicle={editor.project.vehicle?.asset} onVehicle={asset=>{editor.dispatch({type:'setVehicle',asset,view:editor.project.vehicle?.view??'top'});setLibraryOpen(false);}} close={()=>setLibraryOpen(false)}/><Canvas editor={editor}/><Inspector editor={editor} close={()=>setInspectorOpen(false)}/></main><footer className="status-bar"><span><i/> Mobility concept studio</span><span>{editor.project.connections.length} connections<span className="status-separator"/>Illustrative layout</span><span>Made for your next idea</span></footer></div>;
}
