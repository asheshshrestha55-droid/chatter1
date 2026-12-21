import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function within<T>(task:Promise<T>,message:string,ms=9000):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    return await Promise.race([task,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Error(message)),ms);
    })]);
  }finally{clearTimeout(timer);}
}
async function pushFetch(url:string,options:RequestInit){
  const controller=new AbortController();
  try{
    return await within(fetch(url,{...options,signal:controller.signal}),'Chatter took too long to respond. Check your internet and retry.',7500);
  }catch(error){controller.abort();throw error;}
}
function phoneTimeout(){
  const version=(window as AndroidShell).chatterInstallerVersion;
  return version==='0.9.0'||version==='0.10.0'
    ? 'Android did not respond. Install Chatter 0.11.0 or later and retry.'
    : 'Android did not respond. Reopen Chatter and retry.';
}
type AndroidShell = Window & { chatterInstallerVersion?:string; chatterPush?:(ask:boolean)=>Promise<string|null> };
export function usePushNotifications(authToken: string | null) {
  const [isSupported, setIsSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const [error, setError] = useState<string | null>(null);
  const fcmTokenRef = useRef<string | null>(null);

  const [remind,setRemind]=useState(false);
  const [opening,setOpening]=useState(0);
  const prompting=useRef(false);
  useEffect(()=>{
    let hidden=document.hidden;
    function visibility(){
      if(document.hidden){hidden=!prompting.current;return;}
      if(hidden&&!prompting.current)setOpening(n=>n+1);
      hidden=false;
    }
    document.addEventListener('visibilitychange',visibility);
    return ()=>document.removeEventListener('visibilitychange',visibility);
  },[]);

  const [appPush, setAppPush]=useState(()=>!!(window as AndroidShell).chatterPush);
  useEffect(()=>{
    function ready(){setAppPush(true);}
    window.addEventListener('chatter-push-ready',ready);
    if((window as AndroidShell).chatterPush)ready();
    return ()=>window.removeEventListener('chatter-push-ready',ready);
  },[]);
  const registerApp = useCallback(async (ask:boolean,remove:boolean,knownToken?:string)=>{
    const bridge=(window as AndroidShell).chatterPush;
    if(!bridge || !authToken)return;
    const token=remove?fcmTokenRef.current:knownToken??await within(bridge(ask),phoneTimeout(),ask?21000:9000);
    if(!token){
      if(ask)throw Error('Check Settings → Apps → Chatter → Notifications. If already allowed, check Google Play services and retry.');
      return;
    }
    const response=await pushFetch('/api/push/fcm-token',{
      method:remove?'DELETE':'POST',
      headers:{Authorization:'Bearer '+authToken,'Content-Type':'application/json'},
      body:JSON.stringify({token,platform:'android',callButtons:/^0\.(?:1[0-9]|[2-9]\d)\.|^[1-9]/.test((window as AndroidShell).chatterInstallerVersion??'')}),
    });
    if(!response.ok)throw Error('Unable to update Android push. Try again.');
    fcmTokenRef.current=remove?null:token;
    if(!remove)setRemind(false);
    setIsSubscribed(!remove);
    setPermission('granted');
    try{localStorage.setItem('chatter-push-opt-in',remove?'no':'yes');}catch{}
  },[authToken]);
  const unregisterApp=useCallback(async()=>{
    if(appPush&&fcmTokenRef.current){
      await registerApp(false,true);
      try{localStorage.removeItem('chatter-push-opt-in');}catch{}
    }
  },[appPush,registerApp]);

  async function key() {
    const response=await pushFetch('/api/push/vapid-public-key',{cache:'no-store'});
    if(!response.ok) throw Error('Could not load push settings.');
    return urlBase64ToUint8Array((await within(response.json(),'Could not read push settings.')).publicKey);
  }
  const validKey=(sub:PushSubscription,expected:Uint8Array)=>{
    const actual=sub.options?.applicationServerKey;
    if(!actual)return false;
    const bytes=new Uint8Array(actual);
    return bytes.length===expected.length && bytes.every((b,i)=>b===expected[i]);
  };
  useEffect(() => {
    setRemind(false);
    setError(null);
    if(appPush){
      setIsSupported(true);
      let active=true;
      if(!authToken){setIsSubscribed(false);return;}
      const check=async()=>{
        const token=await within((window as AndroidShell).chatterPush!(false),phoneTimeout());
        if(!active||prompting.current)return;
        if(!token){
          setPermission('default');
          setIsSubscribed(false);
          setRemind(true);
          return;
        }
        setPermission('granted');
        try{if(localStorage.getItem('chatter-push-opt-in')==='no')return;}catch{}
        await registerApp(false,false,token);
      };
      void check().catch((e)=>{if(active&&!prompting.current){setIsSubscribed(false);setRemind(true);setError(e instanceof Error?e.message:'Could not connect to notifications. Try again.');}});
      return ()=>{active=false;};
    }
    if (Capacitor.isNativePlatform()) {
      setIsSupported(true);
      let active = true;
      const listeners: Array<{ remove: () => Promise<void> }> = [];
      const registerListeners = async () => {
        try {
          await PushNotifications.createChannel({
            // Use a new channel ID so Android upgrades existing installs from the old default-sound channel.
            id: 'chatter_messages_custom',
            name: 'Messages',
            description: 'New Chatter messages',
            importance: 5,
            sound: 'chatter_notification',
            vibration: true,
          });
          await PushNotifications.createChannel({
            id: 'chatter_calls',
            name: 'Incoming calls',
            description: 'Incoming Chatter calls',
            importance: 5,
            sound: 'default',
            vibration: true,
          });
        } catch {
          // Older Android versions may not need explicit notification channels.
        }
        const registration = await PushNotifications.addListener('registration', async (token) => {
          if (!active || !authToken) return;
          fcmTokenRef.current = token.value;
          try {
            const response = await pushFetch('/api/push/fcm-token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
              body: JSON.stringify({ token: token.value, platform: 'android' }),
            });
            if (response.ok && active) {
              setIsSubscribed(true);
              setError(null);
            } else if (!response.ok) {
              setError('Could not save this phone for push notifications.');
            }
          } catch {
            if (active) setError('Could not connect to save the notification token.');
          }
        });
        listeners.push(registration);
        const registrationError = await PushNotifications.addListener('registrationError', () => {
          if (active) setError('Android could not register this device for notifications.');
        });
        listeners.push(registrationError);
        const action = await PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
          window.dispatchEvent(new CustomEvent('chatter:fcm-action', { detail: event.notification.data }));
        });
        listeners.push(action);
        if (!active || !authToken) return;
        try {
          let permission = await PushNotifications.checkPermissions();
          if (permission.receive !== 'granted') permission = await PushNotifications.requestPermissions();
          setPermission(permission.receive === 'granted' ? 'granted' : 'denied');
          if (permission.receive === 'granted') await PushNotifications.register();
          else setError('Allow notifications for Chatter in Android settings.');
        } catch {
          if (active) setError('Could not request Android notification permission.');
        }
      };
      void registerListeners();
      return () => {
        active = false;
        for (const listener of listeners) void listener.remove();
      };
    }

    const supported =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setIsSupported(supported);
    if (!supported) {
      setPermission('unsupported');
      return;
    }
    setPermission(Notification.permission);
    if(Notification.permission!=='granted'){
      setIsSubscribed(false);
      setRemind(!!authToken);
      return;
    }

    let active = true;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then(async sub => {
        if(!active || !sub || !authToken || Notification.permission!=='granted'){
          if(active){
            setIsSubscribed(false);
            if(authToken&&!sub&&Notification.permission==='granted'){
              try{if(localStorage.getItem('chatter-web-push-off')!=='yes')setRemind(true);}catch{}
            }
          }
          return;
        }
        const matches=validKey(sub,await key());
        if(!active)return;
        if(!matches){
          setIsSubscribed(false);
          setError('Notifications changed. Tap Enable push to reconnect this device.');
          return;
        }
        const response=await pushFetch('/api/push/subscribe',{
          method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+authToken},
          body:JSON.stringify(sub.toJSON())
        });
        if(active)setIsSubscribed(response.ok);
      })
      .catch(() => {
        // Ignore if service worker is not ready yet
      });
    return () => {
      active = false;
    };
  }, [authToken,appPush,registerApp,opening]);

  const togglePush = useCallback(async () => {
    if (!isSupported || !authToken || isBusy) return;
    setError(null);
    if(appPush){
      setIsBusy(true);
      try {await registerApp(true,isSubscribed);}
      catch(e){setError(e instanceof Error?e.message:'Could not update notifications.');}
      finally {setIsBusy(false);}
      return;
    }
    if (Capacitor.isNativePlatform()) {
      setIsBusy(true);
      try {
        if (isSubscribed && fcmTokenRef.current) {
          await pushFetch('/api/push/fcm-token', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
            body: JSON.stringify({ token: fcmTokenRef.current }),
          });
          await PushNotifications.unregister();
          fcmTokenRef.current = null;
          setIsSubscribed(false);
          return;
        }
        const permission = await PushNotifications.requestPermissions();
        setPermission(permission.receive === 'granted' ? 'granted' : 'denied');
        if (permission.receive !== 'granted') {
          setError('Allow notifications for Chatter in Android settings.');
          return;
        }
        await PushNotifications.register();
      } catch {
        setError('Unable to enable Android push notifications.');
      } finally {
        setIsBusy(false);
      }
      return;
    }
    setIsBusy(true);

    try {
      // iOS requires the permission dialog to start from the tap.
      if (!isSubscribed && Notification.permission !== 'granted') {
        const result=await within(Notification.requestPermission(),'No response from your phone. Tap Retry.');
        setPermission(result);
        if(result!=='granted')throw Error('Allow notifications for Chatter in your device settings.');
      }
      const reg = await within(navigator.serviceWorker.ready,'Notification service unavailable. Reopen Chatter and retry.');
      let existing = await within(reg.pushManager.getSubscription(),'Could not check notifications. Tap Retry.');
      if (isSubscribed) {
        if(existing) {
          const response=await pushFetch('/api/push/subscribe',{
            method:'DELETE',headers:{'Content-Type':'application/json',Authorization:'Bearer '+authToken},
            body:JSON.stringify({endpoint:existing.endpoint})
          });
          if(!response.ok)throw Error('Could not turn off push. Please retry.');
          await within(existing.unsubscribe(),'Could not reset notifications. Tap Retry.');
        }
        try{localStorage.setItem('chatter-web-push-off','yes');}catch{}
        setIsSubscribed(false);
        return;
      }
      const applicationServerKey=await key();
      if(existing&&!validKey(existing,applicationServerKey)){
        await within(existing.unsubscribe(),'Could not reset notifications. Tap Retry.');
        existing=null;
      }
      const subscription=existing??await within(reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey}),'Registration timed out. Tap Retry.');
      const subRes = await pushFetch('/api/push/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!subRes.ok) {
        const body = (await within(subRes.json(),'Registration failed. Tap Retry.')) as { error?: string };
        throw new Error(body.error ?? 'Could not save push subscription.');
      }

      try{localStorage.removeItem('chatter-web-push-off');}catch{}
      setRemind(false);
      setIsSubscribed(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update background push alerts.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [authToken, isBusy, isSupported, isSubscribed,appPush,registerApp]);

  async function enableFromReminder(){
    if(prompting.current||isBusy||isSubscribed)return;
    prompting.current=true;
    try{await togglePush();}finally{prompting.current=false;}
  }
  return {
    remind, dismissReminder:()=>setRemind(false),enableFromReminder,appPush,
    isSupported,
    isSubscribed,
    isBusy,
    permission,
    error,
    togglePush,unregisterApp,
  };
}
