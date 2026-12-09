import {validVariableName} from './variables';
import type { AppearanceSettings } from '../types/crm';
export const rowSettings = [
  ['leadRowHeight','Lead rows',72,128],['commRowHeight','Communication threads',72,128],['emailRowHeight','Email rows',46,100],['campaignRowHeight','Campaign rows',32,72],
] as const;
export const soundChannels = ['email','sms','whatsapp','call'] as const;
export type SoundChannel = typeof soundChannels[number];
export const soundLabels:Record<SoundChannel,string>={email:'Email',sms:'SMS',whatsapp:'WhatsApp',call:'Calls'};
export function parsePreferenceFile(raw:unknown, current:AppearanceSettings):Partial<AppearanceSettings>|null {
  if(!raw||typeof raw!=='object')return null;
  const record=raw as Record<string,unknown>;
  if(record.kind!=='studiophone-preferences'||record.version!==1||!record.settings||typeof record.settings!=='object')return null;
  const source=record.settings as Record<string,unknown>; const result:Partial<AppearanceSettings>={};
  const numbers={fontOffset:[-1.5,4.5,.5],fontWeightOffset:[-100,150,50],leadRowHeight:[72,128,2],commRowHeight:[72,128,2],emailRowHeight:[46,100,2],campaignRowHeight:[32,72,2],buttonRadius:[0,20,1],animationSpeed:[0,150,10],panelGap:[0,16,1],cornerRadius:[0,20,1],viewportScale:[75,150,5],soundVolume:[0,100,5],messageTextOffset:[-1,3,.5],messageSpacing:[3,18,1]} as const;
  for(const key of Object.keys(numbers) as (keyof typeof numbers)[]){const v=source[key], [min,max,step]=numbers[key];if(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max&&Math.abs((v-min)/step-Math.round((v-min)/step))<1e-8)result[key]=v;}
  for(const key of ['topbarColor','accentColor','backgroundColor','panelColor','dividerColor'] as const){const v=source[key];if(typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))result[key]=v;}
  for(const key of ['autoEmailSignature','dtmfEnabled','aiAssistantEnabled','doNotDisturb','navigationShortcuts','blockRemoteImagesByDefault','showMessageTimes','showReadReceipts'] as const){if(typeof source[key]==='boolean')result[key]=source[key];}
  if(['compact','normal','comfortable'].includes(String(source.displayScale)))result.displayScale=source.displayScale as AppearanceSettings['displayScale'];
  if(source.textSize==='standard'||source.textSize==='large')result.textSize=source.textSize;
  if(source.defaultCommChannel==='sms'||source.defaultCommChannel==='whatsapp')result.defaultCommChannel=source.defaultCommChannel;
  if(['recent','revenueDesc','revenueAsc','companyAsc'].includes(String(source.defaultLeadSort)))result.defaultLeadSort=source.defaultLeadSort as AppearanceSettings['defaultLeadSort'];
  if(source.channelSounds&&typeof source.channelSounds==='object'){const sounds={...current.channelSounds};for(const ch of soundChannels){const v=(source.channelSounds as Record<string,unknown>)[ch];if(v&&typeof v==='object'){const s=v as Record<string,unknown>;if(typeof s.enabled==='boolean'&&typeof s.volume==='number'&&Number.isFinite(s.volume)&&s.volume>=0&&s.volume<=100)sounds[ch]={enabled:s.enabled,volume:s.volume};}}result.channelSounds=sounds;}
  if(source.notifications&&typeof source.notifications==='object'){const n=source.notifications as Record<string,unknown>;result.notifications={...current.notifications,...(typeof n.soundAlerts==='boolean'?{soundAlerts:n.soundAlerts}:{}),...(typeof n.trackedOpenAlerts==='boolean'?{trackedOpenAlerts:n.trackedOpenAlerts}:{})};}
  if(source.customVariables&&typeof source.customVariables==='object'&&!Array.isArray(source.customVariables)){
    result.customVariables=Object.fromEntries(Object.entries(source.customVariables).filter(([k,v])=>validVariableName(k)&&typeof v==='string'&&v.length<=10000).slice(0,200)) as Record<string,string>;
  }
  if(typeof source.defaultEmailTemplateId==='string')result.defaultEmailTemplateId=source.defaultEmailTemplateId.slice(0,120);
  if(Array.isArray(source.customEmailTemplates))result.customEmailTemplates=source.customEmailTemplates.filter(t=>t&&['id','label','subject','bodyText','bodyHtml'].every(k=>typeof t[k]==='string'&&t[k].length<=50000)).slice(0,100);
  return result;
}
