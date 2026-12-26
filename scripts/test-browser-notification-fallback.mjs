import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const end=source.indexOf("if(document.readyState==='loading')");
assert.ok(end>0,'app bootstrap marker not found');

function environment({protocol='file:',hostname='',secure=false,mobile=false,worker=false,permission='default',workerFails=false}={}){
  const posted=[],workerCalls=[];let permissionCalls=0;
  class BrowserNotification{
    static permission=permission;
    static async requestPermission(){permissionCalls++;BrowserNotification.permission='granted';return 'granted';}
    constructor(title,options){posted.push({title,...options,via:'constructor'});this.title=title;this.options=options;}
    close(){this.closed=true;}
  }
  const registration={active:true,showNotification:async(title,options)=>posted.push({title,...options,via:'worker'})};
  const navigator={userAgent:mobile?'Mozilla/5.0 (Linux; Android 15) Chrome/130 Mobile':'Mozilla/5.0 (X11; Linux x86_64) Chrome/130',onLine:true};
  if(worker)navigator.serviceWorker={register:async path=>{workerCalls.push(path);if(workerFails)throw Error('registration failed');return registration;},ready:Promise.resolve(registration)};
  const window={isSecureContext:secure,Notification:BrowserNotification,focus(){}};
  const store=new Map();
  const document={hidden:false,addEventListener(){},getElementById(){return null;}};
  const location={protocol,hostname,pathname:'/index.html'};
  const ctx=vm.createContext({window,Notification:BrowserNotification,navigator,document,location,URL,console,
    setTimeout,clearTimeout,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))}});
  vm.runInContext(source.slice(0,end)+`\nwindow.run=code=>eval(code);})();`,ctx);
  return {run:window.run,posted,workerCalls,get permissionCalls(){return permissionCalls},notification:BrowserNotification,store};
}

// A downloaded desktop HTML file is no longer rejected before the browser API is tried.
{
  const e=environment({protocol:'file:',secure:false});
  assert.equal(e.run('webAlertProblem()'),'');
  assert.equal(await e.run('notif.enable()'),true);
  assert.equal(e.run('notif.enabled'),true);
  assert.equal(e.run('notif.webDelivery'),'foreground');
  assert.equal(e.workerCalls.length,0);
  assert.equal(await e.run("notif.notify('ignored','','BTCUSDT:1800000000000','buy','BTCUSDT')"),'posted');
  assert.equal(e.posted.length,1);assert.equal(e.posted[0].via,'constructor');
  assert.equal(await e.run('sendTestNotification()'),'sent');
  assert.equal(e.posted.length,2);
}

// Android/mobile must not claim that a file URL can provide reliable background alerts.
{
  const e=environment({protocol:'file:',secure:false,mobile:true});
  assert.match(e.run('webAlertProblem()'),/HTTPS/);
  assert.equal(await e.run('notif.enable()'),false);
  assert.equal(e.permissionCalls,0,'permission must not be requested before an eligible delivery path exists');
}

// An insecure LAN HTTP origin remains blocked; only HTTPS or loopback is accepted for worker delivery.
{
  const e=environment({protocol:'http:',hostname:'192.168.1.20',secure:false});
  assert.match(e.run('webAlertProblem()'),/HTTPS|localhost/);
  assert.equal(await e.run('notif.enable()'),false);
}

// HTTPS browsers use ServiceWorkerRegistration.showNotification.
{
  const e=environment({protocol:'https:',hostname:'nobitex.example',secure:true,worker:true});
  assert.equal(e.run('webAlertProblem()'),'');
  assert.equal(await e.run('notif.enable()'),true);
  assert.equal(e.run('notif.webDelivery'),'service-worker');
  assert.equal(await e.run("notif.notify('ignored','','BTCUSDT:1800000000000','buy','BTCUSDT')"),'posted');
  assert.equal(e.workerCalls.length,2);assert.equal(e.posted.length,1);assert.equal(e.posted[0].via,'worker');
}

// If a desktop service worker fails to register, a supported direct Notification fallback is retained.
{
  const e=environment({protocol:'https:',hostname:'nobitex.example',secure:true,worker:true,workerFails:true});
  assert.equal(await e.run('notif.enable()'),true);
  assert.equal(e.run('notif.webDelivery'),'foreground');
  assert.equal(await e.run('sendTestNotification()'),'sent');
  assert.equal(e.posted.length,1);assert.equal(e.posted[0].via,'constructor');
}

console.log('Browser notification regression passed: file:// desktop foreground fallback, Android HTTPS requirement, insecure LAN rejection, HTTPS service worker delivery and desktop worker-failure fallback.');
