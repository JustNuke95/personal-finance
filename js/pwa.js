// pwa.js — ลงทะเบียน service worker และแจ้งเมื่อมีเวอร์ชันใหม่
// บน localhost ไม่ลงทะเบียน (กันแคชเก่าตอนพัฒนา) เว้นแต่เปิดด้วย ?sw=1

let userRequestedUpdate = false;

function shouldRegister() {
  if (!('serviceWorker' in navigator)) return false;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  return !local || new URLSearchParams(location.search).has('sw');
}

/** onUpdate(applyFn) ถูกเรียกเมื่อมี SW ใหม่รออยู่ — applyFn() จะสลับเวอร์ชันแล้วโหลดหน้าใหม่ */
export async function registerSW(onUpdate) {
  if (!shouldRegister()) return null;
  const reg = await navigator.serviceWorker.register('sw.js'); // path สัมพัทธ์ → ใช้ได้ใต้ /personal-finance/
  const offer = () => onUpdate(() => {
    userRequestedUpdate = true;
    reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
  });
  if (reg.waiting && navigator.serviceWorker.controller) offer();
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) offer();
    });
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (userRequestedUpdate && !reloading) { reloading = true; location.reload(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reg.update().catch(() => {});
  });
  return reg;
}

/** ถามเวอร์ชันแคชจาก SW ที่คุมหน้าอยู่ (ไม่มี SW → null) */
export function getSwVersion() {
  return new Promise((resolve) => {
    const ctl = navigator.serviceWorker?.controller;
    if (!ctl) { resolve(null); return; }
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => resolve(e.data);
    ctl.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
    setTimeout(() => resolve(null), 1500);
  });
}
