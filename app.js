const $=id=>document.getElementById(id);
const times=[0.1,0.5,2,8,15];
const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
let pool=[],bag=[],song,attempt=0,history=[],number=0,ended=false,ctx,buffer,voice,version=0,loadId=0,loading=false,sourceName='';
let frame, started, duration;
let loadingTracks=false,randomMix=true;
let streak=0, correctTotal=0, songTotal=0;
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');

function animateUpdate(element,keyframes,duration=240){
  if(reducedMotion.matches)return;
  element.getAnimations().forEach(animation=>{
    if(animation.id==='game-update')animation.cancel();
  });
  element.animate(keyframes,{id:'game-update',duration,easing:'ease-out'});
}

function renderScore() {
  $('streak').textContent=streak;
  $('correct-total').textContent=correctTotal;
  $('song-total').textContent=songTotal;
  $('flame').dataset.heat=streak>=10?'blue':streak>=5?'red':streak>=3?'gold':streak?'orange':'cold';
}

$('reset-score').onclick=()=>{
  streak=0;
  correctTotal=0;
  songTotal=0;
  renderScore();
};

function recordResult(correct) {
  songTotal++;
  streak=correct?streak+1:0;
  correctTotal+=Number(correct);
  renderScore();
  animateUpdate($('song-total'),[{transform:'translateY(4px)',opacity:.5},{transform:'none',opacity:1}]);
  if(correct){
    for(const id of ['streak','correct-total','flame']){
      animateUpdate($(id),[{transform:'scale(.85)'},{transform:'scale(1.18)',offset:.55},{transform:'none'}]);
    }
  }
}
for (const seconds of times) {
  const tick=document.createElement('i');
  tick.className='tick';
  tick.style.left=(seconds/15*100)+'%';
  tick.dataset.label=seconds+'s';
  tick.setAttribute('aria-hidden','true');
  $('rail').append(tick);
}
const ticks=$('rail').querySelectorAll('.tick');
const playButton=$('play');
const controls=playButton.closest('.controls');
const playLabel=playButton.querySelector('.play-label');
const playbackError=$('playback-error');
const songCover=$('song-cover');
songCover.onerror=()=>{songCover.hidden=true};
function previewLength(){
  return song.file ? Math.min(30,buffer.duration) : buffer.duration;
}
function progress(seconds) {
  const range=ended && buffer ? previewLength() : 15;
  $('rail').setAttribute('aria-valuemax',String(range));
  $('fill').style.width=(seconds/range*100)+'%';
  $('rail').setAttribute('aria-valuenow',seconds.toFixed(2));
}
function animate() {
  progress(Math.min(duration,Math.max(0,ctx.currentTime-started)));
  frame=requestAnimationFrame(animate);
}
function updateAction(){
  const emptyLabel=attempt===times.length-1?'Give up':'Skip';
  $('action').textContent=$('answer').value.trim()?'Guess':emptyLabel;
}
function stop(){cancelAnimationFrame(frame);progress(0);if(voice){voice.onended=null;voice.stop();voice=null}}
function render(){
  $('round').textContent='ROUND '+String(number||1).padStart(2,'0');
  $('rail').classList.toggle('revealed',ended);
  $('clip-label').textContent=ended?'Full preview':'Clip length';
  $('clip-length').textContent=ended?(buffer?Math.round(previewLength())+'s':''):times[attempt]+'s';
  ticks.forEach((tick,index)=>tick.classList.toggle('current',index===attempt));
  updateAction();
  $('history').replaceChildren(...times.map((s,i)=>{const el=document.createElement('div'),label=document.createElement('small');label.textContent='GUESS '+(i+1);el.append(label,history[i]||'-');return el}));
  playButton.dataset.state=voice?'stop':loading||loadingTracks?'loading':'play';
  playLabel.textContent=voice?'Stop':loading||loadingTracks?'Loading.':'Play';
  playButton.setAttribute('aria-label',voice?'Stop':loadingTracks?'Loading tracks':loading?'Loading clip':'Play');
  playButton.disabled=!voice&&(!song||loading||loadingTracks);
  $('guess').hidden=ended;
  $('next').hidden=!ended;
  $('next').disabled=loadingTracks;
  $('answer').disabled=$('action').disabled=!song||loadingTracks;
  $('random').setAttribute('aria-pressed',String(randomMix));
}
function round(){closeSearch();
  stop();version++;buffer=null;loading=false;
  if(!bag.length){bag=[...pool];for(let i=bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]}if(bag.length>1&&bag.at(-1)===song)[bag[0],bag[bag.length-1]]=[bag.at(-1),bag[0]]}
  song=bag.pop();attempt=0;history=[];ended=false;number++;$('answer').value='';selectedTrack=null;
  delete controls.dataset.outcome;
  playbackError.hidden=true;
  playbackError.textContent='';
  songCover.hidden=true;
  songCover.removeAttribute('src');
  $('title').textContent='Guess the song.';$('byline').textContent='Listen to the clip and name the track.';$('status').textContent=sourceName;progress(0);render();
}
function install(name,tracks,isRandom=false){if(!tracks.length)throw Error('No playable tracks found. Try another source.');randomMix=isRandom;sourceName=name+' � '+tracks.length+' tracks';pool=tracks;bag=[];number=0;round()}
async function load(link){
  const id=++loadId;
  loadingTracks=true;
  closeSearch();
  render();
  try{
    let endpoint='/source/random';
    if(link!==null){
      const url=new URL(link);
      const match=url.pathname.match(/\/(playlist|artist)\/(\d+)\/?$/);
      if(!['deezer.com','www.deezer.com'].includes(url.hostname)||!match)throw Error('Paste a full deezer.com playlist or artist URL.');
      endpoint='/source/'+match[1]+'/'+match[2];
    }
    $('status').textContent=link===null?'Loading a random mix.':'Loading Deezer tracks.';
    const r=await fetch(endpoint);if(!r.ok)throw Error(await r.text());
    const data=await r.json();if(id===loadId)install(data.name,data.tracks,link===null)
  }catch(e){if(id===loadId)$('status').textContent=e.message+' Choose a folder or try another link.'}
  finally{if(id===loadId){loadingTracks=false;render()}}
}
$('random').onclick=()=>load(null);
$('load').onsubmit=e=>{e.preventDefault();load($('link').value.trim())};
$('folder').onchange=e=>{const files=[...e.target.files];if(!files.length)return;loadId++;loadingTracks=false;
  const tracks=files.filter(f=>f.type.startsWith('audio/')||/\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i.test(f.name)).map(file=>{const parts=file.name.replace(/\.[^.]+$/,'').split(' - ');return {file,title:parts.pop(),artist:parts.join(' - ')}});
  try{install(files[0].webkitRelativePath.split('/')[0],tracks)}catch(err){$('status').textContent=err.message;render()}e.target.value='';
};
const volumeSlider=$('volume');
let playbackGain;
volumeSlider.oninput=()=>{
  const percent=volumeSlider.value+'%';
  $('volume-value').value=percent;
  volumeSlider.setAttribute('aria-valuetext',percent);
  if(playbackGain)playbackGain.gain.setTargetAtTime(Number(volumeSlider.value)/100,ctx.currentTime,0.01);
};
async function playAudio(){
  if(voice){stop();render();return}
  if(!song||loading||loadingTracks)return;
  const rev=version;loading=true;playbackError.hidden=true;render();
  try{
    if(!ctx){
      ctx=new AudioContext();
      playbackGain=ctx.createGain();
      playbackGain.gain.value=Number(volumeSlider.value)/100;
      playbackGain.connect(ctx.destination);
    }
    await ctx.resume();if(rev!==version)return;
    if(!buffer){let bytes;if(song.file)bytes=await song.file.arrayBuffer();else{const r=await fetch(song.url);if(!r.ok)throw Error();bytes=await r.arrayBuffer()}
      const decoded=await ctx.decodeAudioData(bytes);if(rev!==version)return;buffer=decoded}
    if(rev!==version)return;
    voice=ctx.createBufferSource();voice.buffer=buffer;voice.connect(playbackGain);duration=ended?previewLength():Math.min(times[attempt],buffer.duration);
    started=ctx.currentTime;
    voice.onended=()=>{cancelAnimationFrame(frame);progress(duration);voice=null;render()};
    voice.start(started);voice.stop(started+duration);animate();
  }catch{
    if(rev===version){
      playbackError.hidden=false;
      playbackError.textContent='Could not play this track. Retry or choose another source.';
    }
  }
  finally{if(rev===version){loading=false;render()}}
}
playButton.onclick=playAudio;
function submit(value,track=null){closeSearch();
  if(!song||ended||loadingTracks)return;
  const extend=value===null && attempt<times.length-1;
  if(extend && voice){
    duration=Math.min(times[attempt+1],buffer.duration);
    voice.stop(started+duration);
  }else if(!extend || !loading){
    stop();version++;loading=false;
  }
  const artistMatches=!track||track===song||primaryArtist(track)===primaryArtist(song);
  const correct=artistMatches&&value!==null&&[song.title,song.short].filter(Boolean).some(t=>normalize(t)===normalize(value));
  history.push(value===null?'Skipped':track?.artist?value+' � '+track.artist:value);$('answer').value='';selectedTrack=null;
  if(correct||attempt===4){
    ended=true;
    controls.dataset.outcome=correct?'win':'loss';
    recordResult(correct);
    $('title').textContent=song.title;
    animateUpdate($('title'),[{transform:'translateY(14px) scale(.96)',opacity:0},{transform:'none',opacity:1}],460);
    $('byline').textContent=(correct?'Correct!':'Out of guesses.')+(song.artist?' � '+song.artist:'');
    if(song.cover){
      songCover.src=song.cover;
      songCover.hidden=false;
    }
  }
  else{attempt++;$('byline').textContent=value===null?'Skipped.':'Wrong guess. Try the '+times[attempt]+'s clip.'}render();
  animateUpdate($('byline'),[{transform:'translateY(4px)',opacity:.4},{transform:'none',opacity:1}]);
  if(!ended){
    animateUpdate($('clip-length'),[{transform:'scale(1.35)',opacity:.6},{transform:'none',opacity:1}],420);
    animateUpdate($('rail'),[{boxShadow:'0 0 0 5px color-mix(in srgb, var(--accent) 33%, transparent)'},{boxShadow:'none'}],520);
    animateUpdate($('history').children[history.length-1],[
      {backgroundColor:'color-mix(in srgb, var(--accent) 20%, var(--surface))',borderColor:'var(--accent)',transform:'translateY(-4px)'},
      {backgroundColor:'var(--surface)',borderColor:'var(--line)',transform:'none'},
    ],520);
  }
  if(ended)void playAudio();
}
$('guess').onsubmit=e=>{
  e.preventDefault();
  const value=selectedTrack?.title??$('answer').value.trim();
  submit(value||null,selectedTrack);
};
const answer=$('answer'), results=$('results');
let matches=[], highlighted=-1, selectedTrack=null, searchTimer, searchRequest;
const primaryArtist=track=>normalize(track.artists?.[0]||track.artist||'');
const suggestionArtist=track=>track.artist||'Local file';
const suggestionKey=track=>normalize(track.title)+'|'+primaryArtist(track);
function closeSearch(){
  clearTimeout(searchTimer);
  searchRequest?.abort();
  searchRequest=null;
  results.hidden=true;
  highlighted=-1;
  answer.setAttribute('aria-expanded','false');
  answer.removeAttribute('aria-activedescendant');
}
function matchRank(text,query){
  if(text===query)return 0;
  if(text.startsWith(query))return 1;
  if(text.includes(query))return 2;
  if(query.length<3)return Infinity;
  let position=-1,first=-1;
  for(const letter of query){
    position=text.indexOf(letter,position+1);
    if(position<0)return Infinity;
    if(first<0)first=position;
  }
  return 4+(position-first+1-query.length)/query.length;
}
function search(){
  closeSearch();
  updateAction();
  const input=selectedTrack?.title??answer.value.trim();
  const query=normalize(input);
  if(!query||ended||loadingTracks)return;
  if(query.length<2||input.length>160){
    showMatches(query,[]);
    return;
  }
  const request=new AbortController();
  searchRequest=request;
  searchTimer=setTimeout(async()=>{
    let catalog=[];
    try{
      const response=await fetch('/search?'+new URLSearchParams({q:input}),{signal:request.signal});
      if(response.ok)catalog=await response.json();
    }catch{
      // Keep playlist and local-folder guesses available when Deezer fails.
    }
    if(searchRequest!==request)return;
    searchRequest=null;
    showMatches(query,catalog);
  },250);
}
function showMatches(query,catalog){
  const candidates=new Map();
  for(const track of [...catalog,...pool])candidates.set(suggestionKey(track),track);
  matches=[...candidates.values()].map(track=>{
    const title=normalize(track.title),artist=normalize(track.artist||'');
    const artistScores=(track.artists||[]).flatMap(name=>{
      const credit=normalize(name);
      return [matchRank(credit,query)+0.5,matchRank(credit+title,query)+2,matchRank(title+credit,query)+2];
    });
    const score=Math.min(matchRank(title,query),matchRank(artist,query)+0.5,matchRank(artist+title,query)+2,matchRank(title+artist,query)+2,...artistScores);
    return {track,score};
  }).filter(hit=>Number.isFinite(hit.score)).sort((a,b)=>
    a.score-b.score||a.track.title.localeCompare(b.track.title)||a.track.artist.localeCompare(b.track.artist)
  ).slice(0,30);
  results.replaceChildren();
  for(const [i,{track}] of matches.entries()){
    const row=document.createElement('div'),title=document.createElement('strong'),artist=document.createElement('span');
    row.id='match-'+i;row.setAttribute('role','option');
    title.textContent=track.title;artist.textContent=suggestionArtist(track);
    row.append(title,artist);results.append(row);
    row.onmousedown=e=>e.preventDefault();
    row.onclick=()=>choose(i);
  }
  if(!matches.length)results.textContent='No matching songs';
  results.hidden=false;results.scrollTop=0;
  answer.setAttribute('aria-expanded','true');
}
function choose(i){
  selectedTrack=matches[i].track;
  answer.value=selectedTrack.title+' � '+suggestionArtist(selectedTrack);
  answer.focus();closeSearch();updateAction();
}
answer.oninput=()=>{selectedTrack=null;search()};
answer.onfocus=search;
answer.onblur=closeSearch;
answer.onkeydown=e=>{
  if(e.key==='Escape'){closeSearch();return}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    if(results.hidden&&!searchRequest)search();
    if(results.hidden||!matches.length)return;
    e.preventDefault();
    if(highlighted>=0)results.children[highlighted].setAttribute('aria-selected','false');
    highlighted=e.key==='ArrowDown'?(highlighted+1)%matches.length:(highlighted<=0?matches.length-1:highlighted-1);
    const row=results.children[highlighted];
    row.setAttribute('aria-selected','true');answer.setAttribute('aria-activedescendant',row.id);
    row.scrollIntoView({block:'nearest'});
  }else if(e.key==='Enter'&&!results.hidden&&highlighted>=0){
    e.preventDefault();choose(highlighted);
  }
};
$('next').onclick=round;
void load(null);
