import { useEffect, useState } from 'react';
import type { Snapshot } from './types';

export type Connection = 'connecting'|'live'|'polling'|'offline';

export function useWorld() {
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [connection,setConnection]=useState<Connection>('connecting');
  useEffect(()=>{
    let stopped=false, socket:WebSocket|null=null, live=false, retry=1000;
    let reconnectTimer:number|undefined, pollTimer:number|undefined, handshake:number|undefined;
    let request:AbortController|null=null, lastMessage=0;
    const stopPolling=()=>{window.clearTimeout(pollTimer);request?.abort();request=null;};
    const poll=async()=>{
      if(stopped||live||request)return;
      const controller=new AbortController();request=controller;
      const timeout=window.setTimeout(()=>controller.abort(),5000);
      try{
        const response=await fetch('/api/world/snapshot',{signal:controller.signal,cache:'no-store'});
        if(!response.ok)throw new Error();const data=await response.json() as Snapshot;
        if(!stopped&&!live&&data.type==='snapshot'){setSnapshot(data);setConnection('polling');}
      }catch{if(!stopped&&!live)setConnection('offline');}
      finally{
        window.clearTimeout(timeout);
        if(request===controller)request=null;
        if(!stopped&&!live)pollTimer=window.setTimeout(poll,2000);
      }
    };
    const reconnect=()=>{
      if(stopped)return;
      window.clearTimeout(reconnectTimer);
      reconnectTimer=window.setTimeout(connect,retry);retry=Math.min(retry*2,15000);
    };
    const fallback=()=>{live=false;window.clearTimeout(handshake);if(!stopped){void poll();reconnect();}};
    const connect=()=>{
      if(stopped)return;
      let ws:WebSocket;
      try{ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/ws/world`);}
      catch{fallback();return;}
      socket=ws;
      handshake=window.setTimeout(()=>ws.close(),5000);
      ws.onmessage=e=>{
        if(stopped||socket!==ws)return;
        try{
          const data=JSON.parse(e.data);lastMessage=Date.now();
          if(data.type==='snapshot'){
            live=true;retry=1000;window.clearTimeout(handshake);stopPolling();setSnapshot(data);setConnection('live');
          }else if(data.type==='world'&&live)setSnapshot(old=>old?{...old,world:data.world}:old);
        }catch{ws.close();}
      };
      ws.onerror=()=>ws.close();
      ws.onclose=()=>{if(socket===ws){socket=null;fallback();}};
    };
    const watchdog=window.setInterval(()=>{if(live&&Date.now()-lastMessage>12000)socket?.close();},4000);
    connect();
    return ()=>{stopped=true;window.clearInterval(watchdog);window.clearTimeout(handshake);window.clearTimeout(reconnectTimer);stopPolling();socket?.close();};
  },[]);
  return {snapshot,connection,connected:connection==='live'||connection==='polling'};
}
