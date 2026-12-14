import {setTimeout as delay} from 'node:timers/promises';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
const clips = new Map();
const credits = new Map();
const randomCharts = [0, 132, 116, 152, 165, 85, 106];
const files = {'/':'index.html','/app.js':'app.js','/style.css':'style.css'};
async function get(url) {
  const response = await fetch(url,{signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('Deezer could not load this resource.');
  return response;
}
async function artistCredits(id, track) {
  if (!credits.has(id)) {
    const lookup = (async () => {
      const detail = Array.isArray(track.contributors)
        ? track
        : await (await get('https://api.deezer.com/track/'+id)).json();
      if (!Array.isArray(detail.contributors)) throw Error('Track credits unavailable.');
      return [...new Set([track.artist, ...detail.contributors.map(artist => artist.name)].filter(Boolean))];
    })().catch(() => {
      credits.delete(id);
      return [track.artist].filter(Boolean);
    });
    credits.set(id, lookup);
  }
  track.artists = await credits.get(id);
  track.artist = track.artists.join(', ');
}
http.createServer(async(req,res)=>{
  try {
    const {pathname:path,searchParams} = new URL(req.url,'http://localhost');
    if (Object.hasOwn(files,path)) {
      const mime = path==='/'?'text/html':path.endsWith('.js')?'text/javascript':'text/css';
      res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});
      res.end(await readFile(new URL(files[path],import.meta.url))); return;
    }
    if(path==='/search'){
      const query=searchParams.get('q')?.trim();
      if(!query || query.length>160)return res.writeHead(400).end();
      const url=new URL('https://api.deezer.com/search');
      url.searchParams.set('q',query);
      url.searchParams.set('limit','30');
      const response=await fetch(url,{signal:AbortSignal.timeout(3500)});
      if(!response.ok)throw Error('Deezer search unavailable.');
      const {data}=await response.json();
      if(!Array.isArray(data))throw Error('Deezer search unavailable.');
      const tracks=data.filter(t=>t.title && t.artist?.name)
        .map(t=>({title:t.title,artist:t.artist.name}));
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(tracks));
      return;
    }
    const source = path.match(/^\/source\/(playlist|artist)\/(\d+)$/);
    if(source || path==='/source/random') {
      const tracks=new Map();
      const addTracks=items=>{
        for(const t of items) if(t.preview && new URL(t.preview).hostname.endsWith('.dzcdn.net')){
          clips.set(String(t.id),t.preview);
          const cover=t.album?.cover_medium || t.album?.cover;
          tracks.set(t.id,{title:t.title,short:t.title_short,artist:t.artist.name,url:'/clip/'+t.id,contributors:t.contributors,cover});
        }
      };
      let name='Random mix';
      if(source){
        const [,kind,id]=source;
        const base='https://api.deezer.com/'+kind+'/'+id;
        const info=await (await get(base)).json();
        if(info.error) throw Error('Deezer could not find this public source.');
        name=info.title||info.name;
        let next=base+(kind==='artist'?'/top':'/tracks')+'?limit=100';
        while(next){
          const page=await (await get(next)).json();
          if(!Array.isArray(page.data)) throw Error('Track list unavailable.');
          addTracks(page.data);
          next=page.next && new URL(page.next).hostname==='api.deezer.com'?page.next:null;
        }
      }else{
        const charts=await Promise.allSettled(randomCharts.map(async genre=>{
          const page=await (await get('https://api.deezer.com/chart/'+genre+'/tracks?limit=16')).json();
          return page.data;
        }));
        for(const chart of charts){
          if(chart.status==='fulfilled' && Array.isArray(chart.value))addTracks(chart.value);
        }
        if(!tracks.size)throw Error('Deezer could not load a random mix.');
      }
      const entries = [...tracks.entries()];
      // Leave room for the playlist and preview lookups within Deezer's request quota.
      for (let i = 0; i < entries.length; i += 8) {
        const batch = entries.slice(i,i+8);
        const pending = batch.some(([id,track]) => !credits.has(id) && !track.contributors);
        await Promise.all(batch.map(async ([id,track]) => {
          await artistCredits(id,track);
          delete track.contributors;
        }));
        if (pending && i+8 < entries.length) await delay(1000);
      }
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({name,tracks:[...tracks.values()]}));return;
    }
    const id=path.match(/^\/clip\/(\d+)$/)?.[1];
    if(id && clips.has(id)){
      let audio;
      try{audio=await get(clips.get(id))}catch{
        const track=await (await get('https://api.deezer.com/track/'+id)).json();
        if(!track.preview || !new URL(track.preview).hostname.endsWith('.dzcdn.net')) throw Error('Preview unavailable.');
        clips.set(id,track.preview);audio=await get(track.preview);
      }
      res.setHeader('Content-Type','audio/mpeg'); res.end(Buffer.from(await audio.arrayBuffer()));return;
    }
    res.writeHead(404).end();
  }catch(e){res.writeHead(502).end(e.message)}
}).listen(4173,'127.0.0.1',()=>console.log('Song Guessr: http://127.0.0.1:4173'));
