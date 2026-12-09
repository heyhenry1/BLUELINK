import type { SoundChannel } from './workspacePreferences';
const notes:Record<SoundChannel| 'end',[number,number]>={email:[523.25,659.25],sms:[587.33,783.99],whatsapp:[440,659.25],call:[659.25,523.25],end:[440,329.63]};
export function playAlertTone(channel:SoundChannel|'end',volume:number):void {
  if(volume<=0)return;
  try {const ctx=new AudioContext();const now=ctx.currentTime;const gain=ctx.createGain();gain.connect(ctx.destination);gain.gain.setValueAtTime(0,now);for(const [i,hz] of notes[channel].entries()){const osc=ctx.createOscillator(),start=now+i*.12;osc.frequency.value=hz;osc.connect(gain);gain.gain.setValueAtTime(Math.max(.001,Math.min(1,volume/100)*.12),start);gain.gain.exponentialRampToValueAtTime(.0001,start+.11);osc.start(start);osc.stop(start+.12);}setTimeout(()=>void ctx.close().catch(()=>{}),350);}catch{/* browser may block audio */}
}
